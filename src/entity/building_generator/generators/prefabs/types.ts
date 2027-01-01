import type {BuildingConfig} from '../../validation.ts'
import type {BlockWriter} from '../structures.ts'
import type {PlacedPropSpec, SocketDir} from '../composite/types.ts'

export type PrefabSocketKind =
    | 'passage'
    | 'one_way'
    | 'locked'
    | 'rooftop'
    | 'vertical'
    | 'world_portal'

export interface PrefabSocket {
    readonly id: string
    readonly position: readonly [number, number, number]
    readonly dir: SocketDir
    readonly kind: PrefabSocketKind
    readonly width: number
}

export type PrefabAnchorKind =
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

export interface PrefabAnchor {
    readonly id: string
    readonly position: readonly [number, number, number]
    readonly dir: SocketDir
    readonly kind: PrefabAnchorKind
    /** 可选垂直行程 / 攀爬高度（梯子 / 升降梯 / 闸门用） */
    readonly spanY?: number
}

export type PrefabCategory = 'base' | 'defense' | 'parkour' | 'interior' | 'climax'

export interface PrefabSize {
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
}

export interface PrefabLayout {
    readonly prefabId: string
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
    readonly sockets: readonly PrefabSocket[]
    readonly anchors: readonly PrefabAnchor[]
    readonly props: readonly PlacedPropSpec[]
}

export interface PrefabModuleSpec {
    readonly packId: string
    readonly id: string
    readonly recipeId: string
    readonly category: PrefabCategory
    readonly minSize: PrefabSize
    readonly defaultSize: PrefabSize
    readonly maxSize: PrefabSize
    readonly generateLayout: (config: BuildingConfig) => PrefabLayout
    readonly write: (config: BuildingConfig, writer: BlockWriter) => PrefabLayout
}

/** 预制结构所属主题风格包（支持史东薇尔哥特风格以及未来扩展更多箱庭风格包） */
export interface PrefabPack {
    readonly id: string
    /** 主题包本地化名称键 */
    readonly titleKey: string
    /** 主题包包含的全部参数化预制结构定义 */
    readonly specs: readonly PrefabModuleSpec[]
}

const clampInt = (value: number, min: number, max: number): number =>
    Math.max(min, Math.min(max, Math.floor(value)))

/** 预制结构内部排布风格（按种子与尺寸确定性选择） */
export const PREFAB_LAYOUT_STYLES = ['compact', 'winged', 'courtyard', 'terraced', 'ruined'] as const
export type PrefabLayoutStyle = typeof PREFAB_LAYOUT_STYLES[number]

/** 参数化预制体派生参数（房间数、排布风格与风化坍塌率） */
export interface PrefabGenParams {
    readonly roomCount: number
    readonly layoutStyle: PrefabLayoutStyle
    readonly ruinRatio: number
}

/** 根据种子与尺寸确定性派生预制体内部复杂度参数 */
export const resolvePrefabParams = (
    config: BuildingConfig,
    size: {readonly sx: number; readonly sy: number; readonly sz: number},
): PrefabGenParams => {
    const area = size.sx * size.sz
    const maxRooms = area >= 520 ? 5 : area >= 360 ? 4 : area >= 220 ? 3 : area >= 120 ? 2 : 1
    let state = (config.seed ^ (size.sx * 73856093) ^ (size.sz * 19349663) ^ 0x5f3759df) >>> 0
    const next = (): number => {
        state = (state + 0x6d2b79f5) >>> 0
        let t = state
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const roomCount = 1 + Math.floor(next() * maxRooms)
    const layoutStyle = PREFAB_LAYOUT_STYLES[Math.floor(next() * PREFAB_LAYOUT_STYLES.length)]
    const ruinRatio = layoutStyle === 'ruined' ? 0.22 + next() * 0.13 : 0.08 + next() * 0.14
    return {roomCount, layoutStyle, ruinRatio}
}

/** 将外部请求的建筑尺寸钳位到预制结构的合法三轴范围 */
export const resolvePrefabSize = (
    config: BuildingConfig,
    spec: Pick<PrefabModuleSpec, 'minSize' | 'maxSize'>,
): {readonly sx: number; readonly sy: number; readonly sz: number} => ({
    sx: clampInt(config.sizeX, spec.minSize.sizeX, spec.maxSize.sizeX),
    sy: clampInt(config.sizeY, spec.minSize.sizeY, spec.maxSize.sizeY),
    sz: clampInt(config.sizeZ, spec.minSize.sizeZ, spec.maxSize.sizeZ),
})
