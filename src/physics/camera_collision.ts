import RAPIER from '@dimforge/rapier3d-compat'
import {collisionCategoryMask, collisionCategoryOf, matchesCategoryMask} from './collision_category.ts'
import {CAMERA_COLLISION_MIN_DISTANCE, CAMERA_COLLISION_PROBE_RADIUS} from './constants.ts'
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
    /** 命中障碍时保留的最小镜头距离（米），默认 CAMERA_COLLISION_MIN_DISTANCE */
    readonly minDistance?: number
}

/** 阻挡第三人称镜头的物理类别（排除角色、碎片、水域、掉落物与各类传感器） */
const CAMERA_OBSTACLE_MASK = collisionCategoryMask(['ground', 'terrain', 'building', 'box', 'interactable'])

const _shapePos = {x: 0, y: 0, z: 0}
const _shapeRot = {x: 0, y: 0, z: 0, w: 1}
const _shapeVel = {x: 0, y: 0, z: 0}

/** 仅允许已标注阻挡类别（或未声明组 fail-closed 解析为 ground）的碰撞体截停镜头 */
const isCameraObstacle = (collider: RAPIER.Collider): boolean => {
    const groups = collider.collisionGroups()
    if (collisionCategoryOf(groups) === undefined) return false
    return matchesCategoryMask(groups, CAMERA_OBSTACLE_MASK)
}

/**
 * 创建零分配的第三人称镜头球扫防穿模解析器：
 * - 使用 `castShape(Ball)` 避免近平面四角贴墙穿模；
 * - 设 `stopAtPenetration = false`，防止角色贴墙向外看时因探测球略大于胶囊而被误判为 toi=0。
 */
export const createCameraCollisionResolver = (
    shared: SharedWorld,
    options: CameraCollisionOptions = {},
): CameraDistanceResolver => {
    const probeRadius = Math.max(0.01, options.probeRadius ?? CAMERA_COLLISION_PROBE_RADIUS)
    const minDistance = Math.max(0, options.minDistance ?? CAMERA_COLLISION_MIN_DISTANCE)
    const probeShape = new RAPIER.Ball(probeRadius)

    return (pivotX, pivotY, pivotZ, dirX, dirY, dirZ, maxDistance) => {
        if (maxDistance <= minDistance) return Math.max(0, maxDistance)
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
        return Math.max(minDistance, Math.min(maxDistance, hit.time_of_impact))
    }
}
