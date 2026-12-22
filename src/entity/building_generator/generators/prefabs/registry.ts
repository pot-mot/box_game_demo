import type {BuildingConfig} from '../../validation.ts'
import type {BlockWriter} from '../structures.ts'
import {createVoxelCanvas, snapPropsToSurfaces, type PlacedPropSpec} from '../composite/index.ts'
import {STORMVEIL_PREFAB_IDS, STORMVEIL_PREFAB_PACK, type StormveilPrefabId} from './stormveil/index.ts'
import {resolvePrefabSize, type PrefabLayout, type PrefabModuleSpec, type PrefabPack} from './types.ts'

export {STORMVEIL_PREFAB_IDS, STORMVEIL_PREFAB_PACK, type StormveilPrefabId}
export type {
    PrefabAnchor,
    PrefabAnchorKind,
    PrefabCategory,
    PrefabLayout,
    PrefabModuleSpec,
    PrefabPack,
    PrefabSize,
    PrefabSocket,
    PrefabSocketKind,
} from './types.ts'

/**
 * 模块化箱庭预制体包总注册表：
 * 新增不同风格的箱庭（如东方要塞 / 魔法学院 / 地下墓穴）只需新增一个 PrefabPack 并登记于此，
 * 展示模式、编辑模式预制体笔刷与箱庭配方将自动发现并支持单独生成。
 */
export const PREFAB_PACKS: readonly PrefabPack[] = [
    STORMVEIL_PREFAB_PACK,
]

export const ALL_PREFAB_SPECS: readonly PrefabModuleSpec[] = PREFAB_PACKS.flatMap(pack => pack.specs)

const SPEC_BY_RECIPE = new Map<string, PrefabModuleSpec>(
    ALL_PREFAB_SPECS.map(spec => [spec.recipeId, spec]),
)

export const findPrefabPack = (packId: string): PrefabPack | undefined =>
    PREFAB_PACKS.find(pack => pack.id === packId)

export const findPrefabSpecByRecipe = (recipeId: string): PrefabModuleSpec | undefined =>
    SPEC_BY_RECIPE.get(recipeId)

export const generatePrefabLayout = (config: BuildingConfig): PrefabLayout | undefined =>
    SPEC_BY_RECIPE.get(config.recipe)?.generateLayout(config)

export const writePrefab = (config: BuildingConfig, writer: BlockWriter): PrefabLayout | undefined =>
    SPEC_BY_RECIPE.get(config.recipe)?.write(config, writer)

/**
 * 为单独生成的预制体执行真实体素表面吸附，确保展示模式 / 编辑模式单独放置预制体时装饰件 0 悬空、严密贴合墙面与地面。
 */
export const generateSnappedPrefabProps = (config: BuildingConfig): readonly PlacedPropSpec[] => {
    const spec = SPEC_BY_RECIPE.get(config.recipe)
    if (spec === undefined) return []
    const {sx, sy, sz} = resolvePrefabSize(config, spec)
    const canvas = createVoxelCanvas(sx + 2, sy + 2, sz + 2)
    const layout = spec.write({...config, sizeX: sx, sizeY: sy, sizeZ: sz}, canvas.offsetWriter(0, 0, 0))
    return snapPropsToSurfaces(canvas, layout.props)
}

export const PREFAB_GENERATORS: Record<string, (config: BuildingConfig, writer: BlockWriter) => void> =
    Object.fromEntries(
        ALL_PREFAB_SPECS.map(spec => [
            spec.recipeId,
            (config: BuildingConfig, writer: BlockWriter) => { spec.write(config, writer) },
        ]),
    )
