import {GET_UP_PLANT_END, KNOCKDOWN_FALL_RATIO} from '../../../../../character/combat/constants.ts'
import type {BaseClipState} from '../../../../../character/state_machine/types.ts'
import type {JointEulers} from '../creature_runtime/pose.ts'
import type {ProgressAnimationLayer, ProgressWeight} from './progress_composition.ts'

const ease = (value: number): number => {
    const t = Math.max(0, Math.min(1, value))
    return t * t * (3 - 2 * t)
}

/** 躯干先受力，头颈滞后。倒下触地后短暂缓冲，翻身时保持落地姿态，撑起后交还起身片段。 */
export interface ImpactMotion {
    side: number
    forward: number
    recoil: number
    lag: number
    fold: number
    ground: number
    contact: number
}

export const isImpactState = (state: BaseClipState) =>
    state === 'flinching' || state === 'dying' || state === 'knockdown' || state === 'getting_up'

export const impactLayer = (
    state: BaseClipState,
    joints: readonly string[],
    sample: (motion: ImpactMotion) => JointEulers,
    baseWeights: Record<string, ProgressWeight>,
): ProgressAnimationLayer | undefined => {
    if (!isImpactState(state)) return
    const rising = state === 'getting_up'
    const flinch = state === 'flinching'
    const release: ProgressWeight = params => ease(Number(params.stateProgress) / GET_UP_PLANT_END)
    for (const joint of joints) baseWeights[joint] = rising ? release : 0
    return {
        from: 0, to: 1, mode: 'normal',
        weight: rising ? params => 1 - release(params) : 1,
        source: {
            id: 'impact:' + state,
            joints,
            sample: (p, params) => {
                const t = rising ? 1 : state === 'knockdown' ? p / KNOCKDOWN_FALL_RATIO : p
                const pulse = (start: number, peak: number, end: number) =>
                    ease((t - start) / (peak - start)) * ease((end - t) / (end - peak))
                return sample({
                    side: Number(params.impactSide),
                    forward: Number(params.impactForward),
                    recoil: pulse(0, 0.24, 0.88),
                    lag: pulse(0.09, 0.4, 1),
                    fold: pulse(0.08, 0.52, 1),
                    ground: flinch ? 0 : ease((t - 0.39) / 0.58),
                    contact: flinch ? 0 : pulse(0.68, 0.84, 1),
                })
            },
        },
    }
}
