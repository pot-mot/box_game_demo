/** 重力加速度（Y 轴向下） */
export const GRAVITY = -9.82
/** 物理固定时间步长 —— 每个物理步恒定推进的仿真时间 */
export const FIXED_TIME_STEP = 1 / 60
/** 每个渲染帧最多执行的物理步数（超出部分作为欠账丢弃，见 docs/design/fixed_step_interpolation.md） */
export const MAX_SUB_STEPS = 3
/** 单渲染帧 delta 上限；须 ≥ MAX_SUB_STEPS × FIXED_TIME_STEP 才能让上限真正生效 */
export const MAX_DT = 0.05
/** 地面 Y 坐标 */
export const GROUND_Y = 0
// --- 碰撞组 ---
// Rapier setCollisionGroups(membership, filter) 使用与 cannon-es 相同的 bitmask 语义：
//   (groupA & maskB) !== 0 && (groupB & maskA) !== 0 时才产生碰撞对。
// 组 1 — 场景默认组（地面、箱子、其他实体）
// 组 2 — 碎片（只与组 1、4、8 碰撞，碎片间不互撞）
// 组 4 — 地形（只与组 1、2 碰撞，地形间不互碰）
// 组 8 — 建筑体素（只与组 1、2 碰撞，建筑间不互碰）
export const DEFAULT_COLLISION_GROUP = 1
export const DEFAULT_COLLISION_MASK = -1
export const FRAGMENT_COLLISION_GROUP = 2
export const FRAGMENT_COLLISION_MASK = 1 | 4 | 8
export const TERRAIN_COLLISION_GROUP = 4
export const TERRAIN_COLLISION_MASK = 1 | 2
export const BUILDING_COLLISION_GROUP = 8
export const BUILDING_COLLISION_MASK = 1 | 2
// 组 16 — 交互物（门 / 闸门 / 升降梯等）：与场景 / 建筑 / 角色碰撞
export const INTERACTABLE_COLLISION_GROUP = 16
export const INTERACTABLE_COLLISION_MASK = 1 | 2 | 8
// 组 32 — 掉落物：sensor（mask 0），不参与物理碰撞，仅靠邻近判定拾取
export const ITEM_COLLISION_GROUP = 32
export const ITEM_COLLISION_MASK = 0
// --- 第三人称镜头防穿模 ---
/** 镜头探测球半径（需大于近平面 0.1 + 命中震动 0.05，避免斜角与震动穿墙） */
export const CAMERA_COLLISION_PROBE_RADIUS = 0.20
/** 镜头遇墙自动缩近的最小保留距离（米）：避免贴脸或穿进角色模型 */
export const CAMERA_COLLISION_MIN_DISTANCE = 0.9
