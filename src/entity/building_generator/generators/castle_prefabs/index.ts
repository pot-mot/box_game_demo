import type {BuildingConfig} from '../../validation.ts'
import type {BlockWriter} from '../structures.ts'
import {
    bellTowerSpec,
    cliffBaseSpec,
    cliffWalkwaySpec,
    gatehouseSpec,
    rampartSpec,
    rooftopWardSpec,
} from './prefabs_outer.ts'
import {
    bossCitadelSpec,
    chapelSpec,
    courtyardSpec,
    darkWingSpec,
    undercroftExitSpec,
} from './prefabs_inner.ts'
import {
    CASTLE_PREFAB_IDS,
    parseCastlePrefabRecipeId,
    type CastlePrefabId,
    type CastlePrefabLayout,
    type CastlePrefabSpec,
} from './types.ts'

export {
    CASTLE_PREFAB_IDS,
    CASTLE_PREFAB_RECIPE_PREFIX,
    castlePrefabRecipeId,
    parseCastlePrefabRecipeId,
} from './types.ts'
export type {
    CastleAnchorKind,
    CastlePrefabAnchor,
    CastlePrefabId,
    CastlePrefabLayout,
    CastlePrefabProp,
    CastlePrefabSize,
    CastlePrefabSocket,
    CastlePrefabSpec,
    CastleSocketDir,
    CastleSocketKind,
} from './types.ts'

/** 全部 11 类史东薇尔参数化预制结构注册表 */
export const CASTLE_PREFAB_SPECS: readonly CastlePrefabSpec[] = [
    cliffBaseSpec,
    gatehouseSpec,
    rampartSpec,
    bellTowerSpec,
    rooftopWardSpec,
    cliffWalkwaySpec,
    courtyardSpec,
    darkWingSpec,
    chapelSpec,
    bossCitadelSpec,
    undercroftExitSpec,
]

const SPEC_BY_ID: ReadonlyMap<CastlePrefabId, CastlePrefabSpec> = new Map(
    CASTLE_PREFAB_SPECS.map(spec => [spec.id, spec]),
)

export const findCastlePrefabSpec = (id: CastlePrefabId): CastlePrefabSpec => {
    const spec = SPEC_BY_ID.get(id)
    if (spec === undefined) throw new Error(`未知城堡预制结构：${id}`)
    return spec
}

export const findCastlePrefabByRecipe = (recipe: string): CastlePrefabSpec | undefined => {
    const id = parseCastlePrefabRecipeId(recipe)
    return id === undefined ? undefined : SPEC_BY_ID.get(id)
}

/** 按配置计算某城堡预制结构的布局（Socket / 语义锚点 / 装饰道具），不写体素 */
export const generateCastlePrefabLayout = (config: BuildingConfig): CastlePrefabLayout | undefined => {
    const spec = findCastlePrefabByRecipe(config.recipe)
    return spec?.generateLayout(config)
}

/** 按配置写入某城堡预制结构体素，返回对应布局 */
export const writeCastlePrefab = (config: BuildingConfig, writer: BlockWriter): CastlePrefabLayout | undefined => {
    const spec = findCastlePrefabByRecipe(config.recipe)
    return spec?.write(config, writer)
}

/** 供 structures.ts 注册的配方映射表 */
export const CASTLE_PREFAB_GENERATORS: Record<string, (config: BuildingConfig, writer: BlockWriter) => void> =
    Object.fromEntries(
        CASTLE_PREFAB_IDS.map(id => {
            const spec = findCastlePrefabSpec(id)
            return [spec.recipeId, (config: BuildingConfig, writer: BlockWriter) => { spec.write(config, writer) }]
        }),
    )
