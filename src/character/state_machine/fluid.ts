import {jumpHeightOf, type CharacterEntity} from '../types.ts'
import {SWIM_EXIT_FLUID, SWIM_KICK_HEIGHT_RATIO, SWIM_KICK_IMPULSE, SWIM_LIFT_SPEED} from './constants.ts'
import {GRAVITY} from '../../physics/constants.ts'
import type {CharacterInput} from './types.ts'

/** 当前浸没比例（0..1；无区域环境场时为 0）——由 area 的 `float` 场逐帧写入 `entity.environment.fluidFraction` */
export const fluidFractionOf = (entity: CharacterEntity): number =>
    entity.state.environment?.fluidFraction ?? 0

export const swimKickDuration = (jumpHeight: number): number =>
    Math.sqrt(-2 * jumpHeight * SWIM_KICK_HEIGHT_RATIO / GRAVITY)

/** 升降键持续驱动，空格只在按下边沿给一次上升初速，保持水平操控。 */
export const swimVelocityY = (
    entity: CharacterEntity, input: CharacterInput, currentY: number, dt: number, multiplier = 1,
): number => {
    const {stateMachine, identity} = entity.state
    if (fluidFractionOf(entity) <= SWIM_EXIT_FLUID && stateMachine.swimKickSpeed === 0) {
        return currentY
    }
    if (input.swimLift !== 0) {
        stateMachine.swimKickSpeed = 0
        return input.swimLift * SWIM_LIFT_SPEED * multiplier
    }
    if (!identity.isPlayer) return input.jump ? SWIM_KICK_IMPULSE : currentY
    if (input.jump && stateMachine.swimKickSpeed === 0) {
        stateMachine.swimKickSpeed = -GRAVITY * swimKickDuration(jumpHeightOf(entity))
    } else {
        /* 碰到水下顶板时不再向上持续施力。 */
        stateMachine.swimKickSpeed = currentY <= 0 ? 0 : Math.max(0, stateMachine.swimKickSpeed + GRAVITY * dt)
    }
    return stateMachine.swimKickSpeed
}
