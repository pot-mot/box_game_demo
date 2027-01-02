/** 水体视觉颜色（淡雅清透、保留写实反射与克制白沫） */
export const WATER_COLOR_DEEP = 0x164a66
export const WATER_COLOR_SHALLOW = 0x4ba3bd
export const WATER_OPACITY = 0.48
export const WAVE_STRENGTH = 0.55
export const REFRACTION_STRENGTH = 0.036
export const ENV_TOP_COLOR = 0x8ec6ee
export const ENV_BOTTOM_COLOR = 0x345d78
export const WATER_FOAM_COLOR = 0xdbe9f2
export const WATER_DEPTH_ABSORB = 0.28
export const WATER_FOAM_DEPTH = 0.26
export const WATER_SUN_DIRECTION = [7, 10, 4] as const
export const WATER_AMBIENT_FLOW = [0.18, 0.11] as const

/** 水面物理扰动（注入实时 2D 波动方程 FBO）阈值 */
export const WATER_IMPULSE_MIN_HSPEED = 0.15
export const WATER_IMPULSE_MIN_VSPEED = 0.35

/** 空气 / 气流视觉 */
export const AIR_COLOR = 0xbfe8ff
export const AIR_EDGE_COLOR = 0xeaf8ff
export const AIR_OPACITY = 0.10

/** 力场视觉（半透明紫色） */
export const FORCE_FIELD_COLOR = 0x8a2be2
export const FORCE_FIELD_EDGE_COLOR = 0xd7b3ff
export const FORCE_FIELD_OPACITY = 0.22
