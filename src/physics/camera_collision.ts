import RAPIER from '@dimforge/rapier3d-compat'
import {collisionCategoryMask, collisionCategoryOf, matchesCategoryMask} from './collision_category.ts'
import {CAMERA_COLLISION_PROBE_RADIUS} from './constants.ts'
import type {SharedWorld} from './world.ts'

/** 第三人称镜头障碍探测函数：返回从 pivot 沿单位方向 dir 的安全最大距离 */
export type CameraDistanceResolver = (
    pivotX: number,
    pivotY: number,
    pivotZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    maxDistance: number,
) => number

export interface CameraCollisionOptions {
    /** 探测球半径（米），默认 CAMERA_COLLISION_PROBE_RADIUS */
    readonly probeRadius?: number
    /** 距离约束只检查地形，旋转轨迹只检查建筑。缺省保留通用探测。 */
    readonly obstacles?: 'terrain' | 'building'
}

/** 阻挡第三人称镜头的物理类别（排除角色、碎片、水域、掉落物与各类传感器） */
const BUILDING_MASK = collisionCategoryMask(['building'])
const TERRAIN_MASK = collisionCategoryMask(['ground', 'terrain'])
const CAMERA_OBSTACLE_MASK = collisionCategoryMask(['ground', 'terrain', 'building', 'box', 'interactable'])

const _shapePos = {x: 0, y: 0, z: 0}
const _shapeRot = {x: 0, y: 0, z: 0, w: 1}
const _shapeVel = {x: 0, y: 0, z: 0}

/**
 * 创建零分配的第三人称镜头球扫防穿模解析器：
 * - 使用纯 `castShape(Ball)` 避免近平面四角与斜角贴墙穿模，返回真实无穿模距离（不做最小距离外扩）；
 * - 设 `stopAtPenetration = false`，防止角色贴墙向外看时因探测球略微大于胶囊而被误判为 toi=0；
 * - 当 `toi <= probeRadius`（探测球在角色身体附近即擦到障碍，常见于贴墙 trimesh/cuboid 法线浮点噪声
 *   或角色穿过宽度介于胶囊直径与探测球直径之间的双块狭缝），退回一次中心射线复核：
 *   未命中返回 `maxDistance`，命中返回 `max(0, rayToi - probeRadius)`，避免镜头突然卡进角色模型。
 */
export const createCameraCollisionResolver = (
    shared: SharedWorld,
    options: CameraCollisionOptions = {},
): CameraDistanceResolver => {
    const mask = options.obstacles === 'building' ? BUILDING_MASK
        : options.obstacles === 'terrain' ? TERRAIN_MASK : CAMERA_OBSTACLE_MASK
    const isCameraObstacle = (collider: RAPIER.Collider): boolean => {
        const groups = collider.collisionGroups()
        return collisionCategoryOf(groups) !== undefined && matchesCategoryMask(groups, mask)
    }
    const probeRadius = Math.max(0.01, options.probeRadius ?? CAMERA_COLLISION_PROBE_RADIUS)
    const probeShape = new RAPIER.Ball(probeRadius)
    const fallbackRay = new RAPIER.Ray({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 1})

    return (pivotX, pivotY, pivotZ, dirX, dirY, dirZ, maxDistance) => {
        if (maxDistance <= 0) return 0
        const dirLen = Math.hypot(dirX, dirY, dirZ)
        if (dirLen <= 1e-6) return maxDistance
        _shapePos.x = pivotX
        _shapePos.y = pivotY
        _shapePos.z = pivotZ
        _shapeVel.x = dirX / dirLen
        _shapeVel.y = dirY / dirLen
        _shapeVel.z = dirZ / dirLen
        const hit = shared.world.castShape(
            _shapePos,
            _shapeRot,
            _shapeVel,
            probeShape,
            0,
            maxDistance,
            false,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined,
            undefined,
            undefined,
            isCameraObstacle,
        )
        if (hit === null) return maxDistance
        /* 环绕从镜头本身起扫，近距离命中就是墙面，不能用中心射线放行。 */
        if (options.obstacles === 'building' || hit.time_of_impact > probeRadius) {
            return Math.max(0, Math.min(maxDistance, hit.time_of_impact))
        }
        fallbackRay.origin.x = pivotX
        fallbackRay.origin.y = pivotY
        fallbackRay.origin.z = pivotZ
        fallbackRay.dir.x = _shapeVel.x
        fallbackRay.dir.y = _shapeVel.y
        fallbackRay.dir.z = _shapeVel.z
        const rayHit = shared.world.castRay(
            fallbackRay,
            maxDistance,
            true,
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined,
            undefined,
            undefined,
            isCameraObstacle,
        )
        if (rayHit === null) return maxDistance
        return Math.max(0, Math.min(maxDistance, rayHit.timeOfImpact - probeRadius))
    }
}
