import type {movementDefaults} from '../../character/movement.ts'
import {LADDER_SPEED_RATIO, SWIM_BOOST_MULTIPLIER, SWIM_SPEED_MULTIPLIER} from '../../character/state_machine/constants.ts'
import {isHorizontalSwim} from '../../character/state_machine/state_names.ts'
import type {ShowcaseAction} from './actor_handle.ts'

export const showcaseHorizontalSpeed = (action: ShowcaseAction, pace: ReturnType<typeof movementDefaults>): number => {
    if (isHorizontalSwim(action)) {
        return pace.speed * SWIM_SPEED_MULTIPLIER * (action === 'fast_swimming' ? SWIM_BOOST_MULTIPLIER : 1)
    }
    return action === 'walking' ? pace.speed : action === 'sprinting' ? pace.sprintSpeed : 0
}

export const showcaseVerticalSpeed = (action: ShowcaseAction, pace: ReturnType<typeof movementDefaults>): number =>
    action === 'falling' ? -8 : action === 'ladder_climb' ? pace.speed * LADDER_SPEED_RATIO : 0
