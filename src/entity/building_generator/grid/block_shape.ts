/** 体素几何形态种类（0 恒为标准实心立方体） */
const VOXEL_SHAPE_KINDS = [
    'cube',
    'slab_bottom',
    'slab_top',
    'slope_1_1',
    'slope_1_2_low',
    'slope_1_2_high',
    'stair_half',
    'stair_quarter',
] as const

type VoxelShapeKind = typeof VOXEL_SHAPE_KINDS[number]

/** 存入 `ShapeStore`（Uint8Array）的形态编码（0 = 立方体） */
type VoxelShapeCode = number

interface DecodedVoxelShape {
    readonly kind: VoxelShapeKind
    readonly dirQuarter: number
}

const VOXEL_SHAPE_CUBE = 0 as const
const VOXEL_SHAPE_SLAB_BOTTOM = 1 as const
const VOXEL_SHAPE_SLAB_TOP = 2 as const

const SLOPE_1_1_BASE = 4
const SLOPE_1_2_LOW_BASE = 8
const SLOPE_1_2_HIGH_BASE = 12
const STAIR_HALF_BASE = 16
const STAIR_QUARTER_BASE = 20

const normQuarter = (dirQuarter: number): number => ((Math.trunc(dirQuarter) % 4) + 4) % 4

/** 编码体素形态与朝向（朝向与 `rotateQuarter` 一致：0=+X, 1=+Z, 2=-X, 3=-Z） */
const encodeVoxelShape = (kind: VoxelShapeKind, dirQuarter = 0): VoxelShapeCode => {
    const q = normQuarter(dirQuarter)
    switch (kind) {
        case 'cube':
            return VOXEL_SHAPE_CUBE
        case 'slab_bottom':
            return VOXEL_SHAPE_SLAB_BOTTOM
        case 'slab_top':
            return VOXEL_SHAPE_SLAB_TOP
        case 'slope_1_1':
            return SLOPE_1_1_BASE + q
        case 'slope_1_2_low':
            return SLOPE_1_2_LOW_BASE + q
        case 'slope_1_2_high':
            return SLOPE_1_2_HIGH_BASE + q
        case 'stair_half':
            return STAIR_HALF_BASE + q
        case 'stair_quarter':
            return STAIR_QUARTER_BASE + q
    }
}

/** 校验编码是否为受支持的体素形态 */
const isValidVoxelShapeCode = (code: number): boolean => {
    if (!Number.isInteger(code)) return false
    if (code >= 0 && code <= 2) return true
    return code >= SLOPE_1_1_BASE && code < STAIR_QUARTER_BASE + 4
}

/** 是否为不透明完整立方体（参与贪心合并与邻居面剔除） */
const isOpaqueCubeShape = (code: number): boolean => code === VOXEL_SHAPE_CUBE

/** 是否为倾斜坡面形态（1:1 斜坡 / 1:2 缓坡上下格） */
const isSlopeShapeCode = (code: number): boolean =>
    code >= SLOPE_1_1_BASE && code < STAIR_HALF_BASE

/** 解码体素形态与朝向（非法编码安全回退为标准立方体） */
const decodeVoxelShape = (code: VoxelShapeCode): DecodedVoxelShape => {
    if (code === VOXEL_SHAPE_SLAB_BOTTOM) return {kind: 'slab_bottom', dirQuarter: 0}
    if (code === VOXEL_SHAPE_SLAB_TOP) return {kind: 'slab_top', dirQuarter: 0}
    if (code >= SLOPE_1_1_BASE && code < SLOPE_1_2_LOW_BASE) {
        return {kind: 'slope_1_1', dirQuarter: code - SLOPE_1_1_BASE}
    }
    if (code >= SLOPE_1_2_LOW_BASE && code < SLOPE_1_2_HIGH_BASE) {
        return {kind: 'slope_1_2_low', dirQuarter: code - SLOPE_1_2_LOW_BASE}
    }
    if (code >= SLOPE_1_2_HIGH_BASE && code < STAIR_HALF_BASE) {
        return {kind: 'slope_1_2_high', dirQuarter: code - SLOPE_1_2_HIGH_BASE}
    }
    if (code >= STAIR_HALF_BASE && code < STAIR_QUARTER_BASE) {
        return {kind: 'stair_half', dirQuarter: code - STAIR_HALF_BASE}
    }
    if (code >= STAIR_QUARTER_BASE && code < STAIR_QUARTER_BASE + 4) {
        return {kind: 'stair_quarter', dirQuarter: code - STAIR_QUARTER_BASE}
    }
    return {kind: 'cube', dirQuarter: 0}
}

/** 顺时针旋转有向体素形态 `deltaQuarter * 90°`（立方体与半砖保持不变） */
const rotateVoxelShape = (code: VoxelShapeCode, deltaQuarter: number): VoxelShapeCode => {
    const {kind, dirQuarter} = decodeVoxelShape(code)
    if (kind === 'cube' || kind === 'slab_bottom' || kind === 'slab_top') return encodeVoxelShape(kind)
    return encodeVoxelShape(kind, dirQuarter + deltaQuarter)
}

export {
    VOXEL_SHAPE_KINDS,
    VOXEL_SHAPE_CUBE,
    VOXEL_SHAPE_SLAB_BOTTOM,
    VOXEL_SHAPE_SLAB_TOP,
    encodeVoxelShape,
    decodeVoxelShape,
    isValidVoxelShapeCode,
    isOpaqueCubeShape,
    isSlopeShapeCode,
    rotateVoxelShape,
}
export type {VoxelShapeKind, VoxelShapeCode, DecodedVoxelShape}
