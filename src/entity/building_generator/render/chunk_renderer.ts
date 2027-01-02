import {BufferAttribute, BufferGeometry, Float32BufferAttribute, Mesh, Vector3, type Group} from 'three'
import {getShadedSurfaceMaterials, getSurfaceMaterials} from '../../../render/materials/index.ts'
import {
    CHUNK_SIZE, CHUNK_UPDATE_MOVE_THRESHOLD_SQ,
    MAX_CHUNK_MESH_BUILDS_PER_FRAME, RENDER_CHUNK_RADIUS, UNLOAD_HYSTERESIS_CHUNKS, VOXEL_SIZE,
} from '../constants.ts'
import {chunkKey, parseChunkKey, type ChunkStore, type ShapeStore} from '../grid/block_world.ts'
import {buildChunkMeshData, type ChunkMeshData} from './chunk_mesher.ts'

/** 单个建筑世界的分块网格渲染器 */
export interface PackedMesh {
    positions: Float32Array
    normals: Float32Array
    colors: Float32Array
    uvs: Float32Array
    indices: Uint32Array
    groups: ChunkMeshData['groups']
}
export type MeshJob = (
    world: number,
    chunk: [number, number, number],
    chunks: ChunkStore,
    signal: AbortSignal,
    shapes?: ShapeStore,
) => Promise<PackedMesh | undefined>

export interface WorldMeshRenderer {
    update: (cameraLocal: Vector3, job?: MeshJob, world?: number) => void
    /** 当前已渲染的全细节网格（体素拾取 / AI 感知用） */
    getPickMeshes: () => Mesh[]
    /** 释放全部已构建网格与空缓存（重建体素前调用） */
    clear: () => void
    dispose: () => void
}

/** chunk 中心（局部坐标，与体素网格同一坐标系） */
const chunkCenter = (out: Vector3, cx: number, cy: number, cz: number): void => {
    out.set(
        (cx + 0.5) * CHUNK_SIZE * VOXEL_SIZE,
        (cy + 0.5) * CHUNK_SIZE * VOXEL_SIZE,
        (cz + 0.5) * CHUNK_SIZE * VOXEL_SIZE,
    )
}

/** 由网格数据创建 Three Mesh（按材质分组，共享材质单例） */
const createChunkMesh = (data: ChunkMeshData | PackedMesh): Mesh => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(data.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(data.normals, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(data.uvs, 2))
    geometry.setIndex(Array.isArray(data.indices) ? data.indices : new BufferAttribute(data.indices, 1))
    const shaded = data.colors.length > 0
    if (shaded) geometry.setAttribute('color', new Float32BufferAttribute(data.colors, 3))
    const materials = shaded ? getShadedSurfaceMaterials() : getSurfaceMaterials()
    for (const group of data.groups) geometry.addGroup(group.start, group.count, group.materialIndex)
    /* 单材质时直接传材质，避免多材质数组的额外分支开销 */
    const mesh = data.groups.length === 1
        ? new Mesh(geometry, materials[data.groups[0].materialIndex])
        : new Mesh(geometry, materials)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
}

/**
 * 创建分块网格渲染器：渲染距离内始终以全细节贪心网格绘制，超出距离 + 滞回直接卸载不显示（保留体素数据）。
 * 每帧构建数量受预算限制以摊还构建开销；相机位移低于阈值且无脏块/待建队列时跳过扫描。
 */
