import {Color} from 'three'
import type {ItemCategory, ItemDef} from '../../../inventory/items.ts'
import {BOX_BADGE_COLORS, BOX_DEFAULT_BADGE_COLOR} from '../../../entity/box/constants.ts'
import type {BoxPresetId} from '../../../types/boxPreset.ts'
import type {AreaPresetId} from '../../../types/areaPreset.ts'
import {DEFAULT_GRID_COLOR} from '../../../render/constants.ts'
import {
    WATER_COLOR_DEEP, WATER_COLOR_SHALLOW,
    AIR_COLOR, AIR_EDGE_COLOR,
    FORCE_FIELD_COLOR, FORCE_FIELD_EDGE_COLOR,
} from '../../../entity/area/render/constants.ts'

/** 类别代表色（非装备物品模型取色） */
export const CATEGORY_COLORS: Record<ItemCategory, number> = {
    weapon: 0xc96a5a,
    armor: 0x5a7fc9,
    limb: 0x7a9a6a,
    breath: 0xc95ab0,
    block: 0x8a97a8,
    consumable: 0x5abf86,
    material: 0xb09055,
    key: 0xd4af37,
}

/** 十六进制色串（含三位缩写）→ 数值（供预览材质取色） */
const hexToNum = (hex: string): number => new Color(hex).getHex()

/** 箱型预设预览取色（复用箱子徽章底色，避免颜色漂移） */
const BOX_PRESET_PREVIEW: Record<BoxPresetId, {base: number; grid: number}> = {
    common: {base: hexToNum(BOX_DEFAULT_BADGE_COLOR), grid: DEFAULT_GRID_COLOR},
    destructible: {base: hexToNum(BOX_BADGE_COLORS.destructible), grid: DEFAULT_GRID_COLOR},
    burning: {base: hexToNum(BOX_BADGE_COLORS.burning), grid: DEFAULT_GRID_COLOR},
    magnet: {base: hexToNum(BOX_BADGE_COLORS.magnet), grid: DEFAULT_GRID_COLOR},
    elastic: {base: hexToNum(BOX_BADGE_COLORS.elastic), grid: DEFAULT_GRID_COLOR},
}

/** 非箱子方块物品预览取色（区域按预设取色） */
const AREA_PRESET_PREVIEW: Record<AreaPresetId, {base: number; grid: number}> = {
    water: {base: WATER_COLOR_DEEP, grid: WATER_COLOR_SHALLOW},
    air: {base: AIR_COLOR, grid: AIR_EDGE_COLOR},
    force_field: {base: FORCE_FIELD_COLOR, grid: FORCE_FIELD_EDGE_COLOR},
}

/** 方块物品预览取色：箱子按预设取色，区域按区域预设取色 */
export const blockPreviewOf = (def: ItemDef): {base: number; grid: number} | undefined => {
    if (def.boxPreset !== undefined) return BOX_PRESET_PREVIEW[def.boxPreset]
    if (def.areaPreset !== undefined) return AREA_PRESET_PREVIEW[def.areaPreset]
    return undefined
}

/** 缩略图按最长边统一采样，保持物品原始比例。 */
export const ITEM_IMAGE_SIZE = 224
export const ITEM_CAMERA_Z = 12
export const ITEM_YAW = Math.PI / 7
/** 详情悬停时每秒转动的弧度。 */
export const ITEM_TURN_SPEED = Math.PI / 2
export const ITEM_BLOCK_TILT = Math.PI / 6
export const ITEM_BLOCK_BODY = {width: 1, height: 1, depth: 1, mass: 1, friction: 0.5}
export const ITEM_DISPLAY_SIZE = 0.6
export const ITEM_LIGHT = {ambient: 6, key: 10, fill: 3, color: 0xffffff}

/** 无装备网格的道具尺寸，单位为模型局部长度。 */
export const KEY_SHAPE = {
    ring: [0.22, 0.07, 8, 16], ringY: 0.35, shaft: [0.12, 0.74, 0.12], shaftY: -0.24,
    tooth: [0.21, 0.12, 0.12], teethY: [-0.54, -0.32], toothX: 0.14,
} as const
export const FLASK_SHAPE = {
    body: [0.38, 12, 8], neck: [0.15, 0.15, 0.26], neckY: 0.4, lid: [0.18, 0.18, 0.12], lidY: 0.55,
} as const
export const STONE_SHAPE = [0.5, 0.35, 0.42, 6, 4] as const

/** 区分点击与拖动的指针移动阈值。 */
export const ITEM_DRAG_THRESHOLD = 5
/** 给双击整堆转移留出时间，避免详情遮住第二次点击。 */
export const CONTAINER_DETAIL_DELAY_MS = 260

export const INVENTORY_DOUBLE_CLICK_MS = 500
