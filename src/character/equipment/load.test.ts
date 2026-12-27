import {expect, it} from 'vitest'
import {LOAD_TIERS} from './constants.ts'
import {canChangeLoad, loadOf} from './load.ts'

it('负重按上限比例分档，各档包含上界，超过上限只能减重', () => {
    for (const capacity of [16, 57]) {
        for (const [i, tier] of LOAD_TIERS.entries()) {
            const boundary = capacity * tier.limit
            expect(loadOf(boundary - 0.01, capacity).tier).toBe(tier)
            expect(loadOf(boundary, capacity).tier).toBe(tier)
            expect(loadOf(boundary + 0.01, capacity).tier).toBe(LOAD_TIERS[i + 1] ?? tier)
        }
        const overloaded = loadOf(capacity + 2, capacity)
        expect(canChangeLoad(overloaded, capacity + 1)).toBe(true)
        expect(canChangeLoad(overloaded, capacity + 2)).toBe(false)
        expect(canChangeLoad(loadOf(0, capacity), capacity)).toBe(true)
        expect(canChangeLoad(loadOf(0, capacity), capacity + 0.01)).toBe(false)
    }
})
