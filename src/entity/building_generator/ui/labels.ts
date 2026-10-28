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
}

/** 自由道具本地化名键 */
export const PROP_LABELS: Record<BuildingPropKind, StringLocaleKey> = {
    door: 'prop.door',
    window: 'prop.window',
    fence: 'prop.fence',
    lantern: 'prop.lantern',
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
}

/** 配方 id → 本地化显示名（未知配方回退原 id） */
export const recipeLabel = (id: string): string => {
    const key = RECIPE_LABELS[id]
    return key === undefined ? id : translate(key)
}

/** 在只读字符串列表中找到匹配值（避免不安全类型断言） */
export const findIn = <T extends string>(list: readonly T[], value: string): T | undefined =>
    list.find(item => item === value)
