import RAPIER from '@dimforge/rapier3d-compat'
import type {CharacterEntity} from '../../../character/types.ts'
import {AIR_GRAVITY_SCALE, SLOPE_RECOVER_THRESHOLD} from '../../../character/state_machine/constants.ts'
import {GRAVITY} from '../../../physics/constants.ts'
import type {RapVector3} from '../../../physics/rapier_utils.ts'
import {bodyFormOf} from '../body_form/index.ts'
import {originToCenterY} from './collider_desc.ts'
import {AIR_EDGE_SLIDE_MAX_SPEED, STEP_CLEARANCE, STEP_LOOKAHEAD_MARGIN, STEP_HEIGHT_RATIO} from './constants.ts'

export const createStepUp = (world: RAPIER.World) => {
    const ray = new RAPIER.Ray({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    const up = {x: 0, y: 1, z: 0}
    const forward = {x: 0, y: 0, z: 0}
    const origin = {x: 0, y: 0, z: 0}
    const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
    /** 记录上一步上升预期竖直速度，用于在下一步碰撞解算后判定是否被台沿吃掉。 */
    const risingVy = new WeakMap<CharacterEntity, number>()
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

    const hitCeiling = (pos: RapVector3, foot: number, height: number, groups: number, body: RAPIER.RigidBody): boolean => {
        const halfH = height * 0.5
        ray.origin.x = pos.x
        ray.origin.y = foot + halfH
        ray.origin.z = pos.z
        ray.dir.x = 0
        ray.dir.y = 1
        ray.dir.z = 0
        const hit = world.castRayAndGetNormal(ray, halfH + STEP_LOOKAHEAD_MARGIN, true, flags, groups, undefined, body)
        return hit !== null && hit.normal.y < -0.5
    }

    const restoreRising = (entity: CharacterEntity): void => {
        const expected = risingVy.get(entity)
        risingVy.delete(entity)
        if (expected === undefined) return
        const {stateMachine, environment, config} = entity.state
        if (stateMachine.currentState !== 'jumping' || stateMachine.swimKickSpeed !== 0 || environment.fluidFraction > 0) return
        const v = entity.body.linvel()
        if (v.y >= expected) return
        const form = bodyFormOf(config.bodyFormId)
        const pos = entity.body.translation()
        const foot = pos.y - originToCenterY(config)
        const height = form.base.size.height * config.scale
        const groups = entity.mainCollider.collisionGroups()
        // 真正撞到头顶天花板时保留物理阻挡，不恢复上升速度；蹭到台沿则保留 vy 且不强制清零水平速度。
        if (hitCeiling(pos, foot, height, groups, entity.body)) return
        entity.body.setLinvel({x: v.x, y: expected, z: v.z}, true)
    }

    const probeFace = (
        pos: RapVector3, foot: number, dir: RapVector3, reach: number,
        groups: number, body: RAPIER.RigidBody, airProbeY?: number,
    ) => {
        ray.origin.x = pos.x
        ray.origin.y = foot + STEP_CLEARANCE
        ray.origin.z = pos.z
        ray.dir.x = dir.x
        ray.dir.y = 0
        ray.dir.z = dir.z
        const hit = world.castRayAndGetNormal(ray, reach, true, flags, groups, undefined, body)
        if (hit !== null || airProbeY === undefined) return hit
        // 空中接近薄平台时底边可能高于脚底净空，补一次半球中段探测避免从下方漏检。
        ray.origin.y = airProbeY
        return world.castRayAndGetNormal(ray, reach, true, flags, groups, undefined, body)
    }

    const update = (entity: CharacterEntity, dt: number): boolean => {
        const {stateMachine, physics, config, environment} = entity.state
        const v = entity.body.linvel()
        // 上升段不瞬移、不抬高，仅记录本步重力积分后的预期上升速度，供下一步碰撞后判定是否被棱角吃掉。
        if (stateMachine.currentState === 'jumping' && v.y > 0
            && stateMachine.swimKickSpeed === 0 && environment.fluidFraction <= 0) {
            const expected = v.y + GRAVITY * AIR_GRAVITY_SCALE * dt
            if (expected > 0) risingVy.set(entity, expected)
            return false
        }
        const form = bodyFormOf(config.bodyFormId)
        const attackStep = form.skeleton.gait?.pelvis && (stateMachine.currentState === 'attacking'
            || (stateMachine.currentState === 'air_attacking' && physics.isOnGround))
        const airSlide = stateMachine.currentState === 'falling' && v.y <= 0 && stateMachine.swimKickSpeed === 0
        if (!attackStep && !airSlide && stateMachine.currentState !== 'walking' && stateMachine.currentState !== 'sprinting') return false
        if (environment.fluidFraction > 0) return false
        if (!airSlide && (physics.groundBodyHandle === null || physics.groundBodyHandle === undefined
            || physics.groundNormal.y < SLOPE_RECOVER_THRESHOLD)) return false
        const travel = Math.hypot(v.x, v.z) * dt
        // 出招减速时单步位移可能小于净空余量，仍要允许持续移动跨阶。
        if (travel <= (attackStep ? 0.08 * dt : STEP_CLEARANCE)) return false
        forward.x = v.x * dt / travel
        forward.z = v.z * dt / travel
        const pos = entity.body.translation()
        const foot = pos.y - originToCenterY(config)
        const radius = Math.max(form.base.size.width, form.base.size.depth) * config.scale / 2
        const reach = radius + travel
        const maxRise = form.base.size.height * config.scale * STEP_HEIGHT_RATIO
        const groups = entity.mainCollider.collisionGroups()
        const airProbeY = airSlide ? foot + Math.min(maxRise * 0.5, radius) : undefined
        const face = probeFace(pos, foot, forward, reach, groups, entity.body, airProbeY)
        if (face === null || face.normal.y >= SLOPE_RECOVER_THRESHOLD || face.collider.parent()?.isFixed() !== true) return false

        const probe = face.timeOfImpact + STEP_LOOKAHEAD_MARGIN
        ray.origin.x = pos.x + forward.x * probe
        ray.origin.y = foot + maxRise + STEP_CLEARANCE
        ray.origin.z = pos.z + forward.z * probe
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

        if (airSlide) {
            // 下降段不瞬移，按精确上抛初速（恰好到达台面高度）连续滑越台沿，避免过冲弹跳。
            const g = -GRAVITY * AIR_GRAVITY_SCALE
            const slideVy = Math.min(
                AIR_EDGE_SLIDE_MAX_SPEED,
                Math.sqrt(2 * g * lift) + g * dt * 0.5,
            )
            if (slideVy > v.y) entity.body.setLinvel({x: v.x, y: slideVy, z: v.z}, true)
            return true
        }

        entity.body.setTranslation({x: pos.x, y: pos.y + lift, z: pos.z}, true)
        entity.mesh.position.y = foot + lift
        entity.appearanceGroup.position.y = foot + lift
        return true
    }

    return Object.assign(update, {restoreRising})
}
