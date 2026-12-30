import RAPIER from '@dimforge/rapier3d-compat'
import type {CharacterEntity} from '../../../character/types.ts'
import {SLOPE_RECOVER_THRESHOLD} from '../../../character/state_machine/constants.ts'
import type {RapVector3} from '../../../physics/rapier_utils.ts'
import {bodyFormOf} from '../body_form/index.ts'
import {originToCenterY} from './collider_desc.ts'
import {STEP_CLEARANCE, STEP_LOOKAHEAD_MARGIN, STEP_HEIGHT_RATIO} from './constants.ts'

export const createStepUp = (world: RAPIER.World) => {
    const ray = new RAPIER.Ray({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    const up = {x: 0, y: 1, z: 0}
    const forward = {x: 0, y: 0, z: 0}
    const origin = {x: 0, y: 0, z: 0}
    const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
    const sweep = (entity: CharacterEntity, dir: RapVector3, distance: number, lift: number): boolean => {
        for (const collider of entity.colliders) {
            const pos = collider.translation()
            origin.x = pos.x
            origin.y = pos.y + lift
            origin.z = pos.z
            const hit = world.castShape(origin, collider.rotation(), dir, collider.shape,
                0, distance, false, flags, collider.collisionGroups(), undefined, entity.body)
            if (hit !== null) return false
        }
        return true
    }

    return (entity: CharacterEntity, dt: number): boolean => {
        const {stateMachine, physics, config, environment} = entity.state
        const form = bodyFormOf(config.bodyFormId)
        const attackStep = form.skeleton.gait?.pelvis && (stateMachine.currentState === 'attacking'
            || (stateMachine.currentState === 'air_attacking' && physics.isOnGround))
        if (!attackStep && stateMachine.currentState !== 'walking' && stateMachine.currentState !== 'sprinting') return false
        if (physics.groundBodyHandle === null || physics.groundBodyHandle === undefined
            || physics.groundNormal.y < SLOPE_RECOVER_THRESHOLD || environment.fluidFraction > 0) return false
        const v = entity.body.linvel()
        const travel = Math.hypot(v.x, v.z) * dt
        // 出招减速时单步位移可能小于净空余量，仍要允许持续移动跨阶。
        if (travel <= (attackStep ? 0.08 * dt : STEP_CLEARANCE)) return false
        forward.x = v.x * dt / travel
        forward.z = v.z * dt / travel
        const pos = entity.body.translation()
        const foot = pos.y - originToCenterY(config)
        const reach = Math.max(form.base.size.width, form.base.size.depth) * config.scale / 2 + travel
        const maxRise = form.base.size.height * config.scale * STEP_HEIGHT_RATIO
        const groups = entity.mainCollider.collisionGroups()
        ray.origin.x = pos.x
        ray.origin.y = foot + STEP_CLEARANCE
        ray.origin.z = pos.z
        ray.dir.x = forward.x
        ray.dir.y = 0
        ray.dir.z = forward.z
        const face = world.castRayAndGetNormal(ray, reach, true, flags, groups, undefined, entity.body)
        if (face === null || face.normal.y >= SLOPE_RECOVER_THRESHOLD || face.collider.parent()?.isFixed() !== true) return false

        const probe = face.timeOfImpact + STEP_LOOKAHEAD_MARGIN
        ray.origin.x += forward.x * probe
        ray.origin.y = foot + maxRise + STEP_CLEARANCE
        ray.origin.z += forward.z * probe
        ray.dir.x = 0
        ray.dir.y = -1
        ray.dir.z = 0
        const top = world.castRayAndGetNormal(ray, maxRise, true, flags, groups, undefined, entity.body)
        if (top === null || top.collider.handle !== face.collider.handle || top.normal.y < SLOPE_RECOVER_THRESHOLD) return false
        const lift = maxRise + 2 * STEP_CLEARANCE - top.timeOfImpact
        // 落点始终需要完整站立净空，不能因迈步时屈膝压低身体而钻入低顶。
        ray.origin.y = foot + lift
        ray.dir.y = 1
        if (world.castRay(ray, form.base.size.height * config.scale, true, flags, groups, undefined, entity.body)) return false
        if (lift > maxRise + STEP_CLEARANCE
            || !sweep(entity, up, lift, 0) || !sweep(entity, forward, travel, lift)) return false

        entity.body.setTranslation({x: pos.x, y: pos.y + lift, z: pos.z}, true)
        entity.mesh.position.y = foot + lift
        entity.appearanceGroup.position.y = foot + lift
        return true
    }
}
