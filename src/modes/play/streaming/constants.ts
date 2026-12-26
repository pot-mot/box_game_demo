export const STREAM_FRICTION = 0.6
export const FLIGHT_LOOKAHEAD = 0.25
export const SUPPORT_RADIUS = 8
export const TERRAIN_STRIDE = 8
export const FOG_COLOR = 0xb9cbd4
export const CAMP = {halfHeight: 0.55, radius: 0.35, spacing: 4} as const
export const LANDING = {above: 2, below: 4, clearance: 0.08, slope: 0.65,
    offsets: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]} as const
