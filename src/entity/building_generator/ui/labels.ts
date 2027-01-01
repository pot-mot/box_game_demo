import {type SurfaceMaterialId} from '../../../render/materials/index.ts'
import {type BuildingPropKind} from '../props/kinds.ts'
import {translate, type StringLocaleKey} from '../../../i18n/index.ts'

/** 基础表面材质本地化名键 */
export const MATERIAL_LABELS: Record<SurfaceMaterialId, StringLocaleKey> = {
    rock: 'material.rock',
    soil: 'material.soil',
    brick: 'material.brick',
    wood: 'material.wood',
    rusty_iron: 'material.rusty_iron',
    tile: 'material.tile',
    cloth: 'material.cloth',
    dark_stone: 'material.dark_stone',
    mossy_stone: 'material.mossy_stone',
    cracked_brick: 'material.cracked_brick',
    slate: 'material.slate',
    aged_wood: 'material.aged_wood',
    wrought_iron: 'material.wrought_iron',
    gilded_stone: 'material.gilded_stone',
    banner_cloth: 'material.banner_cloth',
}

/** 自由道具本地化名键 */
export const PROP_LABELS: Record<BuildingPropKind, StringLocaleKey> = {
    door: 'prop.door',
    window: 'prop.window',
    fence: 'prop.fence',
    lantern: 'prop.lantern',
    gothic_window: 'prop.gothic_window',
    spire_finial: 'prop.spire_finial',
    balustrade: 'prop.balustrade',
    brazier: 'prop.brazier',
    wall_torch: 'prop.wall_torch',
    tattered_banner: 'prop.tattered_banner',
    iron_cage: 'prop.iron_cage',
    scaffold: 'prop.scaffold',
    barrel_stack: 'prop.barrel_stack',
}

/** 建筑配方本地化名键（按配方 id；未知配方回退原 id） */
export const RECIPE_LABELS: Record<string, StringLocaleKey> = {
    house: 'recipe.house',
    tower: 'recipe.tower',
    wall: 'recipe.wall',
    platform: 'recipe.platform',
    ruin: 'recipe.ruin',
    tree: 'recipe.tree',
    stairs: 'recipe.stairs',
    spiral_stairs: 'recipe.spiral_stairs',
    bridge: 'recipe.bridge',
    great_hall: 'recipe.great_hall',
    keep: 'recipe.keep',
    dungeon: 'recipe.dungeon',
    castle_cliff_base: 'recipe.castle_cliff_base',
    castle_gatehouse: 'recipe.castle_gatehouse',
    castle_rampart: 'recipe.castle_rampart',
    castle_bell_tower: 'recipe.castle_bell_tower',
    castle_rooftop_ward: 'recipe.castle_rooftop_ward',
    castle_cliff_walkway: 'recipe.castle_cliff_walkway',
    castle_courtyard: 'recipe.castle_courtyard',
    castle_dark_wing: 'recipe.castle_dark_wing',
    castle_chapel: 'recipe.castle_chapel',
    castle_boss_citadel: 'recipe.castle_boss_citadel',
    castle_undercroft_exit: 'recipe.castle_undercroft_exit',
    stormveil_castle: 'recipe.stormveil_castle',
    stormveil_segment: 'recipe.stormveil_segment',
}

/** 配方 id → 本地化显示名（未知配方回退原 id） */
export const recipeLabel = (id: string): string => {
    const key = RECIPE_LABELS[id]
    return key === undefined ? id : translate(key)
}

/** 在只读字符串列表中找到匹配值（避免不安全类型断言） */
export const findIn = <T extends string>(list: readonly T[], value: string): T | undefined =>
    list.find(item => item === value)
