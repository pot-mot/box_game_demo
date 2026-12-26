import type {StateHandler} from '../types.ts'
import {
    AIR_DAMPING,
    AIR_CONTROL_FACTOR,
    SLOPE_RECOVER_THRESHOLD,
    FALL_MAX_SPEED_MULTIPLIER,
    FALL_SLIDE_MIN_NY,
    STATE_FLIP_MIN_TIME,
    SWIM_ENTER_FLUID,
} from '../constants.ts'
import {isSupportedOn, projectToSlope} from '../ground.ts'
import {fluidFractionOf, swimVelocityY} from '../fluid.ts'
import {v3Length} from '../../../physics/rapier_utils.ts'
import {moveSpeedOf} from '../../types.ts'
import {canStartAirAttack} from './air_attacking.ts'
import {canAffordStaminaEntry} from '../../stamina/runtime.ts'
import {canEnterFlight} from './flying.ts'

export const fallingHandler: StateHandler = {
    enter: () => {},
    update: (dt, input, entity) => {
        const len = Math.hypot(input.dx, input.dz)
        const linvel = entity.body.linvel()
        const vx = linvel.x
        const vz = linvel.z
        let newVx: number
        let newVz: number
        if (len < 0.001) {
            newVx = vx * AIR_DAMPING
            newVz = vz * AIR_DAMPING
        } else {
            const speed = moveSpeedOf(entity)
            const tx = (input.dx / len) * speed
            const tz = (input.dz / len) * speed
            newVx = vx + (tx - vx) * AIR_CONTROL_FACTOR
            newVz = vz + (tz - vz) * AIR_CONTROL_FACTOR
        }
        /* 身体尚未完全出水时延续蹬水曲线，避免水面阻尼吃掉离水速度。 */
        const machine = entity.state.stateMachine
        let vy = linvel.y
        if (machine.swimKickSpeed > 0) {
            if (fluidFractionOf(entity) > 0) vy = swimVelocityY(entity, input, vy, dt)
            else machine.swimKickSpeed = 0
        }
        entity.body.setLinvel({x: newVx, y: vy, z: newVz}, true)
        /* 有支撑面（陡坡）时沿表面滑动（v·n = 0），防止铲地导致接触法线抖动 */
        projectToSlope(entity, newVx, newVz, FALL_SLIDE_MIN_NY)
        /* 钳制总速度（含 vy），防止陡坡下滑/坠落无限加速 */
        const maxSpeed = moveSpeedOf(entity) * FALL_MAX_SPEED_MULTIPLIER
        const finalLinvel = entity.body.linvel()
        const speed = v3Length(finalLinvel)
        if (speed > maxSpeed) {
            const k = maxSpeed / speed
            entity.body.setLinvel({x: finalLinvel.x * k, y: finalLinvel.y * k, z: finalLinvel.z * k}, true)
        }
    },
    exit: () => {},
    transitions: [
        {
            to: 'water_movement',
            guard: (_input, entity) => fluidFractionOf(entity) >= SWIM_ENTER_FLUID,
        },
        {
            to: 'flying',
            guard: (input, entity) => input.fly && canEnterFlight(entity),
        },
        {
            to: 'walking',
            guard: (input, entity) =>
                isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD)
                && Math.hypot(input.dx, input.dz) > 0.001
                && entity.state.physics.groundedTime >= STATE_FLIP_MIN_TIME,
        },
        {
            to: 'idle',
            guard: (_input, entity) =>
                isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD)
                && entity.state.physics.groundedTime >= STATE_FLIP_MIN_TIME,
        },
        {
            to: 'rolling',
            guard: (input, entity) => input.roll
                && canAffordStaminaEntry(entity.state.stamina, 'roll')
                && entity.state.combat.rollSkill.cooldownTimer <= 0,
        },
        {
            to: 'dying',
            guard: (_input, entity) => entity.state.combat.health <= 0,
        },
        {
            to: 'flinching',
            guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0,
        },
        {
            /* 空中攻击：下落中按攻击键且武器声明了空中链（死亡/受击优先级更高，故置于末尾） */
            to: 'air_attacking',
            guard: (input, entity) => input.attack
                && canAffordStaminaEntry(entity.state.stamina, 'attack')
                && canStartAirAttack(entity),
        },
    ],
}
