import RAPIER from '@dimforge/rapier3d-compat'
import {MathUtils, Object3D} from 'three'
import {categoryCollisionGroups} from '../../physics/collision_category.ts'
import {DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK} from '../../physics/constants.ts'
import type {SharedWorld} from '../../physics/world.ts'
import {FOCUS_FLOOR} from './constants.ts'

/** 地板上表面中心始终经过指定落点，旋转时厚度沿法线偏移。 */
export const placeFloor = (floor: Object3D, tilt: number, yaw: number, x = 0, z = 0): void => {
    floor.rotation.set(MathUtils.degToRad(tilt), MathUtils.degToRad(yaw), 0, 'YXZ')
    floor.position.set(0, -FOCUS_FLOOR.thickness / 2, 0).applyQuaternion(floor.quaternion)
    floor.position.x += x
    floor.position.z += z
}

export const createFloorBody = (shared: SharedWorld, size: number) => {
    // 默认地面会挡住下坡侧的支撑射线。
    shared.groundBody.setEnabled(false)
    const body = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    shared.world.createCollider(
        RAPIER.ColliderDesc.cuboid(size / 2, FOCUS_FLOOR.thickness / 2, size / 2)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'ground'))
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
        body,
    )
    return (floor: Object3D) => {
        body.setTranslation(floor.position, true)
        body.setRotation(floor.quaternion, true)
    }
}

/** 对照场要覆盖目标和击退空间；沿坡面扩展，保持水平距离不变。 */
export const duelFloorSize = (distance: number, tilt: number): number =>
    2 * (distance + FOCUS_FLOOR.size) / Math.cos(MathUtils.degToRad(tilt))

export const duelFloorHeight = (distance: number, tilt: number, yaw: number): number =>
    -distance * Math.tan(MathUtils.degToRad(tilt)) * Math.cos(MathUtils.degToRad(yaw))
