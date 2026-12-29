import {isAttackState, type BaseClipState, type CharacterStateName} from '../../../../../character/state_machine/types.ts'
import type {GroundGait} from '../support.ts'
import {walkSpeedScale} from '../../../appearance/constants.ts'
import type {AnimationContext} from '../../../appearance/types.ts'

export const DEFAULT_WALK_STATES = ['walking', 'sprinting', 'flying', 'fast_flying', 'swimming', 'fast_swimming', 'ascending', 'fast_ascending', 'descending', 'fast_descending'] as const satisfies readonly BaseClipState[]

const cycleOf = (state: BaseClipState): BaseClipState => {
    switch (state) {
        case 'fast_flying': return 'flying'
        case 'sprinting': return 'walking'
        case 'fast_swimming': return 'swimming'
        case 'fast_ascending': return 'ascending'
        case 'fast_descending': return 'descending'
        default: return state
    }
}

/** 飞行和垂直动作由各自的周期驱动，不受水平惯性影响。 */
export const locomotionScale = (state: BaseClipState, speed: number): number => {
    const cycle = cycleOf(state)
    return cycle === 'flying' || cycle === 'ascending' || cycle === 'descending' ? 1 : walkSpeedScale(speed)
}

/** 低速缩步，高速适当伸展。步幅受腿长限制，余下的速度变化由步频承担。 */
export const groundStride = (gait: GroundGait, sprint: boolean, speed: number, scale: number): number => {
    const step = sprint ? gait.sprinting : gait.walking
    const ratio = speed / (scale * step.speed)
    const factor = 0.35 + 0.65 * Math.sqrt(ratio)
    return step.stride * scale * Math.min(1.12, factor)
}

/** 走跑共用一步的相位。变速和切换动作时长只改变本步增量，不重新缩放已完成的周期。 */
export const createLocomotionProgress = (
    clipOf: (state: BaseClipState) => {readonly duration: number},
    states: readonly BaseClipState[] = DEFAULT_WALK_STATES,
    gait?: GroundGait,
) => {
    let previous: BaseClipState | undefined
    let progress = 0
    return (state: CharacterStateName, ctx: AnimationContext, dt: number, strideScale?: number): number | undefined => {
        if (isAttackState(state) || !states.includes(state)) {
            previous = undefined
            return undefined
        }
        const cycle = cycleOf(state)
        if (previous !== cycle) progress = 0
        previous = cycle
        const duration = ctx.stateDuration ?? clipOf(state).duration
        if (gait && cycle === 'walking' && strideScale && strideScale > 0) {
            const stride = groundStride(gait, state === 'sprinting', ctx.horizontalSpeed, strideScale)
            progress += dt * ctx.horizontalSpeed / stride
            progress -= Math.floor(progress)
        } else if (duration > 0) {
            progress += dt * locomotionScale(state, ctx.horizontalSpeed) / duration
            progress -= Math.floor(progress)
        }
        return progress
    }
}
