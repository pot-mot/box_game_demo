import {RigidBodyType, type World} from '@dimforge/rapier3d-compat'

/** 在步进前执行。附着碰撞体随刚体移动，独立传感器单独移动。 */
export const shiftPhysicsOrigin = (world: World, dx: number, dz: number): void => {
    world.forEachRigidBody(body => {
        const target = body.bodyType() === RigidBodyType.KinematicPositionBased ? body.nextTranslation() : undefined
        const position = body.translation()
        position.x += dx
        position.z += dz
        body.setTranslation(position, false)
        if (target) {
            target.x += dx
            target.z += dz
            body.setNextKinematicTranslation(target)
        }
    })
    world.forEachCollider(collider => {
        if (collider.parent() !== null) return
        const position = collider.translation()
        position.x += dx
        position.z += dz
        collider.setTranslation(position)
    })
    world.propagateModifiedBodyPositionsToColliders()
}
