import type {CombatSubStrategy, CombatConfig} from '../../../character/ai_strategy/combat.ts'
import type {PeaceConfig, PeaceSubStrategy} from '../../../character/ai_strategy/peace.ts'
import type {OriginConfig, OriginSubStrategy} from '../../../character/ai_strategy/origin.ts'
import type {BoxSpawnEntry} from '../../../character/ai_strategy/types.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {LineOfSightChecker} from './line_of_sight.ts'
import type {CombatState} from './combat/types.ts'
import type {PeaceState} from './peace/types.ts'
import type {NavRunContext, NavSensor} from './nav/types.ts'

export type {CombatSubStrategy, CombatConfig}
export type {PeaceSubStrategy, PeaceConfig}
export type {OriginSubStrategy, OriginConfig}
export type {CombatState}
export type {PeaceState}

/** 箱子生成回调签名 */
export type SpawnBoxCallback = (entry: BoxSpawnEntry, x: number, y: number, z: number, size: {width: number; height: number; depth: number}) => void

/** AI 输入回调：移动方向 + 攻击意图 + 可选显式攻击方向（缺省取移动方向，供边逃边射等移动/攻击分离场景）
 * + 可选格挡保持 + 可选跑步（风筝 / 逃跑需要真正拉开距离时使用，体力由动作层统一扣减） */
export type AISetInput = (dx: number, dz: number, attack: boolean, attackDX?: number, attackDZ?: number, block?: boolean, sprint?: boolean) => void

/** 攻击检测箱检查器：目标是否在角色的攻击检测箱内（缺失时 AI 回退圆形距离判定） */
export type AttackDetectChecker = (character: CharacterEntity, target: CharacterEntity) => boolean

/** AI 运行时上下文（扁平化，combat / peace 字段前缀区分） */
export interface AIContext {
    characterId: number
    /** 不可变初始锚点（创建时位置）：居民策略原点与策略复位用 */
    spawnPoint: {x: number; y: number; z: number}
    /** 实时行为原点：巡逻范围 / 逃跑兜底 / 追击半径判定读它 */
    origin: {x: number; y: number; z: number}
    /** 行为原点更新策略 */
    originStrategy: OriginSubStrategy
    /** 原点策略配置（漫游者间隔） */
    originConfig: OriginConfig
    /** 漫游者距下次原点更新的剩余时间（秒）；和平与战斗期都递减 */
    originTimer: number

    /** 共享 */
    losChecker: LineOfSightChecker | null
    spawnBox?: SpawnBoxCallback

    /** 导航感知子系统运行时上下文 */
    nav: NavRunContext

    /** 导航传感器（共享实例） */
    navSensor: NavSensor | null

    /** 攻击检测箱检查器（仅近战出招触发用，缺失时回退距离判定） */
    attackDetectChecker?: AttackDetectChecker

    /** 角色当前朝向角（rad）：视线扇形门控用，由 world.ts 注入 */
    getFacingAngle?: () => number

    /* ── 视线扇形（节流 + 旋转采样） ── */
    /** 缓存的扇形射线命中距离（长度 = VISION_FAN_RAY_COUNT，复用避免分配） */
    visionFanDists: Float32Array
    /** 缓存扇形投射时的中心朝向角（世界系，含旋转偏移） */
    visionFanYaw: number
    /** 缓存是否已投射过（未投射时须强制投射一次） */
    visionFanValid: boolean
    /** 距下次重扫的剩余帧数 */
    visionFanCooldown: number
    /** 当前整扇旋转偏移（rad）：每次重扫 +VISION_FAN_ROTATE_STEP，达到一个射线步长后回绕 */
    visionFanRotation: number

    /** 当前活跃的 FSM */
    activeFsm: 'peace' | 'combat'

    /* ── 静止检测（卡死自愈） ── */
    /** 连续"有移动意图但无位移"的累计时长（秒） */
    stallTimer: number
    /** 位移检测锚点（上次确认在动时的位置） */
    stallAnchorX: number
    stallAnchorZ: number
    /** 卡死放弃战斗后的重新接敌冷却（秒） */
    combatReentryTimer: number
    /** combat 内连续卡死重试次数（确认移动/重新接敌时重置，达上限才放弃战斗） */
    combatStallRetries: number
    /** combat 卡死重试绕行方向与剩余时长（秒）：chase 期间按此方向侧向移动 */
    combatDetourX: number
    combatDetourZ: number
    combatDetourTimer: number

    /* ── 战斗 FSM 状态 ── */
    combatState: CombatState
    combatStateTime: number
    combatTargetId: number | undefined
    combatStrafeDir: number
    combatStrafeTimer: number
    combatFleeDir: {x: number; z: number}
    /** 本次 kite 期间记录的目标最近距离（m，`-1` = 尚未采样）：用于判定风筝是否真的拉开距离，
     * 从最近接近点算起无进展超过 `kiteTimeout` 才放弃后撤转攻击 / 追击 */
    combatKiteMinDist: number
    combatBurstAttackCount: number
    combatStrategy: CombatSubStrategy
    combatConfig: CombatConfig
    /** 距离下一次「战斗期重新选择目标」尝试的剩余时间（秒）：定时全向扫描，补上朝向盲区 */
    combatRetargetTimer: number
    /** 距离下一次远程开火的剩余时间（秒）：与武器冷却共同节流（`COMBAT_SHOT_INTERVAL`） */
    combatShotTimer: number
    /**
     * 本帧是否处于「站定转身瞄准」流程（由战斗状态在瞄准/开火时置位，`updateAI` 每帧清零）：
     * world.ts 据此把朝向锁到战斗目标；为 false 时朝向跟随移动方向（逃跑时面朝逃跑方向）。
     */
    combatAimActive: boolean
    /**
     * 反应式举盾剩余窗口（秒）：> 0 表示本帧持续举盾。
     * 举盾是「反应」而非持续姿态——对连续攻击的敌人举满 `CharacterEntity.aiBlockDuration` 即落盾，
     * 否则 `blocking`（优先级高于 `attacking`）会让持盾 AI 永远不出手。
     */
    combatBlockTimer: number
    /** 距下一次可发起反应式举盾的剩余冷却（秒）：窗口结束时置为 `CharacterEntity.aiBlockCooldown` */
    combatBlockCooldownTimer: number

    /* ── 和平 FSM 状态 ── */
    peaceState: PeaceState
    peaceStateTime: number
    peaceConfig: PeaceConfig
    waypoint: {x: number; y: number; z: number}
    waitTimer: number
    buildTimer: number
}
