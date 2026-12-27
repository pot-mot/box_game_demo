import {DRINK_DURATION, DRINK_EFFECT_TIME} from '../../../../../character/state_machine/constants.ts'
import {clamp01, smoothstep} from './gait.ts'

/** 抬起、停顿饮用、放下三个阶段共用动作包络。 */
export const drinkGesture = (time: number): number => {
    const raiseEnd = DRINK_EFFECT_TIME * 0.65
    const raise = smoothstep(clamp01(time / raiseEnd))
    const lower = smoothstep(clamp01((time - DRINK_EFFECT_TIME) / (DRINK_DURATION - DRINK_EFFECT_TIME)))
    return raise * (1 - lower)
}
