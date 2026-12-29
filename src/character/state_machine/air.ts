import {GRAVITY, FIXED_TIME_STEP} from '../../physics/constants.ts'
import {canAffordStaminaEntry} from '../stamina/runtime.ts'
import {jumpHeightOf, walkSpeedOf, type CharacterEntity} from '../types.ts'
import type {AirState} from '../state/types.ts'
import type {CharacterInput, CharacterStateName} from './types.ts'
import {
    AIR_BRAKE_RATE, AIR_GRAVITY_SCALE, AIR_STEER_RATE, FALL_DAMAGE_PER_UNIT, FALL_SPEED_LIMIT,
    JUMP_BUFFER_TIME, LANDING_ROLL_DAMAGE, LANDING_ROLL_WINDOW, SAFE_FALL_HEIGHT, SWIM_ENTER_FLUID,
} from './constants.ts'
import {fluidFractionOf} from './fluid.ts'
import {canEnterFlight} from './states/flying.ts'

/** 无空中线性阻尼。补偿固定步内先积分重力再位移的半个子步。 */
export const jumpSpeed = (entity: CharacterEntity): number => {
    const g = -GRAVITY * AIR_GRAVITY_SCALE
    return Math.sqrt(2 * g * jumpHeightOf(entity)) + g * FIXED_TIME_STEP / 8
}

/** 限制每秒水平速度变化量。同向输入保留跑跳速度，反向输入不能立即刹停。 */
export const steerInAir = (dt: number, input: CharacterInput, entity: CharacterEntity, vy: number): void => {
    const v = entity.body.linvel()
    const len = Math.hypot(input.dx, input.dz)
    const y = Math.max(-FALL_SPEED_LIMIT, vy)
    if (len === 0) {
        const decay = Math.exp(-AIR_BRAKE_RATE * dt)
        entity.body.setLinvel({x: v.x * decay, y, z: v.z * decay}, true)
        return
    }
    const speed = walkSpeedOf(entity)
    const target = Math.max(speed, (input.dx * v.x + input.dz * v.z) / len)
    const dx = input.dx / len * target - v.x
    const dz = input.dz / len * target - v.z
    const delta = Math.hypot(dx, dz)
    const k = delta > 0 ? Math.min(1, speed * AIR_STEER_RATE * dt / delta) : 0
    entity.body.setLinvel({x: v.x + dx * k, y, z: v.z + dz * k}, true)
}

/** 按真实着地瞬间结算一次。坠落不经过普通防御、战斗无敌帧或仇恨。 */
const settleLanding = (entity: CharacterEntity, air: AirState, roll: boolean): void => {
    const {combat} = entity.state
    const drop = air.landingDrop
    air.landingDrop = 0
    if (entity.state.config.flightEnabled || drop <= SAFE_FALL_HEIGHT || combat.health <= 0) return
    const damage = (drop - SAFE_FALL_HEIGHT) * FALL_DAMAGE_PER_UNIT
        * combat.fallDamageMultiplier * (roll ? LANDING_ROLL_DAMAGE : 1)
    combat.health = Math.max(0, combat.health - damage)
    if (combat.health === 0) combat.onDeath?.()
}

/** 只接管普通移动。水中、飞行、攀爬、受控及招式期间不缓存后续动作。 */
export const resolveAirAction = (
    dt: number, entity: CharacterEntity, state: CharacterStateName, input: CharacterInput, air: AirState,
): 'jumping' | 'rolling' | 'dying' | undefined => {
    const {combat, stamina, identity} = entity.state
    const flightRequested = input.fly && canEnterFlight(entity)
    const free = (state === 'jumping' || state === 'falling' || state === 'walking'
        || state === 'sprinting' || state === 'idle')
        && !combat.pendingKnockdown && !combat.pendingFlinch && combat.health > 0
        && entity.state.interaction.ladder === undefined && fluidFractionOf(entity) < SWIM_ENTER_FLUID
        && !flightRequested
    const landed = air.landingDrop > 0
    air.rollBuffer = Math.max(0, air.rollBuffer - dt)
    if (!free) air.rollBuffer = air.jumpBuffer = 0
    if (free && (air.airborne || landed) && input.roll) {
        air.rollBuffer = LANDING_ROLL_WINDOW
        input.roll = false
    }
    const roll = landed && air.rollBuffer > 0 && combat.rollSkill.cooldownTimer <= 0
        && canAffordStaminaEntry(stamina, 'roll')
    if (!air.airborne) air.rollBuffer = 0
    if (landed && combat.health > 0) {
        settleLanding(entity, air, roll)
        if (combat.health <= 0) return 'dying'
        if (roll) {
            air.jumpBuffer = 0
            return 'rolling'
        }
    }
    if (flightRequested) input.jump = false
    if (!free) return undefined
    air.jumpBuffer = Math.max(0, air.jumpBuffer - dt)
    if (input.jump && identity.isPlayer) air.jumpBuffer = JUMP_BUFFER_TIME
    if (input.roll || (!input.jump && air.jumpBuffer <= 0)) return undefined
    const extra = air.airborne && air.coyote <= 0
    if (air.airborne) input.jump = false
    if (extra && (!identity.isPlayer || air.extraUsed >= combat.extraJumps)) return undefined
    if (!air.airborne && !entity.state.physics.isOnGround) return undefined
    if (!canAffordStaminaEntry(stamina, 'jump')) return undefined
    if (extra) air.extraUsed++
    air.jumpBuffer = air.coyote = 0
    input.jump = false
    return 'jumping'
}
