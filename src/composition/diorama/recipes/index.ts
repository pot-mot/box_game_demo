import type {DioramaBlueprint, DioramaSizeBounds, DioramaSizeSpec} from '../types.ts'
import {createFortressBlueprint} from './fortress.ts'
import {createDungeonBlueprint} from './dungeon.ts'
import {createStormveilBlueprint, STORMVEIL_SIZE_BOUNDS} from './stormveil/index.ts'

export interface DioramaRecipe {
    readonly id: string
    /** 可选三轴尺寸约束（声明后箱庭面板开放 X/Y/Z 尺寸配置与最小限幅） */
    readonly sizeBounds?: DioramaSizeBounds
    readonly build: (seed: number, size?: DioramaSizeSpec) => DioramaBlueprint
}

const RECIPES: readonly DioramaRecipe[] = [
    {id: 'fortress', build: createFortressBlueprint},
    {id: 'dungeon', build: createDungeonBlueprint},
    {id: 'stormveil', sizeBounds: STORMVEIL_SIZE_BOUNDS, build: createStormveilBlueprint},
]

export const DIORAMA_RECIPE_IDS: readonly string[] = RECIPES.map(recipe => recipe.id)

export const findDioramaRecipe = (id: string): DioramaRecipe | undefined =>
    RECIPES.find(recipe => recipe.id === id)

/** 按配方尺寸上下限钳位三轴整数尺寸 */
export const clampDioramaSize = (size: DioramaSizeSpec | undefined, bounds: DioramaSizeBounds): DioramaSizeSpec => {
    const raw = size ?? bounds.defaultSize
    const clamp = (v: number, min: number, max: number, fallback: number): number => {
        const n = Number.isFinite(v) ? Math.round(v) : fallback
        return Math.max(min, Math.min(max, n))
    }
    return {
        sizeX: clamp(raw.sizeX, bounds.min.sizeX, bounds.max.sizeX, bounds.defaultSize.sizeX),
        sizeY: clamp(raw.sizeY, bounds.min.sizeY, bounds.max.sizeY, bounds.defaultSize.sizeY),
        sizeZ: clamp(raw.sizeZ, bounds.min.sizeZ, bounds.max.sizeZ, bounds.defaultSize.sizeZ),
    }
}

export const createDioramaBlueprint = (
    recipeId: string,
    seed: number,
    size?: DioramaSizeSpec,
): DioramaBlueprint | undefined => {
    const recipe = findDioramaRecipe(recipeId)
    if (recipe === undefined) return undefined
    const resolvedSize = recipe.sizeBounds === undefined ? size : clampDioramaSize(size, recipe.sizeBounds)
    return recipe.build(seed, resolvedSize)
}
