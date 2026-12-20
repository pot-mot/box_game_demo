/** AI 感知轮询间隔（秒），按固定物理时间节流。 */
export const AI_PERCEPTION_INTERVAL = 0.1
/** 固定步进累计的浮点容差（秒）。 */
export const AI_PERCEPTION_EPSILON = 0.0001
/** 失去视线后的调查记忆时长（秒）。 */
export const AI_LOST_SIGHT_MEMORY = 1.5
/** 战斗目标允许离开侦测半径的倍率。 */
export const AI_TARGET_RELEASE_RANGE_FACTOR = 1.3
/** 前向与目标方向的余弦阈值，排除开口 90° 的后方盲区，边界可见。 */
export const AI_VISION_HALF_ANGLE_COS = -Math.SQRT1_2

export const STALL_INPUT_EPS = 0.001
/** 检测窗口内水平位移超过该值（m）即视为"在动"，刷新锚点与计时 */
export const STALL_CHECK_TRAVEL = 0.5
/** 持续有移动意图但无位移超过该时长（秒）→ 触发卡死恢复 */
export const STALL_TIMEOUT = 2.0
/** 战斗卡死强制放弃后的重新接敌冷却（秒），防止超时→peace→立即回 chase 的空转循环 */
export const COMBAT_REENTRY_COOLDOWN = 3.0
/** 追击活动半径默认值（m）：角色属性 `CharacterEntity.chaseLeashRadius` 的默认来源，
 * 距行为原点超过该值时放弃追击，防止同速目标把角色拖向无限远 */
export const DEFAULT_CHASE_LEASH_RADIUS = 20
/** combat 卡死横向绕行重试的最大次数：达到后仍卡死才放弃战斗 */
export const COMBAT_STALL_MAX_RETRIES = 3
/** combat 卡死重试的绕行时长（秒）：偏转方向侧向移动，打破贴脸顶牛/正面被堵 */
export const COMBAT_STALL_DETOUR_DURATION = 1.0
/** 脱战距离滞回系数：放弃战斗的距离阈值 = detectionRange × 系数（进入用 detectionRange），
 * 防止边界抖动/受击仇恨目标超距时 combat 一闪即灭 */
export const COMBAT_LOSE_RANGE_FACTOR = 2

/** 远程出招前允许的瞄准角误差（rad，约 20°）：未对准目标时先转向瞄准，不背身开火 */
export const AIM_ALIGN_HALF_ANGLE = Math.PI / 9

/** 远程 AI 瞄准提前量上限（秒）：按目标速度 × 弹丸飞行时间预测落点，
 * 飞行时间超过该值（极慢弹丸 / 超远目标）时不再继续外推，避免子弹飞向目标前方过远处 */
export const MAX_AIM_LEAD_TIME = 1.2

/** 风筝后撤窗口（秒）：开火动作期间持续后撤，动作结束后至少再保留该时长的整速后撤。
 * 远程攻击动作常长于 `COMBAT_SHOT_INTERVAL`，缺少该窗口会让风筝 AI 被开火动作占满全部时间，
 * 表现为原地站桩开火、从不拉开距离 */
export const KITE_RETREAT_WINDOW = 2.5

/** 风筝后撤进度阈值（m）：进入 kite 后拉开距离不足该值视为「无法脱离」（被同速目标咬住 / 被堵），
 * 超过 `kiteTimeout` 才切回攻击或追击；有进展时持续后撤，不再按时间强行中断风筝 */
export const KITE_PROGRESS_EPS = 0.5

/** 战斗期全向重选间隔（秒）；当前目标可见时保留目标，到期后按无遮挡候选选择最近目标。 */

export const COMBAT_RETARGET_INTERVAL = 10

/** 远程 AI 两次开火之间的最小间隔（秒）：与武器起手就绪（冷却）共同节流。
 * 退避类状态（kite / flee）据此形成「后退逃跑 + 回身射击」交替（kite 另加 `KITE_RETREAT_WINDOW`）；
 * 环绕/逼近类状态（volley / approach）据此在两次射击之间恢复走位 */
export const COMBAT_SHOT_INTERVAL = 1.0

/* ── 反应式盾格挡 ── */
/** 威胁判定半径（m）：战斗目标在此范围内正在起手 / 开火且朝向我方时反应式举盾 */
export const AI_DEFEND_RANGE = 3.5
/** 目标攻击方向朝向我方的最小点积（cos 阈值，约 72°）：低于该值视为不构成正面威胁，不举盾 */
export const AI_DEFEND_FACING_DOT = 0.3
/** 单次举盾窗口时长默认值（秒）：举盾是「反应」而非持续姿态；对连续攻击的敌人举满该时长即落盾。
 *  逐角色可经 `CharacterEntity.aiBlockDuration` 覆写。 */
export const DEFAULT_AI_BLOCK_DURATION = 0.4
/** 两次举盾之间最短间隔默认值（秒）：冷却期内不发起新举盾，保证 AI 在长时间对拼中仍能出手攻击。
 *  逐角色可经 `CharacterEntity.aiBlockCooldown` 覆写。 */
export const DEFAULT_AI_BLOCK_COOLDOWN = 1.2
