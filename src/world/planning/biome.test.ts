import {expect, it} from 'vitest'
import {biomeCover, biomeEnemy, biomeHeight, createBoundaryRegistry, sampleBiome} from '../index.ts'
import {BIOME_FIELD, BIOMES, EDGE_INTERVALS} from '../constants.ts'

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
        seen.add(enemy)
        seen.add(String(cover))
        expect(biomeEnemy(x, -x, 42)).toBe(enemy)
        expect(biomeCover(x, -x, 42)).toBe(cover)
    }
    expect(seen).toEqual(new Set(['valley', 'forest', 'crag', 'mixed', 'guard', 'sniper', 'true', 'false']))
    expect(sampleBiome(0, 0, 42)).not.toEqual(sampleBiome(0, 0, 43))
})

it('地表、雾色、高程及敌人权重在格线两侧连续，共享边界默认使用群系高程', () => {
    for (const x of [-BIOME_FIELD.spacing, -256, 0, BIOME_FIELD.detail, 256]) {
        const sample = (p: number) => {
            const b = sampleBiome(p, 23, 7)
            return [...b.surface, ...b.fog, b.cover, b.sniper, biomeHeight(p, 23, 7)]
        }
        const right = sample(x + 1e-6)
        sample(x - 1e-6).forEach((v, i) => expect(v).toBeCloseTo(right[i], 5))
    }
    const options = {worldId: 'biome', seed: 7, regionSize: 256}
    const a = {rx: -2, rz: 1}, b = {rx: -1, rz: 1}
    const edge = createBoundaryRegistry(options, []).resolve(a, b, [])
    edge.terrainEdge.forEach((v, i) => expect(v).toBe(biomeHeight(-256, 256 + 256 * i / EDGE_INTERVALS, 7)))
    const other = createBoundaryRegistry({...options, heightAt: () => 9}, [edge])
    expect(other.resolve(b, a, [])).toEqual(edge)
})
