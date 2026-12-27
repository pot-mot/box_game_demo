import type {CharacterEntity} from '../../types.ts'
import {isFastWaterMovement, isWaterMovement, type WaterMovementState} from '../state_names.ts'
import type {CharacterInput, StateHandler} from '../types.ts'
import {
    SWIM_BOOST_MULTIPLIER, SWIM_H_DAMPING, SWIM_SPEED_MULTIPLIER,
    SWIM_EXIT_FLUID, SLOPE_RECOVER_THRESHOLD, SWIM_INPUT_EPSILON,
} from '../constants.ts'
import {shouldFall, isSupportedOn} from '../ground.ts'
import {fluidFractionOf, swimVelocityY} from '../fluid.ts'
import {moveSpeedOf} from '../../types.ts'
import {canStartAttack} from '../../combat/attack_runtime.ts'
import {canAffordStaminaEntry, canEnterSustainedStamina, isStaminaExhausted, updateStamina} from '../../stamina/runtime.ts'

/** 先处理攻击、出水等高优先级转换，再按输入选定本步唯一水中动作。 */
export const resolveWaterMovement = (input: CharacterInput, entity: CharacterEntity, dt: number): WaterMovementState => {
    const {identity, stateMachine, stamina} = entity.state
    const horizontal = Math.hypot(input.dx, input.dz) > SWIM_INPUT_EPSILON
    const kicking = identity.isPlayer && input.swimLift === 0 && (input.jump || stateMachine.swimKickSpeed > 0)
    const moving = horizontal || input.swimLift !== 0
    const fast = !kicking && moving && input.sprint
        && (isFastWaterMovement(stateMachine.currentState) || canEnterSustainedStamina(stamina))
    const normal = kicking ? 'swim_jumping' : horizontal ? 'swimming'
        : input.swimLift > 0 ? 'ascending' : input.swimLift < 0 ? 'descending' : 'floating'
    const target = !fast ? normal : horizontal ? 'fast_swimming'
        : input.swimLift > 0 ? 'fast_ascending' : 'fast_descending'
    /* 从陆地、空中或攻击进入时，来源状态已结算过本步体力。 */
    if (isWaterMovement(stateMachine.currentState)) updateStamina(stamina, target, dt)
    return isStaminaExhausted(stamina) ? normal : target
}

export const createWaterHandler = (state: WaterMovementState): StateHandler => ({
    enter: () => {},
    update: (dt, input, entity) => {
        const len = Math.hypot(input.dx, input.dz)
        const multiplier = (isFastWaterMovement(state) ? SWIM_BOOST_MULTIPLIER : 1) * entity.state.combat.load.tier.swim
        const v = entity.body.linvel()
        let vx = v.x * SWIM_H_DAMPING
        let vz = v.z * SWIM_H_DAMPING
        if (len > SWIM_INPUT_EPSILON) {
            const speed = moveSpeedOf(entity) * SWIM_SPEED_MULTIPLIER * multiplier
            vx = (input.dx / len) * speed
            vz = (input.dz / len) * speed
        }
        const vy = swimVelocityY(entity, input, v.y, dt, multiplier)
        entity.body.setLinvel({x: vx, y: vy, z: vz}, true)
    },
    exit: () => {},
    transitions: [
        {to: 'dying', guard: (_input, entity) => entity.state.combat.health <= 0},
        {to: 'flinching', guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0},
        {
            to: 'swim_attacking',
            guard: (input, entity) =>
                input.attack
                && canAffordStaminaEntry(entity.state.stamina, 'attack')
                && canStartAttack(entity.state.combat, {
                    dx: input.dx,
                    dz: input.dz,
                    holdDuration: input.attackHoldDuration,
                    attackKey: input.attackKey,
                }),
        },
        {
            to: 'walking',
            guard: (input, entity) =>
                fluidFractionOf(entity) <= SWIM_EXIT_FLUID
                && isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD)
                && Math.hypot(input.dx, input.dz) > SWIM_INPUT_EPSILON,
        },
        {
            to: 'idle',
            guard: (_input, entity) =>
                fluidFractionOf(entity) <= SWIM_EXIT_FLUID
                && isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD),
        },
        {
            to: 'falling',
            guard: (_input, entity) => fluidFractionOf(entity) <= SWIM_EXIT_FLUID && shouldFall(entity),
        },
    ],
})
