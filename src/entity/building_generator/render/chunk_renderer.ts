import {BufferGeometry, Float32BufferAttribute, Mesh, Vector3, type Group} from 'three'
import {getShadedSurfaceMaterials, getSurfaceMaterials} from '../../../render/materials/index.ts'
import {
    CHUNK_SIZE, CHUNK_UPDATE_MOVE_THRESHOLD_SQ,
    MAX_CHUNK_MESH_BUILDS_PER_FRAME, RENDER_CHUNK_RADIUS, UNLOAD_HYSTERESIS_CHUNKS, VOXEL_SIZE,
} from '../constants.ts'
import {parseChunkKey, type ChunkStore} from '../grid/block_world.ts'
import {buildChunkMeshData, type ChunkMeshData} from './chunk_mesher.ts'

/** 渲染加载距离（世界单位） */
const RENDER_DISTANCE = RENDER_CHUNK_RADIUS * CHUNK_SIZE * VOXEL_SIZE
/** 卸载距离（世界单位，含滞回） */
const UNLOAD_DISTANCE = (RENDER_CHUNK_RADIUS + UNLOAD_HYSTERESIS_CHUNKS) * CHUNK_SIZE * VOXEL_SIZE

const RENDER_DISTANCE_SQ = RENDER_DISTANCE * RENDER_DISTANCE
const UNLOAD_DISTANCE_SQ = UNLOAD_DISTANCE * UNLOAD_DISTANCE

/** 单个建筑世界的分块网格渲染器 */
export interface WorldMeshRenderer {
    update: (cameraLocal: Vector3) => void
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
const createChunkMesh = (data: ChunkMeshData): Mesh => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(data.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(data.normals, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(data.uvs, 2))
    geometry.setIndex(data.indices)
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
export const createWorldMeshRenderer = (parent: Group, chunks: ChunkStore, dirty: Set<string>): WorldMeshRenderer => {
    const meshes = new Map<string, Mesh>()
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
        const data = buildChunkMeshData(chunks, cx, cy, cz, true)
        if (data === undefined) {
            emptyChunks.add(key)
            return
        }
        const mesh = createChunkMesh(data)
        parent.add(mesh)
        meshes.set(key, mesh)
    }

    const update = (cameraLocal: Vector3): void => {
        if (dirty.size === 0 && !hasPendingBuilds && cameraLocal.distanceToSquared(lastCameraLocal) < CHUNK_UPDATE_MOVE_THRESHOLD_SQ) {
            return
        }
        lastCameraLocal.copy(cameraLocal)
        /* 数据变更：失效已渲染网格与空缓存，交由下方按需重建 */
        for (const key of dirty) {
            disposeMesh(key)
            emptyChunks.delete(key)
        }
        dirty.clear()

        /* 卸载超出阈值（含滞回）的网格 */
        for (const key of meshes.keys()) {
            const [cx, cy, cz] = coordsOf(key)
            chunkCenter(center, cx, cy, cz)
            if (center.distanceToSquared(cameraLocal) > UNLOAD_DISTANCE_SQ) {
                disposeMesh(key)
            }
        }

        /* 收集渲染距离内、尚无网格的 chunk，按距离由近到远构建 */
        const candidates: Array<{key: string; distSq: number}> = []
        for (const key of chunks.keys()) {
            if (meshes.has(key) || emptyChunks.has(key)) continue
            const [cx, cy, cz] = coordsOf(key)
            chunkCenter(center, cx, cy, cz)
            const distSq = center.distanceToSquared(cameraLocal)
            if (distSq > RENDER_DISTANCE_SQ) continue
            candidates.push({key, distSq})
        }
        if (candidates.length === 0) {
            hasPendingBuilds = false
            return
        }
        candidates.sort((a, b) => a.distSq - b.distSq)
        const budget = Math.min(candidates.length, MAX_CHUNK_MESH_BUILDS_PER_FRAME)
        for (let i = 0; i < budget; i++) build(candidates[i].key)
        hasPendingBuilds = candidates.length > budget
    }

    return {
        update,
        getPickMeshes: () => Array.from(meshes.values()),
        clear: () => {
            for (const key of Array.from(meshes.keys())) disposeMesh(key)
            emptyChunks.clear()
            coordsCache.clear()
            dirty.clear()
            lastCameraLocal.set(NaN, NaN, NaN)
            hasPendingBuilds = false
        },
        dispose: () => {
            for (const key of Array.from(meshes.keys())) disposeMesh(key)
            coordsCache.clear()
            dirty.clear()
        },
    }
}
