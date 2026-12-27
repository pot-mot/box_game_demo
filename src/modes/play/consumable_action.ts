import {DRINK_EFFECT_TIME, SWIM_ENTER_FLUID} from '../../character/state_machine/constants.ts'
import {canStartDrinking} from '../../character/state_machine/states/drinking.ts'
import type {CharacterEntity} from '../../character/types.ts'

/** 效果在喝药状态的生效点执行一次，可由状态或受击取消。 */
export const createConsumableAction = (getActor: () => CharacterEntity | undefined) => {
    let pending: {actor: CharacterEntity; activate: () => void} | undefined
    const request = (activate: () => void): boolean => {
        const actor = getActor()
        if (pending || !actor || !canStartDrinking(actor)) return false
        actor.state.interaction.drink = 'requested'
        pending = {actor, activate}
        return true
    }
    const fixedUpdate = (): void => {
        if (!pending) return
        const {actor, activate} = pending
        const {interaction, combat, stateMachine, environment} = actor.state
        if (getActor() !== actor || !interaction.drink || combat.health <= 0
            || combat.pendingFlinch || combat.pendingKnockdown || stateMachine.air.airborne
            || environment.fluidFraction >= SWIM_ENTER_FLUID) {
            interaction.drink = undefined
            pending = undefined
        } else if (stateMachine.currentState === 'drinking' && stateMachine.stateTime >= DRINK_EFFECT_TIME) {
            pending = undefined
            activate()
        }
    }
    const dispose = (): void => {
        if (pending) pending.actor.state.interaction.drink = undefined
        pending = undefined
    }
    return {request, fixedUpdate, dispose}
}
