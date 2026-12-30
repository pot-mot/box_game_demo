import type {CharacterEntity} from '../../../character/types.ts'
import {GRAVITY} from '../../../physics/constants.ts'
import {AIR_GRAVITY_SCALE} from '../../../character/state_machine/constants.ts'
import {phaseDurationOf, resolvePhases} from '../../../character/combat/attack_phases.ts'
import type {LineOfSightChecker} from '../ai/line_of_sight.ts'
import {originToCenterY} from './collider_desc.ts'

/** 只在前向锥内选择可见敌人。距离相同时优先靠近准线的目标。 */
export const forwardTarget = (
    actor: CharacterEntity, candidates: Iterable<CharacterEntity>, yaw: number,
    range: number, angle: number, sight: LineOfSightChecker | null, grounded: boolean,
): CharacterEntity | undefined => {
    const from = actor.body.translation()
    const {combat, config} = actor.state
    const dx = Math.sin(yaw), dz = Math.cos(yaw)
    const minCos = Math.cos(angle)
    let best: CharacterEntity | undefined
    let score = Infinity
    for (const other of candidates) {
        if (other === actor || other.state.combat.isDead || !other.body.isEnabled()
            || !combat.attackTendency(combat.faction, other.state.combat.faction)) continue
        const to = other.body.translation()
        const x = to.x - from.x, z = to.z - from.z
        const length = Math.hypot(x, z)
        const depth = x * dx + z * dz
        if (length < 0.001 || depth < length * minCos || length > range) continue
        if (grounded) {
            const drop = from.y - originToCenterY(config) - to.y + originToCenterY(other.state.config)
            if (other.state.stateMachine.air.airborne || drop < 0.06 || drop > 3.6 * config.scale) continue
        } else if (Math.hypot(length, to.y - from.y) > range) continue
        const cost = length + range * (1 - depth / length) * 6
        if (cost >= score || sight && !sight.hasLOS(from.x, from.y, from.z, to.x, to.y, to.z, other.mesh, actor.mesh)) continue
        best = other
        score = cost
    }
    return best
}

/** 起手时只修正一次竖直速度，按挥击中段反推自由落体。保留水平操控与已有的高速下落。 */
export const alignAirStrike = (actor: CharacterEntity, target: CharacterEntity): void => {
    const center = originToCenterY(target.state.config)
    alignAirStrikeToGround(actor, target.body.translation().y - center, center)
}

/** 空击对照也可传入同一地面基准，无需创建虚拟敌人或碰撞体。 */
export const alignAirStrikeToGround = (actor: CharacterEntity, targetFeet: number, targetCenter: number): void => {
    const segment = actor.state.combat.activeSegment
    if (!segment || segment.key !== 'air') return
    const phases = resolvePhases(segment.phases)
    const first = phases[0]
    if (!first || first.name !== 'windup') return
    const windup = phaseDurationOf(first, segment.duration, segment.recovery)
    const time = Math.max(0.1, windup + (segment.duration - windup) * 0.53)
    const feet = actor.body.translation().y - originToCenterY(actor.state.config)
    const clearance = Math.min(0.18 * actor.state.config.scale, targetCenter * 0.32)
    const vy = (targetFeet + clearance - feet) / time - GRAVITY * AIR_GRAVITY_SCALE * time / 2
    const v = actor.body.linvel()
    if (vy < v.y) actor.body.setLinvel({x: v.x, y: Math.max(vy, Math.min(v.y, -10)), z: v.z}, true)
}

/** 从口部而非刚体中心估算俯仰。火球按飞行时间补偿重力。 */
export const breathPitch = (dy: number, distance: number, speed: number, gravityScale: number): number => {
    const flight = Math.hypot(distance, dy) / Math.max(0.01, speed)
    const rise = dy - 0.5 * GRAVITY * gravityScale * flight * flight
    return Math.max(-1.15, Math.min(1.15, Math.atan2(rise, distance)))
}
