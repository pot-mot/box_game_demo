import {describe, expect, it} from 'vitest'
import {createCombatComponent} from '../../../character/combat/types.ts'
import {createWeaponRuntime} from '../../../character/weapon/weapon_runtime.ts'
import {contactDuration, contactStep, createContactQueue} from './hitstop.ts'

const actor = () => createCombatComponent(createWeaponRuntime('long_sword'), 0, () => true, {tendencyId: 'hostileExceptSelf'}, 15)

describe('近战局部顿帧', () => {
    it('同一步内的接触延迟至下一步生效，仅取最长一次且不影响旁观者', () => {
        const queue = createContactQueue()
        const a = actor(), b = actor(), other = actor()
        queue.queue(a, 0.04)
        queue.queue(b, 0.08)
        queue.queue(a, 0.08)
        queue.queue(a, 0.03)
        expect(contactStep(a, 0.01)).toBe(0.01)
        queue.flush()
        expect(contactStep(a, 0.01)).toBeLessThan(0.01)
        expect(contactStep(other, 0.01)).toBe(0.01)
        expect(a.hitstopRemaining).toBeCloseTo(b.hitstopDuration - 0.01)
        expect(a.hitstopDuration).toBe(0.08)
    })

    it('跨帧积分与时间步划分无关，结束后按完整步长推进', () => {
        const replay = (count: number) => {
            const c = actor()
            const q = createContactQueue()
            q.queue(c, 0.073)
            q.flush()
            let total = 0
            for (let i = 0; i < count; i++) total += contactStep(c, 0.2 / count)
            expect(contactStep(c, 0.02)).toBe(0.02)
            return total
        }
        expect(replay(1)).toBeCloseTo(replay(12), 8)
        expect(replay(12)).toBeCloseTo(replay(24), 8)
    })

    it('按实际命中武器的配置区分轻重、蓄力和格挡', () => {
        const c = actor()
        if (c.weapon.type !== 'melee') throw new Error('需要近战武器')
        const w = {...c.weapon, hitstop: {light: 0.03, heavy: 0.09}}
        const segments = Object.values(createWeaponRuntime('long_sword').attacks.segments)
        c.activeSegment = segments.find(s => s.key === 'light')
        expect(contactDuration(c, w, false)).toBe(w.hitstop.light)
        c.activeSegment = segments.find(s => s.key === 'heavy')
        expect(contactDuration(c, w, false)).toBe(w.hitstop.heavy)
        expect(contactDuration(c, w, true)).toBeLessThan(w.hitstop.heavy)
        c.attackCharge = 1
        expect(contactDuration(c, w, false)).toBeGreaterThan(w.hitstop.heavy)
    })
})
