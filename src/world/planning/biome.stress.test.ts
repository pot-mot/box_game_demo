import {expect, it} from 'vitest'
import {biomeCover, biomeEnemy, sampleBiome} from '../index.ts'
import {BIOMES} from '../constants.ts'

it('从负万米到正万米覆盖三种群系及混合带，成员和植被采样可复现', () => {
    const seen = new Set<string>()
    for (let x = -10000; x <= 10000; x += 32) {
        const b = sampleBiome(x, -x, 42)
        expect(b.valley + b.forest + b.crag).toBeCloseTo(1)
        expect(b.cover).toBeCloseTo(b.valley * BIOMES.valley.cover + b.forest * BIOMES.forest.cover + b.crag * BIOMES.crag.cover)
        for (const key of ['valley', 'forest', 'crag'] as const) if (b[key] > 0.9) seen.add(key)
        if (b.forest > 0 && b.forest < 1) seen.add('mixed')
        const enemy = biomeEnemy(x, -x, 42)
        const cover = biomeCover(x, -x, 42)
        expect(biomeEnemy(x, -x, 42)).toBe(enemy)
        expect(biomeCover(x, -x, 42)).toBe(cover)
    }
    expect(seen).toEqual(new Set(['valley', 'forest', 'crag', 'mixed']))
})
