import {describe, expect, it} from 'vitest'
import {BASE_CLIP_STATES, type BaseClipState} from '../../../../../character/state_machine/types.ts'
import type {BoneAnimationClip} from '../../../../../skeleton/anim/types.ts'
import {HORSE_BASE} from '../../horse/state/form_base.ts'
import {horseBaseClip} from '../../horse/skeleton_animation/clips.ts'
import {WOLF_BASE} from '../../wolf/state/form_base.ts'
import {wolfBaseClip} from '../../wolf/skeleton_animation/clips.ts'
import {WYVERN_BASE} from '../../wyvern/state/form_base.ts'
import {wyvernBaseClip} from '../../wyvern/skeleton_animation/clips.ts'

interface FormCase {
    readonly id: string
    readonly animation: typeof WOLF_BASE.animation
    readonly clip: (state: BaseClipState) => BoneAnimationClip
}

const FORMS: readonly FormCase[] = [
    {id: 'wolf', animation: WOLF_BASE.animation, clip: wolfBaseClip},
    {id: 'horse', animation: HORSE_BASE.animation, clip: horseBaseClip},
    {id: 'wyvern', animation: WYVERN_BASE.animation, clip: wyvernBaseClip},
]

/** 兽形基础动画循环接缝回归：循环状态的烘焙 clip 首帧必须与末帧完全一致 */
describe('兽形基础动画循环接缝', () => {
    for (const form of FORMS) {
        const loopStates = BASE_CLIP_STATES.filter(state => form.animation[state].loop)
        for (const state of loopStates) {
            it(`${form.id} ${state} 首尾姿态一致`, () => {
                const clip = form.clip(state)
                expect(clip.loop, `${form.id}:${state}`).toBe(true)
                for (const track of clip.jointTracks) {
                    const first = track.records[0]
                    const last = track.records[track.records.length - 1]
                    expect(first, `${track.targetId}:first`).toBeDefined()
                    expect(last, `${track.targetId}:last`).toBeDefined()
                    if (first === undefined || last === undefined) continue
                    expect(last.rotation.angleTo(first.rotation), `${track.targetId}:rotation`).toBeLessThan(1e-6)
                    expect(last.position.distanceTo(first.position), `${track.targetId}:position`).toBeLessThan(1e-6)
                }
            })
        }
    }
})
