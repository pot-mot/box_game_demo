import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BuildingPropKind} from '../../props/kinds.ts'
import type {BuildingConfig} from '../../validation.ts'
import type {BlockWriter} from '../structures.ts'

/** 11 类史东薇尔参数化预制结构 id */
export const CASTLE_PREFAB_IDS = [
    'cliff_base',
    'gatehouse',
    'rampart',
    'bell_tower',
    'rooftop_ward',
    'cliff_walkway',
    'courtyard',
    'dark_wing',
    'chapel',
    'boss_citadel',
    'undercroft_exit',
] as const

export type CastlePrefabId = typeof CASTLE_PREFAB_IDS[number]

export type CastleSocketDir = '+x' | '-x' | '+z' | '-z'

export type CastleSocketKind =
    | 'passage'
    | 'one_way'
    | 'locked'
    | 'rooftop'
    | 'vertical'
    | 'world_portal'

export interface CastlePrefabSocket {
    readonly id: string
    readonly position: readonly [number, number, number]
    readonly dir: CastleSocketDir
    readonly kind: CastleSocketKind
    readonly width: number
}

export type CastleAnchorKind =
    | 'bonfire'
    | 'loot'
    | 'patrol'
    | 'sniper'
    | 'ambush'
    | 'boss'
    | 'key_guard'
    | 'ladder'
    | 'switch'
    | 'gate'
    | 'one_way_door'
    | 'locked_door'
    | 'elevator'
    | 'teleport'
    | 'breakable'

export interface CastlePrefabAnchor {
    readonly id: string
    readonly position: readonly [number, number, number]
    readonly dir: CastleSocketDir
    readonly kind: CastleAnchorKind
    /** 可选垂直行程 / 攀爬高度（梯子 / 升降梯 / 闸门用） */
    readonly spanY?: number
}

export interface CastlePrefabProp {
    readonly kind: BuildingPropKind
    readonly material: SurfaceMaterialId
    readonly position: readonly [number, number, number]
    readonly yawQuarter: number
}

export interface CastlePrefabLayout {
    readonly prefabId: CastlePrefabId
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
    readonly sockets: readonly CastlePrefabSocket[]
    readonly anchors: readonly CastlePrefabAnchor[]
    readonly props: readonly CastlePrefabProp[]
}

export interface CastlePrefabSize {
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
}

export interface CastlePrefabSpec {
    readonly id: CastlePrefabId
    readonly recipeId: string
    readonly category: 'base' | 'defense' | 'parkour' | 'interior' | 'climax'
    readonly minSize: CastlePrefabSize
    readonly defaultSize: CastlePrefabSize
    readonly maxSize: CastlePrefabSize
    readonly generateLayout: (config: BuildingConfig) => CastlePrefabLayout
    readonly write: (config: BuildingConfig, writer: BlockWriter) => CastlePrefabLayout
}

export const CASTLE_PREFAB_RECIPE_PREFIX = 'castle_' as const

export const castlePrefabRecipeId = (id: CastlePrefabId): string => `${CASTLE_PREFAB_RECIPE_PREFIX}${id}`

export const parseCastlePrefabRecipeId = (recipe: string): CastlePrefabId | undefined => {
    if (!recipe.startsWith(CASTLE_PREFAB_RECIPE_PREFIX)) return undefined
    const raw = recipe.slice(CASTLE_PREFAB_RECIPE_PREFIX.length)
    return (CASTLE_PREFAB_IDS as readonly string[]).includes(raw) ? (raw as CastlePrefabId) : undefined
}
