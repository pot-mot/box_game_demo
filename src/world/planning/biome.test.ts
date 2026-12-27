import {expect, it} from 'vitest'
import {biomeHeight, createBoundaryRegistry, sampleBiome} from '../index.ts'
import {BIOME_FIELD, EDGE_INTERVALS} from '../constants.ts'

it('群系采样可复现且权重归一，种子影响结果', () => {
    const b = sampleBiome(0, 0, 42)
    expect(b.valley + b.forest + b.crag).toBeCloseTo(1)
    expect(sampleBiome(0, 0, 42)).toEqual(b)
    expect(b).not.toEqual(sampleBiome(0, 0, 43))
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
