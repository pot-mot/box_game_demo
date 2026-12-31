/** 体形高度约四分之一为自动跨越上限。 */
export const STEP_HEIGHT_RATIO = 0.25
export const STEP_CLEARANCE = 0.008
export const STEP_LOOKAHEAD_MARGIN = 0.02
/** 下降段跨缘滑动的向上速度上限（m/s），避免看起来像二次小跳。 */
export const AIR_EDGE_SLIDE_MAX_SPEED = 4.5
export const CHARACTER_LINEAR_DAMPING = 0.2
export const GROUND_VELOCITY_THRESHOLD = 0.05
/** 角色重叠分离的附加速度踢（每边一半，仅辅助防回穿；位置修正才是主要分离手段，过大易把对方弹飞） */
export const CHARACTER_SEPARATION_SPEED = 8
/** 分离坡面补偿生效的支撑面法线 Y 下限（0.5 → 60°；更陡的坡不补偿，避免法线噪声放大位移） */
export const SEPARATION_SLOPE_MIN_NY = 0.5
/** 武器 / 攻击模组切换过渡动画时长（秒） */
export const WEAPON_SWITCH_DURATION = 0.36
/** 切换动画中触发视觉武器挂点切换的归一化进度（0.5 = 手探到背部 / 切换中点） */
export const WEAPON_SWITCH_SWAP_PROGRESS = 0.5
/** 角色贴梯攀爬时的最小体型净空偏移（米，未乘角色缩放） */
export const LADDER_MIN_CLEARANCE = 0.28
/** 角色贴梯攀爬时相对半宽额外预留的净空边距（米，未乘角色缩放） */
export const LADDER_CLEARANCE_PADDING = 0.16
