import {DRINK_DURATION, SLOPE_WALK_THRESHOLD, SWIM_ENTER_FLUID} from '../constants.ts'
import type {StateHandler} from '../types.ts'
import type {CharacterEntity} from '../../types.ts'
import {isSupportedOn, shouldFall} from '../ground.ts'

export const canStartDrinking = (entity: CharacterEntity): boolean => {
    const {combat, interaction, environment} = entity.state
    const state = entity.stateMachine.currentState
    return (state === 'idle' || state === 'walking' || state === 'sprinting')
        && combat.health > 0 && !combat.pendingFlinch && !combat.pendingKnockdown
        && interaction.ladder === undefined && environment.fluidFraction < SWIM_ENTER_FLUID
        && isSupportedOn(entity, SLOPE_WALK_THRESHOLD) && !entity.state.stateMachine.air.airborne
}

export const drinkingHandler: StateHandler = {
    enter: entity => {
        entity.state.interaction.drink = 'active'
        entity.body.setLinvel({x: 0, y: entity.body.linvel().y, z: 0}, true)
    },
    update: (_dt, _input, entity) => {
        entity.body.setLinvel({x: 0, y: entity.body.linvel().y, z: 0}, true)
    },
    exit: entity => { entity.state.interaction.drink = undefined },
    transitions: [
        {to: 'dying', guard: (_input, entity) => entity.state.combat.health <= 0},
        {to: 'flinching', guard: (_input, entity) => entity.state.combat.pendingFlinch},
        {to: 'water_movement', guard: (_input, entity) => entity.state.environment.fluidFraction >= SWIM_ENTER_FLUID},
        {to: 'falling', guard: (_input, entity) => shouldFall(entity) || entity.state.stateMachine.air.airborne},
        {to: 'idle', guard: (_input, entity, ctx) =>
            entity.state.interaction.drink !== 'active' || ctx.stateTime >= DRINK_DURATION},
    ],
}
