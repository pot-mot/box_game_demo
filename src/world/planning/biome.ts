import {BIOMES, BIOME_FIELD as field} from '../constants.ts'

const hash = (x: number, z: number, seed: number) => {
    let h = Math.imul(x, field.x) ^ Math.imul(z, field.z) ^ seed
    h = Math.imul(h ^ (h >>> field.shift), field.avalanche)
    return ((h ^ (h >>> field.finish)) >>> 0) / field.range
}

const smooth = (v: number) => v * v * (3 - 2 * v)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const noise = (x: number, z: number, seed: number, spacing: number) => {
    const u = x / spacing, v = z / spacing
    const i = Math.floor(u), j = Math.floor(v)
    const tx = smooth(u - i), tz = smooth(v - j)
    return mix(mix(hash(i, j, seed), hash(i + 1, j, seed), tx),
        mix(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), tx), tz)
}

/** 在绝对世界坐标采样。平滑插值在格线和群系过渡端点的一阶导数均为零。 */
export const sampleBiome = (x: number, z: number, seed: number) => {
    const value = mix(noise(x, z, seed, field.spacing), noise(x, z, seed ^ field.detailSeed, field.detail), field.influence)
    const t = Math.max(0, Math.min(1, (value - field.low) / (field.high - field.low)))
    const valley = 1 - smooth(Math.min(1, t * 2))
    const crag = smooth(Math.max(0, t * 2 - 1))
    const forest = 1 - valley - crag
    const a = BIOMES.valley, b = BIOMES.forest, c = BIOMES.crag
    const blend = (l: number, m: number, r: number) => valley * l + forest * m + crag * r
    const color = (key: 'surface' | 'fog', channel: number) => blend(a[key][channel], b[key][channel], c[key][channel])
    return {valley, forest, crag, cover: blend(a.cover, b.cover, c.cover), sniper: blend(a.sniper, b.sniper, c.sniper),
        relief: blend(a.relief, b.relief, c.relief),
        surface: [color('surface', 0), color('surface', 1), color('surface', 2)] as const,
        fog: [color('fog', 0), color('fog', 1), color('fog', 2)] as const}
}

/** 新区域高度采样器，已固化区域始终采用存档和锁定边界。 */
export const biomeHeight = (x: number, z: number, seed: number) =>
    sampleBiome(x, z, seed).relief * noise(x, z, seed ^ field.reliefSeed, field.detail)

export const biomeCover = (x: number, z: number, seed: number) =>
    hash(Math.floor(x), Math.floor(z), seed ^ field.foliageSeed) < sampleBiome(x, z, seed).cover

export const biomeEnemy = (x: number, z: number, seed: number) =>
    hash(Math.floor(x), Math.floor(z), seed ^ field.enemySeed) < sampleBiome(x, z, seed).sniper ? 'sniper' : 'guard'
