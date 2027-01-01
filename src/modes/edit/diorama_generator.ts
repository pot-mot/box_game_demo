import type {DioramaSizeBounds, DioramaSizeSpec} from '../../composition/diorama/types.ts'
import {DIORAMA_RECIPE_IDS, findDioramaRecipe} from '../../composition/diorama/recipes/index.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'

const INT_PATTERN = /^-?\d+$/

/** 严格解析整数输入：空串、小数、非数字或超出安全整数范围均返回 undefined */
export const parseStrictInt = (raw: string | number): number | undefined => {
    const text = String(raw).trim()
    if (!INT_PATTERN.test(text)) return undefined
    const value = Number(text)
    return Number.isSafeInteger(value) ? value : undefined
}

export interface DioramaGeneratorOption {
    readonly id: string
    readonly labelKey: StringLocaleKey
    readonly sizeBounds?: DioramaSizeBounds
}

export const dioramaGeneratorOptions = (): readonly DioramaGeneratorOption[] => [
    ...DIORAMA_RECIPE_IDS.filter(id => id === 'stormveil'),
    ...DIORAMA_RECIPE_IDS.filter(id => id !== 'stormveil'),
].map(id => {
    const recipe = findDioramaRecipe(id)
    return {
        id,
        labelKey: recipe?.labelKey ?? 'diorama.recipe.fortress',
        sizeBounds: recipe?.sizeBounds,
    }
})

export const randomDioramaSeed = (): number => (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0

export interface DioramaGeneratorParams {
    readonly recipeId: string
    readonly seed: number
    readonly size?: DioramaSizeSpec
}
