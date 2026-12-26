export const WORLD_FORMAT = 1
export const BIOME_FIELD = {
    spacing: 384, detail: 96, influence: 0.18, low: 0.26, high: 0.74,
    x: 374761393, z: 668265263, avalanche: 1274126177, shift: 13, finish: 16, range: 4294967296,
    detailSeed: 739, reliefSeed: 1741, enemySeed: 2851, foliageSeed: 3457,
} as const
export const BIOMES = {
    valley: {surface: [0.48, 0.66, 0.49], fog: [0.59, 0.72, 0.77], cover: 0.38, sniper: 0.16, relief: 6},
    forest: {surface: [0.28, 0.48, 0.26], fog: [0.42, 0.60, 0.55], cover: 0.84, sniper: 0.38, relief: 18},
    crag: {surface: [0.70, 0.61, 0.50], fog: [0.71, 0.65, 0.60], cover: 0.08, sniper: 0.68, relief: 64},
} as const
export const SIMULATION = {interval: 300, cooldown: 600, maxCamps: 2, batch: 8, milliseconds: 2} as const
export const STREAM_BUDGET = {resident: 32, loads: 3, writes: 2, transitions: 4, workers: 3, queued: 16, terrain: 1} as const
export const STREAM_RADII = {active: 32, visible: 96, distant: 256, cached: 384, margin: 12} as const
export const EDGE_INTERVALS = 16
export const MAX_REGIONS_PER_FOOTPRINT = 65536
export const MAX_BLOCK_BYTES = 16 * 1024 * 1024
export const REGION_PACK_CONCURRENCY = 4
export const CHECKSUM_INITIAL = 2166136261
export const CHECKSUM_FACTOR = 16777619
export const DEFAULT_WALKER = {diameter: 0.8, height: 1.8, maxGrade: 1} as const
