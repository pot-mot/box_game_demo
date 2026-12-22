import type {VerifiedPathSpec} from '../../../entity/building_generator/types/index.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {clampDioramaSize} from '../blueprint.ts'
import type {DioramaBlueprint, DioramaSizeBounds, DioramaSizeSpec} from '../types.ts'
import {createFortressBlueprint} from './fortress.ts'
import {createDungeonBlueprint} from './dungeon.ts'
import {
    createStormveilBlueprint,
    getStormveilVerifiedPaths,
    STORMVEIL_SIZE_BOUNDS,
} from './stormveil/index.ts'

export {clampDioramaSize} from '../blueprint.ts'

/** 箱庭生成范式标识（支持多风格、多生成方式扩展） */
export type DioramaGeneratorKind = 'composite_voxel' | 'multi_building' | 'dungeon'

export interface DioramaRecipe {
    readonly id: string
    /** 配方本地化名称键（面板与箱庭游玩共用唯一真源） */
    readonly labelKey: StringLocaleKey
    /** 所属风格主题包 id（与 building_generator 预制体包对应） */
    readonly themeId?: string
    /** 生成方式（统一体素画布 / 多建筑组合 / 地牢） */
    readonly generatorKind: DioramaGeneratorKind
    /** 可选三轴尺寸约束（声明后箱庭面板开放 X/Y/Z 尺寸配置与最小限幅） */
    readonly sizeBounds?: DioramaSizeBounds
    readonly build: (seed: number, size?: DioramaSizeSpec) => DioramaBlueprint
    /** 可选：返回经真实 3D 体素双轨寻路校验的连通路径（供箱庭游玩预览叠加显示） */
    readonly getVerifiedPaths?: (seed: number, size?: DioramaSizeSpec) => readonly VerifiedPathSpec[]
}

const RECIPES: readonly DioramaRecipe[] = [
    {id: 'fortress', labelKey: 'diorama.recipe.fortress', generatorKind: 'multi_building', build: createFortressBlueprint},
    {id: 'dungeon', labelKey: 'diorama.recipe.dungeon', generatorKind: 'dungeon', build: createDungeonBlueprint},
    {
        id: 'stormveil',
        labelKey: 'diorama.recipe.stormveil',
        themeId: 'stormveil',
        generatorKind: 'composite_voxel',
        sizeBounds: STORMVEIL_SIZE_BOUNDS,
        build: createStormveilBlueprint,
        getVerifiedPaths: getStormveilVerifiedPaths,
    },
]

export const DIORAMA_RECIPE_IDS: readonly string[] = RECIPES.map(recipe => recipe.id)

export const findDioramaRecipe = (id: string): DioramaRecipe | undefined =>
    RECIPES.find(recipe => recipe.id === id)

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
