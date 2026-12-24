/** 相机视场角 */
export const FOV = 75
/** 相机近裁面 */
export const NEAR = 0.1
/** 相机远裁面 */
export const FAR = 1000
/** 相机初始 Y 高度 */
export const CAMERA_Y = 2

/** 纹理画布尺寸 */
export const TEX_SIZE = 256
/** 纹理网格划分数量（每 TILE_SIZE 世界单位 1 格） */
export const TEX_DIV = 1
/** 纹理平铺单位大小（世界单位） */
export const TILE_SIZE = 0.5
/** 默认网格底色 */
export const DEFAULT_BASE_COLOR = 0x777777
/** 默认网格线颜色 */
export const DEFAULT_GRID_COLOR = 0x999999

/** 箱子 / 碎片表面网格线颜色（烘焙进表面材质纹理） */
export const SURFACE_GRID_COLOR = 0x999999
/** 箱子 / 碎片轮廓线颜色 */
export const SURFACE_EDGE_COLOR = 0x333333

/** 无限网格单元尺寸 */
export const GRID_CELL_SIZE = 1
/** 无限网格有效渲染半径（超出此距离完全透明） */
export const GRID_RADIUS = 64
/** PlaneGeometry 边长（= 2 × GRID_RADIUS） */
export const GRID_PLANE_SIZE = GRID_RADIUS * 2
/** 普通网格线半宽度（世界单位） */
export const GRID_LINE_HALF_WIDTH = 0.02
/** 普通网格线颜色 */
export const GRID_COLOR = 0xbbbbbb
/** 中心轴线颜色 */
export const GRID_CENTER_COLOR = 0xcccccc
/** 中心轴线宽度倍率（相对于普通网格线） */
export const GRID_CENTER_MULTIPLIER = 1.5

// ── 方块人模型共享定义（entity/character/appearance 与 entity/skeleton 共用）──

/** RGB 颜色明暗缩放 */
export const darkenColor = (color: number, factor: number): number => {
    const r = Math.floor(((color >> 16) & 0xff) * factor)
    const g = Math.floor(((color >> 8) & 0xff) * factor)
    const b = Math.floor((color & 0xff) * factor)
    return (r << 16) | (g << 8) | b
}

/** RGB 颜色提亮（夹取到 255） */
export const lightenColor = (color: number, factor: number): number => {
    const r = Math.min(255, Math.floor(((color >> 16) & 0xff) * factor))
    const g = Math.min(255, Math.floor(((color >> 8) & 0xff) * factor))
    const b = Math.min(255, Math.floor((color & 0xff) * factor))
    return (r << 16) | (g << 8) | b
}

/** 身体部位比例（头 : 身 : 腿 ≈ 1.4 : 3.6 : 5） */
export const HEAD_RATIO = 0.14
export const BODY_RATIO = 0.36
export const LEG_RATIO = 0.5

/** 头部宽度系数（相对于 bodyW） */
export const HEAD_WIDTH_RATIO = 0.65

/** 肢体宽度系数（相对于 bodyW 即身宽） */
export const ARM_WIDTH_RATIO = 0.4
export const LEG_WIDTH_RATIO = 0.5

/** 身体前后深度系数（bodyD = bodyW * BODY_DEPTH_RATIO） */
export const BODY_DEPTH_RATIO = 0.75

/** 模型基准尺寸（scale=1 时，与碰撞箱无关） */
export const MODEL_BASE_HEIGHT = 1
export const MODEL_BASE_WIDTH = 0.25

/** 手臂X轴偏移（距离身体侧边的额外间距） */
export const ARM_X_GAP = 0.02
/** 肩峰比颈根低，骨架和动作静止位置共用。 */
export const SHOULDER_HEIGHT = MODEL_BASE_HEIGHT * BODY_RATIO * 0.84

/** 腿部X轴偏移（距离身体中心线的间距） */
export const LEG_X_GAP = 0.04

