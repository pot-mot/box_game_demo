import {AIR_GRAVITY_SCALE, COYOTE_TIME, SLOPE_RECOVER_THRESHOLD, SWIM_ENTER_FLUID} from '../../../character/state_machine/constants.ts'
import {isFlight, isWaterMovement} from '../../../character/state_machine/state_names.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {originToCenterY} from './collider_desc.ts'
import {CHARACTER_LINEAR_DAMPING} from './constants.ts'

/** 仅脚下真实支撑切断连续落差。支撑宽限、再跳和切换攻击状态都不重置峰值。 */
export const sampleAir = (entity: CharacterEntity, dt: number): void => {
    const {physics, stateMachine, interaction, environment, config} = entity.state
    const {air, currentState} = stateMachine
    const foot = entity.body.translation().y - originToCenterY(config)
    const supported = physics.groundBodyHandle !== undefined && physics.groundBodyHandle !== null
        && physics.groundNormal.y >= SLOPE_RECOVER_THRESHOLD
        && !(currentState === 'jumping' && entity.body.linvel().y > 0)
    const suspended = interaction.ladder !== undefined || isFlight(currentState)
        || isWaterMovement(currentState) || environment.fluidFraction >= SWIM_ENTER_FLUID
    air.landingDrop = 0
    if (supported || suspended) {
        if (supported && !suspended && air.airborne && air.peak !== undefined) {
            air.landingDrop = Math.max(0, air.peak - foot)
        }
        air.peak = foot
        air.airborne = false
        air.coyote = supported ? COYOTE_TIME : 0
        air.extraUsed = 0
    } else {
        air.peak = Math.max(air.peak ?? foot, foot)
        air.airborne = true
        air.coyote = Math.max(0, air.coyote - dt)
    }
}

/** 仅切换角色自身的重力与阻尼，飞行和梯子仍由各自状态接管。 */
export const syncAirPhysics = (entity: CharacterEntity): void => {
    const {stateMachine, interaction, environment} = entity.state
    const {currentState, air} = stateMachine
    const suspended = isFlight(currentState) || interaction.ladder !== undefined
    const airborne = !suspended && !isWaterMovement(currentState) && stateMachine.swimKickSpeed === 0
        && environment.fluidFraction < SWIM_ENTER_FLUID
        && (air.airborne || currentState === 'jumping')
    const scale = airborne ? AIR_GRAVITY_SCALE : 1
    const damping = airborne ? 0 : CHARACTER_LINEAR_DAMPING
    if (!suspended && entity.body.gravityScale() !== scale) entity.body.setGravityScale(scale, true)
    if (entity.body.linearDamping() !== damping) entity.body.setLinearDamping(damping)
}
