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

/** 物品图标按最长边统一采样，保持物品原始比例。 */
export const ITEM_IMAGE_SIZE = 224
/** 每帧为静态图标构建模型的毫秒预算，单个模型不可拆分。 */
export const ITEM_DRAW_BUDGET_MS = 6
/** 一次显卡提交最多绘制的正方形图标阵列边长。 */
export const ITEM_BATCH_SIDE = 3
export const ITEM_CAMERA_Z = 12
export const ITEM_YAW = Math.PI / 7
/** 详情悬停时每秒转动的弧度。 */
export const ITEM_TURN_SPEED = Math.PI / 2
export const ITEM_BLOCK_TILT = Math.PI / 6
export const ITEM_BLOCK_BODY = {width: 1, height: 1, depth: 1, mass: 1, friction: 0.5}
export const ITEM_LIGHT = {
    ambient: 6, color: 0xffffff,
    key: {intensity: 10, position: [-3, 5, 4]},
    fill: {intensity: 3, position: [4, 1, -2]},
} as const

/** 无装备网格的道具尺寸，单位为模型局部长度。 */
export const KEY_SHAPE = {
    ring: [0.021, 0.005, 8, 16], ringY: 0.035, shaft: [0.01, 0.08, 0.01], shaftY: -0.022,
    tooth: [0.021, 0.01, 0.01], teethY: [-0.055, -0.037], toothX: 0.012,
} as const
/** 与燃烧瓶同高，瓶身自下而上由瓶底、直身、瓶肩和瓶颈组成。 */
export const FLASK_SHAPE = {
    height: 0.25, neckRadius: 0.015, lipRadius: 0.02, lipHeight: 0.014, corkHeight: 0.022,
    bandHeight: 0.012, bandInset: 0.015, bandThickness: 0.002,
    small: {radius: 0.028, bodyHeight: 0.142, shoulderHeight: 0.02, sides: 8, trim: 'leather'},
    medium: {radius: 0.038, bodyHeight: 0.105, shoulderHeight: 0.052, sides: 12, trim: 'metal'},
    large: {radius: 0.046, bodyHeight: 0.134, shoulderHeight: 0.044, sides: 6, trim: 'gold'},
} as const
export const STONE_SHAPE = [0.08, 0.055, 0.067, 6, 4] as const

/** 区分点击与拖动的指针移动阈值。 */
export const ITEM_DRAG_THRESHOLD = 5
/** 给双击整堆转移留出时间，避免详情遮住第二次点击。 */
export const CONTAINER_DETAIL_DELAY_MS = 260

export const INVENTORY_DOUBLE_CLICK_MS = 500