export const createWorldMeshRenderer = (
    parent: Group,
    chunks: ChunkStore,
    dirty: Set<string>,
    shapes?: ShapeStore,
    renderChunkRadius = RENDER_CHUNK_RADIUS,
): WorldMeshRenderer => {
    const renderDistance = renderChunkRadius * CHUNK_SIZE * VOXEL_SIZE
    const unloadDistance = (renderChunkRadius + UNLOAD_HYSTERESIS_CHUNKS) * CHUNK_SIZE * VOXEL_SIZE
    const renderDistanceSq = renderDistance * renderDistance
    const unloadDistanceSq = unloadDistance * unloadDistance
    const meshes = new Map<string, Mesh>()
    /** 待重建但保留旧网格显示的 chunk（双缓冲替换，避免标脏瞬间整块闪烁） */
    const stale = new Set<string>()
    /** 已知无可见面的 chunk，避免每帧重复尝试构建 */
    const emptyChunks = new Set<string>()
    /** 缓存解析后的 chunk 坐标，避免每帧重复 split 字符串 */
    const coordsCache = new Map<string, readonly [number, number, number]>()
    const coordsOf = (key: string): readonly [number, number, number] => {
        let coords = coordsCache.get(key)
        if (coords === undefined) {
            coords = parseChunkKey(key)
            coordsCache.set(key, coords)
        }
        return coords
    }
    const center = new Vector3()
    const lastCameraLocal = new Vector3(NaN, NaN, NaN)
    let hasPendingBuilds = false

    const disposeMesh = (key: string): void => {
        const mesh = meshes.get(key)
        if (mesh === undefined) return
        parent.remove(mesh)
        /* 材质为共享单例，只释放几何体 */
        mesh.geometry.dispose()
        meshes.delete(key)
    }

    const build = (key: string): void => {
        const [cx, cy, cz] = coordsOf(key)
        const data = buildChunkMeshData(chunks, cx, cy, cz, true, shapes)
        stale.delete(key)
        disposeMesh(key)
        if (data === undefined) {
            emptyChunks.add(key)
            return
        }
        const mesh = createChunkMesh(data)
        parent.add(mesh)
        meshes.set(key, mesh)
    }

    const pending = new Map<string, AbortController>()
    const completed = new Map<string, PackedMesh | undefined>()
    const fallback = new Set<string>()
    const cancel = (key: string) => {
        pending.get(key)?.abort()
        pending.delete(key)
        completed.delete(key)
        fallback.delete(key)
    }
    const cancelAll = () => {
        for (const key of pending.keys()) cancel(key)
        completed.clear()
        fallback.clear()
    }
    const schedule = (key: string, job: MeshJob, world: number) => {
        const controller = new AbortController()
        pending.set(key, controller)
        const [cx, cy, cz] = coordsOf(key)
        // 邻块包含跨区的面、棱与角，保证面剔除和顶点明暗在分片边界连续。
        const neighbors: ChunkStore = new Map()
        let neighborShapes: ShapeStore | undefined
        for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
            for (let z = cz - 1; z <= cz + 1; z++) {
                const id = chunkKey(x, y, z)
                const data = chunks.get(id)
                if (data) neighbors.set(id, data)
                const shape = shapes?.get(id)
                if (shape) {
                    neighborShapes ??= new Map()
                    neighborShapes.set(id, shape)
                }
            }
        }
        void job(world, [cx, cy, cz], neighbors, controller.signal, neighborShapes).then(data => {
            if (!controller.signal.aborted) completed.set(key, data)
        }, () => {
            if (!controller.signal.aborted) fallback.add(key)
        }).finally(() => {
            if (pending.get(key) === controller) pending.delete(key)
            hasPendingBuilds = true
        })
    }

    const update = (cameraLocal: Vector3, job?: MeshJob, world = parent.id): void => {
        if (dirty.size === 0 && !hasPendingBuilds && cameraLocal.distanceToSquared(lastCameraLocal) < CHUNK_UPDATE_MOVE_THRESHOLD_SQ) {
            return
        }
        lastCameraLocal.copy(cameraLocal)
        /* 数据变更：仅标记待重建并保留旧网格，待新网格就绪后再替换销毁 */
        for (const key of dirty) {
            cancel(key)
            emptyChunks.delete(key)
            if (chunks.has(key)) stale.add(key)
            else {
                stale.delete(key)
                disposeMesh(key)
            }
        }
        dirty.clear()
        let mounted = 0
        for (const key of pending.keys()) {
            chunkCenter(center, ...coordsOf(key))
            if (!job || center.distanceToSquared(cameraLocal) > unloadDistanceSq) cancel(key)
        }
        for (const [key, data] of completed) {
            if (mounted >= MAX_CHUNK_MESH_BUILDS_PER_FRAME) break
            completed.delete(key)
            stale.delete(key)
            disposeMesh(key)
            chunkCenter(center, ...coordsOf(key))
            if (center.distanceToSquared(cameraLocal) > unloadDistanceSq) continue
            if (!data) emptyChunks.add(key)
            else {
                const mesh = createChunkMesh(data)
                meshes.set(key, mesh)
                parent.add(mesh)
                mounted++
            }
        }

        /* 卸载超出阈值（含滞回）的网格 */
        for (const key of meshes.keys()) {
            const [cx, cy, cz] = coordsOf(key)
            chunkCenter(center, cx, cy, cz)
            if (center.distanceToSquared(cameraLocal) > unloadDistanceSq) {
                stale.delete(key)
                disposeMesh(key)
            }
        }

        /* 收集渲染距离内、尚无网格或待重建（stale）的 chunk，按距离由近到远构建 */
        const candidates: Array<{key: string; distSq: number}> = []
        for (const key of chunks.keys()) {
            const isStale = stale.has(key)
            if ((!isStale && (meshes.has(key) || emptyChunks.has(key))) || pending.has(key) || completed.has(key)) continue
            const [cx, cy, cz] = coordsOf(key)
            chunkCenter(center, cx, cy, cz)
            const distSq = center.distanceToSquared(cameraLocal)
            if (distSq > renderDistanceSq) continue
            candidates.push({key, distSq})
        }
        if (candidates.length === 0) {
            hasPendingBuilds = completed.size > 0
            return
        }
        candidates.sort((a, b) => a.distSq - b.distSq)
        const budget = Math.min(candidates.length, MAX_CHUNK_MESH_BUILDS_PER_FRAME - mounted)
        for (let i = 0; i < budget; i++) {
            const key = candidates[i].key
            if (job && !fallback.delete(key)) schedule(key, job, world)
            else build(key)
        }
        hasPendingBuilds = candidates.length > budget
    }

    return {
        update,
        getPickMeshes: () => Array.from(meshes.values()),
        clear: () => {
            cancelAll()
            for (const key of Array.from(meshes.keys())) disposeMesh(key)
            stale.clear()
            emptyChunks.clear()
            coordsCache.clear()
            dirty.clear()
            lastCameraLocal.set(NaN, NaN, NaN)
            hasPendingBuilds = false
        },
        dispose: () => {
            cancelAll()
            for (const key of Array.from(meshes.keys())) disposeMesh(key)
            stale.clear()
            coordsCache.clear()
            dirty.clear()
        },
    }
}