/** 模型材质粗糙度 */
export const MODEL_ROUGHNESS = 0.6

/** 骨牙象牙白（种族肢体：骷髅骨 / 兽人獠牙共用；脸部贴图与几何装饰同源，避免两处调色漂移） */
export const BONE_IVORY_COLOR = 0xf0ead0

/** 日式精灵金发（精灵种族专属发色，不随阵营调色板变化） */
export const ELF_GOLDEN_HAIR_COLOR = 0xf2cf6b

/** 日式精灵裹胸 / 裹胯的素色亚麻布（配色固定，不随阵营变化） */
export const ELF_CLOTH_COLOR = 0xd6c9a8

/** 骷髅骨腔阴影色（眼窝 / 鼻腔 / 胸腔内部镂空的暗部） */
export const SKELETON_HOLLOW_COLOR = 0x2b2822

/** 骷髅眼窝内的凶光红点（幽红，强化凶相） */
export const SKELETON_EYE_COLOR = 0xd12b1e


/** 背面 / 侧面颜色暗化比例 */
export const BACK_DARKEN_RATIO = 0.55
export const SIDE_DARKEN_RATIO = 0.85

/** 面部 Canvas 纹理尺寸（像素） */
export const FACE_CANVAS_SIZE = 128

/** 髋部 pivot 基准高度（模型本地 Y）：模型原点在脚底，髋部 = 腿长，spine 重置基准 */
export const HIP_Y = MODEL_BASE_HEIGHT * LEG_RATIO

export const LIGHTING_PRESETS = {
    sunny: {sky: 0xd3e6ff, ground: 0xffceb0, ambient: 1.15, sun: 0xffe1b5, power: 2.25, direction: [7, 10, 4], radius: 2.4, background: 0xa6bbcb},
    cloudy: {sky: 0xe2efff, ground: 0xd3c2b5, ambient: 1.85, sun: 0xfff5ed, power: 0.95, direction: [-4, 9, 3], radius: 5, background: 0xa1aaba},
    dramatic: {sky: 0x94baff, ground: 0xb094aa, ambient: 0.82, sun: 0xffbf82, power: 3.6, direction: [-9, 6, -3], radius: 1.5, background: 0x39455f},
} as const

export const SUN_SHADOW = {size: 2048, span: 36, distance: 64, lead: 9, bias: -0.00016, normalBias: 0.018}
export const GRID_SHADOW = {color: 0x151b30, opacity: 0.46}

// 从下到上的截面，分别为高度比例、相对宽深、前移量（深度比例）。
type Section = readonly [height: number, width: number, depth: number, forward?: number]
// 窄身仍需在肩关节处与上臂相接，仅调整锁骨附近的两个截面。
const torsoProfile = (shoulder: number, collar: number, neckWidth = .4, neckDepth = .47): readonly Section[] => [
    [-.083, .69, .7], [.035, .91, .91], [.17, .92, .98],
    [.21, .78, .85], [.36, .76, .78], [.47, .81, .84],
    [.52, .92, .94], [.72, 1, 1, .04], [.824, shoulder, .96], [.879, collar, .79], [.916, .72, .59],
    [.943, neckWidth, neckDepth], [1.04, neckWidth - .05, neckDepth - .05],
]

