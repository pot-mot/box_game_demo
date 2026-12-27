import {steerInAir} from '../air.ts'
import type {StateHandler} from '../types.ts'
import {
    SLOPE_RECOVER_THRESHOLD,
    FALL_SLIDE_MIN_NY,
    STATE_FLIP_MIN_TIME,
    SWIM_ENTER_FLUID,
} from '../constants.ts'
import {isSupportedOn, projectToSlope} from '../ground.ts'
import {fluidFractionOf, swimVelocityY} from '../fluid.ts'
import {canStartAirAttack} from './air_attacking.ts'
import {canAffordStaminaEntry} from '../../stamina/runtime.ts'
import {canEnterFlight} from './flying.ts'

export const fallingHandler: StateHandler = {
    enter: () => {},
    update: (dt, input, entity) => {
        const linvel = entity.body.linvel()
        /* 身体尚未完全出水时延续蹬水曲线，避免水面阻尼吃掉离水速度。 */
        const machine = entity.state.stateMachine
        let vy = linvel.y
        if (machine.swimKickSpeed > 0) {
            if (fluidFractionOf(entity) > 0) vy = swimVelocityY(entity, input, vy, dt)
            else if (vy <= 0) machine.swimKickSpeed = 0
        }
        steerInAir(dt, input, entity, vy)
        const v = entity.body.linvel()
        projectToSlope(entity, v.x, v.z, FALL_SLIDE_MIN_NY)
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
