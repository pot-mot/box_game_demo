import RAPIER from '@dimforge/rapier3d-compat'
import {Matrix4, Vector3, type Group} from 'three'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import {createColliderForBody} from '../../../physics/rapier_utils.ts'
import {BUILDING_COLLISION_GROUP, BUILDING_COLLISION_MASK} from '../../../physics/constants.ts'
import {CHUNK_SIZE, CHUNK_UPDATE_MOVE_THRESHOLD_SQ, MAX_CHUNK_COLLIDER_BUILDS_PER_FRAME, PHYSICS_CHUNK_RADIUS, UNLOAD_HYSTERESIS_CHUNKS, VOXEL_SIZE} from '../constants.ts'
import {chunkKey, parseChunkKey, type ChunkStore, type ShapeStore} from '../grid/block_world.ts'
import type {CollisionCorridor} from '../types'
import {buildChunkMeshData} from '../render/chunk_mesher.ts'

const PHYSICS_DISTANCE = PHYSICS_CHUNK_RADIUS * CHUNK_SIZE * VOXEL_SIZE
const UNLOAD_DISTANCE = (PHYSICS_CHUNK_RADIUS + UNLOAD_HYSTERESIS_CHUNKS) * CHUNK_SIZE * VOXEL_SIZE

/** 单个建筑世界的近处合并 trimesh 碰撞体管理器 */
export interface WorldColliderManager {
    prepare: (group: Group, paths: readonly CollisionCorridor[], dirty: Set<string>) => boolean
    update: (cameraLocal: Vector3, dirty: Set<string>) => void
    /** 移除全部碰撞体与空缓存（重建体素前调用） */
    clear: () => void
    dispose: () => void
}

const chunkCenter = (out: Vector3, cx: number, cy: number, cz: number): void => {
    out.set(
        (cx + 0.5) * CHUNK_SIZE * VOXEL_SIZE,
        (cy + 0.5) * CHUNK_SIZE * VOXEL_SIZE,
        (cz + 0.5) * CHUNK_SIZE * VOXEL_SIZE,
    )
}

/**
 * 创建碰撞体管理器：仅为玩家附近的 chunk 生成合并 trimesh（复用渲染的面剔除几何），
 * 远处移除碰撞体但保留数据；每帧构建数量受预算限制。
 */
