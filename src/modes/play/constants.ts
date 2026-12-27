/** 头顶状态条的显示半径（米）。 */
export const CHARACTER_BAR_RADIUS = 5

/** 锁定目标搜索半径（m，以玩家为圆心） */
export const LOCK_ON_RADIUS = 10
/** 开口 120° 的锁敌圆锥，半角 60° 的余弦。 */
export const LOCK_ON_HALF_ANGLE_COS = 0.5
/** 已锁定目标的脱锁半径（m，大于搜索半径形成迟滞，避免目标在边界反复脱锁/重锁） */
export const LOCK_ON_RELEASE_RADIUS = 12
/** 锁定标记白点直径（m，标记命中锁定点） */
export const LOCK_MARKER_DIAMETER = 0.2

/** 近战命中相机震动：持续时间（秒） */
export const HIT_SHAKE_DURATION = 0.15

/** 近战命中相机震动：最大位移幅度（m，随剩余时间线性衰减） */
export const HIT_SHAKE_AMPLITUDE = 0.022

/** 丢弃物品与玩家的水平距离。 */
export const DROP_DISTANCE = 1.2

/** 遮挡淡出、恢复速率和最低不透明度。 */
export const OCCLUSION = {enter: 10, leave: 4, opacity: 0.5} as const

/** 未配置药水战利品的敌人，按最大生命划分默认掉落。 */
export const MEDIUM_FLASK_ENEMY_HEALTH = 100
export const LARGE_FLASK_ENEMY_HEALTH = 250
