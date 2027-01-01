/** 第三阶段基础移动参数，时间以秒为单位。 */
export const DEFAULT_JUMP_HEIGHT = 1.25
export const AIR_GRAVITY_SCALE = 1.3 ** 2
export const COYOTE_TIME = 0.1
export const JUMP_BUFFER_TIME = 0.15
export const LANDING_ROLL_WINDOW = 0.5
export const LANDING_ROLL_DAMAGE = 0.5
export const SAFE_FALL_HEIGHT = 3
export const FALL_DAMAGE_PER_UNIT = 8
export const FALL_SPEED_LIMIT = 36
export const AIR_STEER_RATE = 4
export const AIR_BRAKE_RATE = 0.12
export const STEEP_SLOPE_Y = 0.8
export const STEEP_SPEED_FACTOR = 0.8
export const SHALLOW_WATER_FACTOR = 0.8
export const ICE_FRICTION_MAX = 0.15
export const MUD_FRICTION_MIN = 0.7
export const MUD_SPEED_FACTOR = 0.8
export const ICE_RESPONSE_RATE = 4

export const DRINK_DURATION = 0.9
export const DRINK_EFFECT_TIME = 0.55
export const GROUND_DAMPING = 0.85
export const AIR_DAMPING = 0.95
/** 空中转向速度（每帧向目标方向靠拢的比例，0~1，越小越迟缓） */
export const AIR_CONTROL_FACTOR = 0.15
/** 翻滚基础速度（米/秒），沿用走跑分离前的默认翻滚速度 */
export const ROLL_BASE_SPEED = 4.65
/** 斜坡行走法线 Y 分量下限（cos 坡度角）。0.06 → 约 86.6°，覆盖 85° 以下斜坡；90° 垂直面（ny=0）不算着地 */
export const SLOPE_WALK_THRESHOLD = 0.06
/** 行走瞬态棱法线容忍下限：胶囊单点接触跨过 trimesh 网格棱线时，接触法线会瞬时读成
 *  更陡的棱法线（如 85° 坡读到 87.6°）。此区间内仍按支撑面限速投影（总速度 = speed），
 *  防止纯水平回退把角色沿近平垂直墙面一帧甩离表面（dev 每帧 +1m → 永久坠落） */
export const SLOPE_TRANSIENT_MIN_NY = 0.01
/** 从 falling 恢复到行走的法线 Y 分量下限（滞回，高于 SLOPE_WALK_THRESHOLD，防止边界抖动） */
export const SLOPE_RECOVER_THRESHOLD = 0.08
/** 郊狼时间：脱离地面后仍判定为着地的宽限期（秒），覆盖下坡弹跳的短暂悬空，防止误触发 falling */
export const GROUND_KEEP_TIME = 0.3
/** 跳跃落地判定最短滞空时间（秒）：落地恢复支撑且处于下降段后才允许退出 jumping，
 *  防止起跳瞬间的支撑面（coyote 宽限）误触发落地转换 */
export const JUMP_LAND_MIN_TIME = 0.15
/** 宽限期内向支撑面吸附的速率（m/s）：弹跳悬空时快速落回坡面 */
export const SLOPE_SINK_SPEED = 3
/** falling 状态沿支撑面滑动的法线 Y 下限（0.3 → 约 72°；低于此的贴墙接触不投影，保留重力下落） */
export const FALL_SLIDE_MIN_NY = 0.3
/** 状态翻转防抖：walking/idle/falling 之间切换的最低驻留时间（秒），防止接触法线噪声/下坡弹跳导致抖动 */
export const STATE_FLIP_MIN_TIME = 0.15

/* ── 水（游泳 / 漂浮） ── */
/** 浸没比例进入游泳/漂浮阈值（滞回上界：body AABB 浸没过半） */
export const SWIM_ENTER_FLUID = 0.5
/** 浸没比例退出游泳/漂浮阈值（滞回下界） */
export const SWIM_EXIT_FLUID = 0.35
/** 游泳水平速度倍率（相对陆地移速） */
export const SWIM_SPEED_MULTIPLIER = 0.6
/** 长按加速时主动游动的速度倍率，不影响单次蹬水。 */
export const SWIM_BOOST_MULTIPLIER = 1.5
/** 游泳/漂浮水平阻尼（每帧保留比例） */
export const SWIM_H_DAMPING = 0.9
/** AI 导航蹬水速度（m/s） */
export const SWIM_KICK_IMPULSE = 3.5
/** 玩家单次蹬水相对地面跳跃的高度比例。 */
export const SWIM_KICK_HEIGHT_RATIO = 0.5
/** 主动上浮 / 下潜速度（m/s，乘 swimLift 分量） */
export const SWIM_LIFT_SPEED = 1.75

/* ── 跑步 / 飞行 ── */
export const ATTACK_FOOTWORK = {
    settleSpeed: 0.15, response: 8, recoveryResponse: 10, control: 1, recoveryCancel: 0.55,
    assistRadius: 2.5, assistAngle: Math.PI / 3,
} as const
/** 飞行水平移速倍率 */
export const FLY_SPEED_MULTIPLIER = 1.2
/** 主动加速飞行的水平与升降倍率。 */
export const FLY_BOOST_MULTIPLIER = 1.5
/** 飞行方向输入死区。 */
export const FLY_INPUT_EPSILON = 0.001
/** 飞行升降速度（m/s） */
export const FLY_VERTICAL_SPEED = 4
/** 起飞竖直速度（m/s）：双击空格进入飞行后短暂上升，避免贴地即落地 */
export const FLY_TAKEOFF_SPEED = 2.5
/** 起飞阶段时长（秒）：该阶段未按下降时保持上升，之后才允许落地退出 */
export const FLY_TAKEOFF_TIME = 0.3

/* ── 攀爬梯子（上梯 / 爬梯 / 下梯） ── */
/** 普通与加速攀爬分别取有效行走、奔跑速度的一半。 */
export const LADDER_SPEED_RATIO = 0.5
/** 上梯过渡动画时长（秒） */
export const LADDER_MOUNT_DURATION = 0.38
/** 下梯过渡动画时长（秒） */
export const LADDER_DISMOUNT_DURATION = 0.42
/** 触发顶/底端脱梯的最小输入阈值 */
export const LADDER_EXIT_INPUT_THRESHOLD = 0.05
/** 顶部入梯后的初始脚底下降偏移（米） */
export const LADDER_TOP_START_OFFSET = 0.35
/** 底部入梯后的初始脚底抬升偏移（米） */
export const LADDER_BOTTOM_START_OFFSET = 0.12

/** 判定主动水平游动的最小输入长度。 */
export const SWIM_INPUT_EPSILON = 0.001
