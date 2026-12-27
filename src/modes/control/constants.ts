// ── 纯摄像机 / 玩家主控 共用的相机常量 ──

/** 纯摄像机默认观察目标（轨道相机的初始目标点） */
export const CAMERA_ORBIT_DEFAULT_TARGET_Y = 0.7
export const CAMERA_ORBIT_DEFAULT_TARGET_Z = -4.6

/** 纯摄像机默认球坐标（偏航 / 俯仰 / 距离） */
export const CAMERA_ORBIT_DEFAULT_YAW = 0
export const CAMERA_ORBIT_DEFAULT_PITCH = 0.46
export const CAMERA_ORBIT_DEFAULT_DISTANCE = 17

/** 纯摄像机距离 / 俯仰范围 */
export const CAMERA_ORBIT_MIN_DISTANCE = 1.5
export const CAMERA_ORBIT_MAX_DISTANCE = 45
export const CAMERA_ORBIT_PITCH_MIN = 0.05
export const CAMERA_ORBIT_PITCH_MAX = 1.45

/** 未聚焦自由旋转的俯仰角范围（对标第一人称，可上下自由环视，留 0.01rad 防万向锁） */
export const CAMERA_FREE_PITCH_MIN = -Math.PI / 2 + 0.01
export const CAMERA_FREE_PITCH_MAX = Math.PI / 2 - 0.01

/** 旋转灵敏度（rad / px） */
export const CAMERA_ORBIT_ROTATE_SENSITIVITY = 0.005
/** 平移灵敏度（距离比例 / px） */
export const CAMERA_ORBIT_PAN_SENSITIVITY = 0.0016
/** 滚轮缩放指数系数（越小越慢；距离按比例缩放，缩小视角时同样平缓） */
export const CAMERA_ORBIT_WHEEL_SENSITIVITY = 1 / 3000
/** 滚轮缩放平滑速率（1/s）：渲染距离逐帧逼近目标距离，消除滚轮跳变 */
export const CAMERA_ZOOM_SMOOTH_FACTOR = 14
/** 聚焦时的观察距离 */
export const CAMERA_ORBIT_FOCUS_DISTANCE = 3.6
/** 聚焦 / 回归 / 跟随过渡速率（1/s，越大越快） */
export const CAMERA_ORBIT_FOCUS_LERP = 6

/** 纯摄像机自由飞行加速倍率（按住 boost 动作时叠加到每帧步长） */
export const FREE_FLIGHT_BOOST_MULTIPLIER = 3
/** 自由浏览持续移动时的最高渐进加速倍率 */
export const FREE_FLIGHT_MAX_SPEED_MULTIPLIER = 4
/** 自由浏览从 1× 平滑加速到最高倍率所需按住时长（秒） */
export const FREE_FLIGHT_ACCEL_DURATION = 2

// ── 玩家主控相机常量 ──

/** 玩家第三人称相机默认球坐标（偏航 / 俯仰 / 距离） */
export const PLAYER_CAMERA_DEFAULT_YAW = Math.PI
export const PLAYER_CAMERA_DEFAULT_PITCH = Math.PI / 6
export const PLAYER_CAMERA_DEFAULT_DISTANCE = 6

/** 玩家相机缩放指数系数（越小越慢；距离按比例缩放，缩小视角时同样平缓） */
export const PLAYER_CAMERA_WHEEL_SENSITIVITY = 1 / 3000
/** 玩家相机缩放平滑速率（1/s）：渲染距离逐帧逼近目标距离，消除滚轮跳变 */
export const PLAYER_CAMERA_ZOOM_SMOOTH_FACTOR = 14
/** 镜头避障触发时的快速拉近速率（1/s）：避免瞬时擦边/柱子/狭缝导致单帧瞬跳 */
export const PLAYER_CAMERA_COLLISION_PULL_IN_FACTOR = 18
/** 镜头避障解除后的拉远恢复速率（1/s）：拉远平滑过渡 */
export const PLAYER_CAMERA_COLLISION_RECOVER_FACTOR = 4.5
/** 镜头避障解除后的最大拉远速度（m/s）：防止离开墙角猛烈回弹 */
export const PLAYER_CAMERA_COLLISION_MAX_RECOVER_SPEED = 8
/** 镜头离开遮挡后开始拉远前的防抖延迟（秒）：消除墙角边缘反复抽搐 */
export const PLAYER_CAMERA_COLLISION_RECOVER_DELAY = 0.12
/** 旋转防穿墙判定的距离容差（米） */
export const PLAYER_CAMERA_ROTATE_BLOCK_EPS = 0.02
/** 环绕球扫分段时，圆弧到弦的最大偏差（米）。 */
export const CAMERA_ORBIT_CHORD_ERROR = 0.01
/** 贴墙旋转二分贴边迭代次数 */
export const PLAYER_CAMERA_ROTATE_SEARCH_STEPS = 5
/** 撞墙后继续用力拖拽触发自动缩近的累计像素阈值 */
export const PLAYER_CAMERA_WALL_PUSH_THRESHOLD = 28
/** 超过阈值后每像素水平拖拽缓慢缩近的距离（米/像素） */
export const PLAYER_CAMERA_WALL_PUSH_SHRINK_PER_PX = 0.008
/** 玩家相机距离范围 */
export const PLAYER_CAMERA_MIN_DISTANCE = 1
export const PLAYER_CAMERA_MAX_DISTANCE = 30

/** 取消聚焦后回到玩家跟随的最长过渡时间（秒）：玩家持续移动时也保证过渡结束 */
export const PLAYER_CAMERA_RETURN_MAX_TIME = 1.5

/** 第三人称构图。占比以站姿高度和屏幕高度为基准。 */
export const FRAMING = {
    /** 身体中心相对画面中心的偏移，向右、向下为正。 */
    offsetX: -0.1, offsetY: 0.2, projectionEpsilon: 1e-6,
    exploration: 0.3, combat: 0.4, min: 0.2, max: 0.5,
    transition: 2,
    followRate: 22, verticalRate: 9, jumpBand: 0.72, snapHeights: 3,
    manualGrace: 0.2, assistSpeed: Math.PI / 3, assistCos: 0.5,
    width: 0.6, height: 0.4, maxPull: 1.5, lockRate: 5, maxPitch: Math.PI / 2 - 0.01,
} as const

/** 判定为「点击」的最大拖拽位移（px，超过视为拖拽旋转视角，不触发攻击 / 不解除锁定） */
export const PLAYER_CLICK_DRAG_THRESHOLD = 5

/** 双击跳跃键切换飞行的最大间隔（秒） */
export const PLAYER_FLY_DOUBLE_TAP_WINDOW = 0.3

/** 短按翻滚 / 长按跑步的按住阈值（秒）：达到后本次按住不再触发翻滚 */
export const PLAYER_ROLL_SPRINT_HOLD_THRESHOLD = 0.3