export const FACET_PROFILES = {
    blade: [[0, .86, .8], [.08, 1, 1], [.77, .77, .84], [.94, .43, .46], [1, .04, .035]],
    plate: [[0, .86, .86], [.09, 1, 1], [.91, 1, 1], [1, .86, .86]],
    orcJaw: [[0, .79, .78], [.18, .96, .96], [.53, 1, 1], [.78, .92, .92], [1, .74, .72]],
    muscle: [[0, .38, .38], [.19, .82, .8], [.5, 1, 1], [.78, .88, .84], [1, .41, .38]],
    gem: [[0, .34, .34], [.36, 1, 1], [.64, 1, 1], [1, .42, .42]],
    head: [[0, .63, .72, .04], [.24, .93, .96], [.72, 1, 1], [.9, .91, .92], [1, .61, .68]],
    robe: [[0, .92, .98], [.25, .8, .86], [.42, .85, .9], [.76, 1, 1], [.93, 1, .96], [1, .76, .8]],
    drape: [[0, 1, .9], [.16, .96, 1], [.74, .85, .95], [1, .77, .8]],
    hood: [[0, .96, .94], [.32, 1, 1], [.63, .86, .87, -.06], [.86, .51, .54, -.21], [1, .13, .18, -.42]],
    // 肩带与骨盆跨过关节中心，转动时与上下肢保持交叠。
    // 胯、腹、胸、颈分别收放，段间共用截面，不在内部生成端盖。
    torso: torsoProfile(1.04, .97),
    orcTorso: torsoProfile(1.04, .97, .66, .68),
    elfTorso: torsoProfile(1.18, 1.1),
    cuirass: [[0, .92, .95], [.24, .82, .86], [.45, .85, .92], [.71, 1, 1, .04], [.91, 1.04, .96], [1, .74, .7]],
    shoulder: [[-.055, .61, .65], [.14, .79, .8], [.55, .94, .94], [.8, 1.1, 1.1], [.935, 1.03, .96], [1.026, .88, .77], [1.075, .47, .42]],
    thigh: [[-.04, .66, .73], [.15, .71, .83], [.64, .87, 1], [.92, .94, 1.09, -.045], [1.08, .86, 1, -.045], [1.18, .53, .69]],
    helmet: [[0, 1, 1], [.48, 1, 1], [.77, .93, .94], [.93, .77, .79], [1, .54, .56]],
    pauldron: [[0, 1, 1], [.15, 1.03, 1.03], [.69, .94, .95], [.9, .73, .78], [1, .43, .52]],
    upper: [[0, .72, .76], [.19, .8, .82], [.68, .95, .94], [.84, 1, 1], [1, .72, .72]],
    forearm: [[0, .78, .82], [.14, .83, .86], [.18, .72, .76], [.67, 1, 1], [1, .86, .86]],
    hand: [[0, .58, .72], [.28, .94, 1], [.73, 1, .96], [1, .76, .74]],
    shin: [[0, 1, 1.48, .27], [.12, 1, 1.5, .27], [.25, .8, .86], [.61, 1, 1, -.06], [.84, .9, .9], [1, .94, .98]],
} as const satisfies Record<string, readonly Section[]>
export const FACET_CUT = {helmet: .76, plate: .68, organic: .49, head: .71, blade: .12, gem: .414}
export const FACET_SEGMENTS = 8

/** 动态光只分配给近处的发光体，不投射额外阴影。 */
export const LOCAL_LIGHT_LIMIT = 10
/** 水面折射离屏渲染目标相对主画布的分辨率倍率（法线扰动下半分辨率几乎无感，片元开销降为 1/4） */
export const REFRACTION_RESOLUTION_SCALE = 0.5
export const LOCAL_LIGHTS = {
    bullet: {color: 0xffbb52, intensity: 0.58, distance: 1.15},
    magic_orb: {color: 0xff9234, intensity: 3.5, distance: 3.4},
    laser: {color: 0xff5f8d, intensity: 2.4, distance: 2.8},
    lightning: {color: 0x8fc8ff, intensity: 4.5, distance: 3.8},
    fire: {color: 0xff7921, intensity: 2.8, distance: 3.1},
    flash: {color: 0xffbe60, intensity: 6, distance: 4},
    /** 室内照明与视线引导点光源（火把 / 火盆 / 赐福与传送碑） */
    torch: {color: 0xffa652, intensity: 9.5, distance: 11},
    brazier: {color: 0xff8c38, intensity: 14, distance: 15},
    beacon: {color: 0xffd27a, intensity: 16, distance: 18},
} as const
