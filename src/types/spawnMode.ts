export const SPAWN_MODES = [
    'box',
    'area',
    'character',
    'terrain',
    'building_generator',
    'interactable',
    'slope_block',
    'diorama_generator',
    'brawl_generator',
] as const

export type SpawnMode = typeof SPAWN_MODES[number]
