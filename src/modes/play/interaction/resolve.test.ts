import {describe, it, expect} from 'vitest'
import {collectInteractions} from './resolve.ts'
import type {InteractionTarget} from '../../../character/interaction/types.ts'

const target = (key: string, x: number, z: number): InteractionTarget => ({
    key, kind: 'test', prompt: key, x, y: 0, z, score: 0,
})

describe('交互目标择优', () => {
    it('从前方候选中取最近者', () => {
        const picked = collectInteractions(
            [], [target('far', 0, 2), target('near', 0, 1)],
            0, 0, 0,
            0, 1,
        )
        expect(picked?.key).toBe('near')
    })

    it('侧后方目标仍可选择，默认优先正面目标，无正面目标时回退最近项', () => {
        const list: InteractionTarget[] = []
        const nearby = [target('behind', 0, -1), target('side', 1.5, 0)]
        const picked = collectInteractions(list, [...nearby, target('front', 0, 2)], 0, 0, 0, 0, 1)
        expect(picked?.key).toBe('front')
        expect(list.map(t => t.key)).toEqual(['behind', 'side', 'front'])
        expect(collectInteractions(list, nearby, 0, 0, 0, 0, 1)?.key).toBe('behind')
    })

    it('超出最大距离的目标被过滤', () => {
        const picked = collectInteractions([], [target('far', 0, 100)], 0, 0, 0, 0, 1)
        expect(picked).toBeUndefined()
    })

    it('无候选返回 undefined', () => {
        expect(collectInteractions([], [], 0, 0, 0, 0, 1)).toBeUndefined()
    })
})