export const createWorldColliderManager = (
    rapierWorld: RAPIER.World,
    body: RAPIER.RigidBody,
    chunks: ChunkStore,
    shapes?: ShapeStore,
): WorldColliderManager => {
    const colliders = new Map<string, RAPIER.Collider>()
    /** 已知无可见面的 chunk，避免每帧重复尝试构建（数据变更时清除） */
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
    let pinned = new Set<string>()
    let prior = new Set<string>()
    const from = new Vector3(), to = new Vector3()
    const inverse = new Matrix4()

    const removeCollider = (key: string): void => {
        const collider = colliders.get(key)
        if (collider === undefined) return
        rapierWorld.removeCollider(collider, true)
        colliders.delete(key)
    }

    const build = (key: string): void => {
        const [cx, cy, cz] = coordsOf(key)
        const data = buildChunkMeshData(chunks, cx, cy, cz, false, shapes)
        if (data === undefined) {
            emptyChunks.add(key)
            return
        }
        const vertices = new Float32Array(data.positions)
        const indices = new Uint32Array(data.indices)
        const desc = RAPIER.ColliderDesc.trimesh(vertices, indices)
            .setFriction(0.6)
            .setCollisionGroups(categoryCollisionGroups(BUILDING_COLLISION_GROUP, BUILDING_COLLISION_MASK, 'building'))
        colliders.set(key, createColliderForBody(rapierWorld, desc, body))
    }

    /** 固定步前优先补齐运动走廊，未就绪时由宿主延后物理步。 */
    const prepare = (group: Group, paths: readonly CollisionCorridor[], dirty: Set<string>): boolean => {
        const size = CHUNK_SIZE * VOXEL_SIZE
        const previous = pinned
        pinned = prior
        prior = previous
        pinned.clear()
        let builds = 0
        group.updateWorldMatrix(true, false)
        inverse.copy(group.matrixWorld).invert()
        for (const path of paths) {
            from.copy(path.from).applyMatrix4(inverse)
            to.copy(path.to).applyMatrix4(inverse)
            const length = from.distanceTo(to)
            const count = Math.max(1, Math.ceil(length / size))
            const radius = path.radius + length / count / 2
            for (let i = 0; i < count; i++) {
                center.lerpVectors(from, to, (i + 0.5) / count)
                for (let x = Math.floor((center.x - radius) / size); x <= (center.x + radius) / size; x++) {
                    for (let y = Math.floor((center.y - radius) / size); y <= (center.y + radius) / size; y++) {
                        for (let z = Math.floor((center.z - radius) / size); z <= (center.z + radius) / size; z++) {
                            const key = chunkKey(x, y, z)
                            if (!chunks.has(key) || pinned.has(key)) continue
                            pinned.add(key)
                            if (dirty.delete(key)) {
                                removeCollider(key)
                                emptyChunks.delete(key)
                            }
                            if (colliders.has(key) || emptyChunks.has(key)) continue
                            if (builds++ < MAX_CHUNK_COLLIDER_BUILDS_PER_FRAME) build(key)
                        }
                    }
                }
            }
        }
        for (const key of previous) if (!pinned.has(key)) {
            hasPendingBuilds = true
            break
        }
        return builds <= MAX_CHUNK_COLLIDER_BUILDS_PER_FRAME
    }

    const update = (cameraLocal: Vector3, dirty: Set<string>): void => {
        if (dirty.size === 0 && !hasPendingBuilds && cameraLocal.distanceToSquared(lastCameraLocal) < CHUNK_UPDATE_MOVE_THRESHOLD_SQ) {
            return
        }
        lastCameraLocal.copy(cameraLocal)
        const physicsDistSq = PHYSICS_DISTANCE * PHYSICS_DISTANCE
        const unloadDistSq = UNLOAD_DISTANCE * UNLOAD_DISTANCE

        for (const key of dirty) {
            removeCollider(key)
            emptyChunks.delete(key)
        }
        dirty.clear()

        for (const key of colliders.keys()) {
            const [cx, cy, cz] = coordsOf(key)
            chunkCenter(center, cx, cy, cz)
            if (!pinned.has(key) && center.distanceToSquared(cameraLocal) > unloadDistSq) removeCollider(key)
        }

        const candidates: Array<{key: string; distSq: number}> = []
        for (const key of chunks.keys()) {
            if (colliders.has(key) || emptyChunks.has(key)) continue
            const [cx, cy, cz] = coordsOf(key)
            chunkCenter(center, cx, cy, cz)
            const distSq = center.distanceToSquared(cameraLocal)
            if (distSq <= physicsDistSq) candidates.push({key, distSq})
        }
        if (candidates.length === 0) {
            hasPendingBuilds = false
            return
        }
        candidates.sort((a, b) => a.distSq - b.distSq)
        const budget = Math.min(candidates.length, MAX_CHUNK_COLLIDER_BUILDS_PER_FRAME)
        for (let i = 0; i < budget; i++) build(candidates[i].key)
        hasPendingBuilds = candidates.length > budget
    }

    return {
        prepare,
        update,
        clear: () => {
            pinned.clear()
            for (const key of Array.from(colliders.keys())) removeCollider(key)
            emptyChunks.clear()
            coordsCache.clear()
            lastCameraLocal.set(NaN, NaN, NaN)
            hasPendingBuilds = false
        },
        dispose: () => {
            for (const key of Array.from(colliders.keys())) removeCollider(key)
            coordsCache.clear()
        },
    }
}
