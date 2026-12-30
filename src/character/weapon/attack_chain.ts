import {isWindupStrike, phaseDurationOf, resolvePhases, type AttackPhase} from '../combat/attack_phases.ts'
import type {ImpactLevel} from '../combat/impact.ts'
import type {AttackEffectConfig} from './attack_effect.ts'
import {HOLD_MODES} from './hold_mode.ts'
import type {AttackModuleId} from './attack_module.ts'
import {chargeDamageBonusOf, type ChargeTuning} from './charge_tuning.ts'
import {translate, type StringLocaleKey} from '../../i18n/index.ts'

/**
 * 攻击链领域模型（武器模组拥有）：
 * - 攻击段（AttackSegment）= 武器的一次可播放动作的**玩法数据**（时长/阶段时序/伤害倍率/冷却/连段）；
 *   动画是段 id 对应的显式骨骼关键帧数据（各体形作者数据在 `body_form/<form>/skeleton_animation/attack_clips/`，缺失时由体形 clip provider 回退公式动画）；
 * - 攻击链（WeaponAttackChain）= 一个攻击键的起手候选 + 主干段播放顺序；
 * - 连段推进 = **段自身声明的 next 转换函数**（按声明顺序求值，第一个守卫通过者胜出），
 *   状态机只负责调度与消费，不再用「槽位下标 / comboChain 字符串索引」表达连段。
 *
 * 依赖方向：weapon/ → combat/attack_phases.ts（阶段与动画参数模型）。武器模组不依赖角色实体与状态机。
 */

/** 攻击键组（输入侧语义，与槽位下标无关）；`air` = 空中攻击键（跳跃/下落中触发） */
export const ATTACK_KEYS = ['light', 'heavy', 'air'] as const
export type AttackKey = typeof ATTACK_KEYS[number]

/** 地面攻击键（不含空中键）：起手/链路参数只需覆盖这两键时使用 */
export const GROUND_ATTACK_KEYS = ['light', 'heavy'] as const satisfies readonly AttackKey[]
export type GroundAttackKey = typeof GROUND_ATTACK_KEYS[number]

/** 攻击键本地化名键（HUD/面板/展示标签用） */
export const ATTACK_KEY_LABELS: Record<AttackKey, StringLocaleKey> = {
    light: 'attack_key.light',
    heavy: 'attack_key.heavy',
    air: 'attack_key.air',
}

/**
 * 段转换求值上下文（状态机每帧构造）：
 * 输入侧信息 + 段冷却查询 —— 守卫只依赖它，不直接触碰实体/物理。
 */
export interface AttackTransitionContext {
    /** 移动输入方向（方向组合键变体用） */
    readonly dx: number
    readonly dz: number
    /** 攻击键按住时长（秒，松开触发蓄力段时携带总时长） */
    readonly holdDuration: number
    /** 本帧按下的攻击键（undefined = 无攻击输入） */
    readonly attackKey: AttackKey | undefined
    /** 查询某段剩余冷却（秒，<= 0 = 就绪） */
    readonly cooldownRemaining: (segmentId: string) => number
}

/** 段转换守卫（武器模组用下方原语组合声明条件变体） */
export type AttackTransitionGuard = (ctx: AttackTransitionContext) => boolean

/** 段转换：to = 目标段 id；按声明顺序求值，第一个守卫通过者胜出（guard 缺省 = 无条件） */
export interface AttackTransition {
    readonly to: string
    readonly guard?: AttackTransitionGuard
}

/**
 * 攻击段冲击（数据驱动，任意段可配多个）：段内时间轴到达 `at` 时对**施术者自身**叠加一次速度冲量，
 * 用于砸地 / 突进 / 反冲等「动作推进到某一程度时推动自己」的编排。
 * 时间与阶段时间线、动画 clip 同一时钟（段总时长 = clip 时长）。
 */
export interface AttackImpulse {
    /** 施加时刻（秒，段内时间轴；首帧 `at = 0` 亦生效） */
    readonly at: number
    /** 冲量方向（世界空间，y 向上；施加时按长度归一化） */
    readonly direction: {readonly x: number; readonly y: number; readonly z: number}
    /** 冲量大小（m/s，直接叠加到当前线速度） */
    readonly speed: number
    /** 仅离地时施加（砸地类：已落地则跳过，避免向地面注入速度） */
    readonly requireAirborne?: boolean
    /** 方向按角色当前朝向旋转（生物突进 / 后踹用；缺省 = 世界空间方向） */
    readonly relativeToFacing?: boolean
}

/** 攻击段（武器模组拥有的一次可播放动作；id 同时是动画键与展示/编辑器清单键） */
export interface AttackSegment {
    /** 段 id（武器内唯一，形如 `{weaponId}_{moduleId}_{key}_{step}`） */
    readonly id: string
    /** 所属攻击模组 id */
    readonly moduleId: AttackModuleId
    /** 所属攻击键 */
    readonly key: AttackKey
    /** 链内序号（1-based） */
    readonly step: number
    /** 动作时长（秒，不含恢复段） */
    readonly duration: number
    /** 恢复时长（秒） */
    readonly recovery: number
    /** 阶段序列（strike / draw / aim / release …；recovery 阶段时长取本段 recovery） */
    readonly phases: readonly AttackPhase[]
    /** 动画资产 id（人形攻击 clip / 体形 provider 的段动画键）；段与动画解耦，不再有多层加权 */
    readonly poseId: string
    /** 伤害倍率（相对武器基础伤害） */
    readonly damageMultiplier: number
    /** 冲击力等级（决定目标受击效果：轻无效果 / 中弱硬直 / 重强硬直 / 倒地） */
    readonly impact: ImpactLevel
    /** 削韧值（命中时从目标韧性扣除；韧性归零触发倒地） */
    readonly poiseDamage: number
    /** 段内冲击序列（按 `at` 升序；缺省 = 空数组，无冲击） */
    readonly impulses?: readonly AttackImpulse[]
    /**
     * 天然武器的命中挂点关节 id（可选）：近战执行器用这些关节的世界矩阵定位命中箱，
     * 支持同一武器在一段内使用不同肢体（马前/后蹄、龙左右翼爪/口/尾）。
     * 缺省 = 当前武器模型挂点（`model.weaponGroup`）。
     */
    readonly hitMountJointIds?: readonly string[]
    /**
     * 本段实际使用的攻击武器 id（可选；吐息等“非主武器段”用）。
     * 缺省 = 角色当前主武器；运行时按该 id 切换执行器与数值来源。
     */
    readonly attackWeaponId?: string
    /**
     * 本段命中窗口的默认武器槽位键（`kind:bodyPart`，如 `weapon:main_hand` / `weapon:breath`）。
     * 动画事件未显式声明 slotKey 时，执行器按此槽位选择武器与命中箱。
     */
    readonly attackSlotKey?: string
    /** 冷却（秒，0 = 无冷却；非 0 时从段触发时刻开始计时，只挡起手） */
    readonly cooldown: number
    /** 招式级攻击特效覆盖（可选；未填字段回退至武器实例或默认推导） */
    readonly attackEffect?: AttackEffectConfig
    /** 直刺时沿武器轴线展开的亮刃长度（米）。 */
    readonly thrustTrail?: number
    /**
     * 蓄力满值所需按住时长（秒，可选）：声明后本段支持「按住蓄力」
     * （玩家按住攻击键 → 冻结在 `chargeable` 阶段起始帧并累积蓄力，松开才出手）。
     * 缺省 = 不可蓄力。AI 不蓄力（`attackHeld` 恒 false）。
     */
    readonly chargeFullTime?: number
    /** 满蓄力时的伤害加成（1 = +100%）：命中时按 `combat.attackCharge` 连续缩放（近战由 `melee_executor` 读取） */
    readonly chargeDamageBonus?: number
    /** 蓄力重击冷却（秒）：仅当松开时蓄力值 > 0 才挂到本段（短按普通攻击不触发） */
    readonly chargeCooldown?: number
    /** 段播完（含恢复段）后的下一状态候选；空数组 = 链终止 */
    readonly next: readonly AttackTransition[]
    /** 显示名覆写（条件变体段用，如「蓄力重劈」）；缺省按 轻击/重击 + 序号 推导 */
    readonly label?: string
}

/** 起手候选：按声明顺序求值（守卫变体在前、兜底在后） */
export interface AttackEntry {
    readonly segmentId: string
    readonly guard?: AttackTransitionGuard
}

/** 单个攻击键的链 */
export interface WeaponAttackChain {
    readonly key: AttackKey
    /** 起手候选（声明顺序 = 优先级；守卫变体在前、兜底在后） */
    readonly entries: readonly AttackEntry[]
    /** 主干段播放顺序（HUD/清单/展示按此枚举；仅作为条件起手变体的段不入列） */
    readonly steps: readonly string[]
}

/** 全套攻击链（武器模组固有数据） */
export interface WeaponAttacks {
    readonly chains: Readonly<Record<AttackKey, WeaponAttackChain>>
    /** 段定义索引（id → 段） */
    readonly segments: Readonly<Record<string, AttackSegment>>
}

/**
 * 武器按攻击模组划分的攻击链 map（键 = 模组 id，仅声明 `attackModules` 中受支持的模组）。
 * 同一把武器在不同模组下可拥有各自独立的连段（如人形单持快剑链 / 双手重劈链）。
 * 缺省入口（`catalog.ts` 的 `weaponAttacksOf`）取武器 `attackModules` 中首个已声明模组。
 */
export type AttackModuleAttacks = Readonly<Partial<Record<AttackModuleId, WeaponAttacks>>>

/** 取某攻击模组的攻击链（该模组未声明攻击链时返回 undefined） */
export const attacksForAttackModule = (attacks: AttackModuleAttacks, moduleId: AttackModuleId): WeaponAttacks | undefined =>
    attacks[moduleId]

/* ── 守卫原语（武器模组组合使用） ── */

/** 无条件通过（兜底转换的显式写法） */
export const always: AttackTransitionGuard = () => true

/** 按下指定攻击键 */
export const pressedKey = (key: AttackKey): AttackTransitionGuard => (ctx) => ctx.attackKey === key

/** 按下非指定攻击键（切链用） */
export const pressedOtherKey = (key: AttackKey): AttackTransitionGuard =>
    (ctx) => ctx.attackKey !== undefined && ctx.attackKey !== key

/** 长按：按住时长 >= 阈值（蓄力段） */
export const holdAtLeast = (seconds: number): AttackTransitionGuard => (ctx) => ctx.holdDuration >= seconds

/** 点按：按住时长 < 阈值 */
export const holdLessThan = (seconds: number): AttackTransitionGuard => (ctx) => ctx.holdDuration < seconds

/** 有移动方向输入（攻击 + 方向组合键变体） */
export const hasMoveInput: AttackTransitionGuard = (ctx) => Math.hypot(ctx.dx, ctx.dz) > 0.001

/** 无移动方向输入 */
export const noMoveInput: AttackTransitionGuard = (ctx) => Math.hypot(ctx.dx, ctx.dz) <= 0.001

/** 目标段冷却已就绪（跨链切段/重新起链） */
export const cooldownReady = (segmentId: string): AttackTransitionGuard =>
    (ctx) => ctx.cooldownRemaining(segmentId) <= 0

/** 组合：全部通过 */
export const allOf = (...guards: readonly AttackTransitionGuard[]): AttackTransitionGuard =>
    (ctx) => guards.every(guard => guard(ctx))

/** 组合：任一通过 */
export const anyOf = (...guards: readonly AttackTransitionGuard[]): AttackTransitionGuard =>
    (ctx) => guards.some(guard => guard(ctx))

/** 取反 */
export const not = (guard: AttackTransitionGuard): AttackTransitionGuard => (ctx) => !guard(ctx)

/* ── 查询与解析 ── */

/** 段定义查询 */
export const findSegment = (attacks: WeaponAttacks, segmentId: string): AttackSegment | undefined =>
    attacks.segments[segmentId]

/** 攻击键的链 */
export const chainOf = (attacks: WeaponAttacks, key: AttackKey): WeaponAttackChain =>
    attacks.chains[key]

/** 某攻击键的起手段是否支持蓄力（段声明 `chargeFullTime`）——输入侧据此决定「按下即蓄力」还是「松开即出招」 */
export const isChargeableKey = (attacks: WeaponAttacks, key: AttackKey): boolean =>
    chainOf(attacks, key).entries.some(entry => attacks.segments[entry.segmentId]?.chargeFullTime !== undefined)

/**
 * 可蓄力段的**有效蓄力时长**（= 蓄力需按住多久到达满蓄力 +100%）。
 *
 * 近战重击的「抬手 → 挥斩」段，蓄力过程就是**缓慢完成抬手**，故满蓄力必须至少覆盖整个抬手段
 * （2:1:2.5 中的「2」）——配置的 `maxChargeTime` 小于抬手段时取下限，避免蓄力过快把整段前摇跳过
 * （即使蓄力时间为 0 也要完整播完一遍前摇）。其余结构（远程拉弓 / 后引 / 后摆、投掷）无此前摇语义，
 * 直接取配置值。
 */
export const effectiveChargeFullTime = (segment: AttackSegment, maxChargeTime: number): number => {
    const phases = resolvePhases(segment.phases)
    if (!isWindupStrike(phases)) return maxChargeTime
    return Math.max(maxChargeTime, phaseDurationOf(phases[0], segment.duration, segment.recovery))
}

/**
 * 用给定蓄力调参覆写攻击链中全部可蓄力段的 `chargeFullTime` / `chargeDamageBonus`
 * （单武器覆盖 / 角色面板覆写用；克隆段，不改武器共享数据）。
 */
export const withChargeTuning = (attacks: WeaponAttacks, tuning: ChargeTuning): WeaponAttacks => {
    const segments: Record<string, AttackSegment> = {}
    for (const [id, segment] of Object.entries(attacks.segments)) {
        if (segment.chargeFullTime === undefined) {
            segments[id] = segment
            continue
        }
        segments[id] = {
            ...segment,
            chargeFullTime: effectiveChargeFullTime(segment, tuning.maxChargeTime),
            ...(segment.chargeDamageBonus !== undefined ? {chargeDamageBonus: chargeDamageBonusOf(tuning)} : {}),
        }
    }
    return {...attacks, segments}
}

/** 对攻击模组 map 的每个模组应用蓄力调参覆写（换模组不丢失；克隆段不改共享数据） */
export const withChargeTuningMap = (attacks: AttackModuleAttacks, tuning: ChargeTuning): AttackModuleAttacks => {
    const out: Partial<Record<AttackModuleId, WeaponAttacks>> = {}
    for (const mode of HOLD_MODES) {
        const set = attacks[mode]
        if (set !== undefined) out[mode] = withChargeTuning(set, tuning)
    }
    for (const [moduleId, set] of Object.entries(attacks)) {
        if (set === undefined || HOLD_MODES.some(mode => mode === moduleId)) continue
        out[moduleId] = withChargeTuning(set, tuning)
    }
    return out
}

/** 为未声明 `attackSlotKey` 的段补默认槽位（武器模型解析时调用；不改武器类共享数据） */
export const withAttackSlotKeyMap = (attacks: AttackModuleAttacks, slotKey: string): AttackModuleAttacks => {
    const out: Partial<Record<AttackModuleId, WeaponAttacks>> = {}
    for (const [moduleId, set] of Object.entries(attacks)) {
        if (set === undefined) continue
        const segments: Record<string, AttackSegment> = {}
        for (const [id, segment] of Object.entries(set.segments)) {
            segments[id] = segment.attackSlotKey === undefined ? {...segment, attackSlotKey: slotKey} : segment
        }
        out[moduleId] = {...set, segments}
    }
    return out
}

const evalGuard = (guard: AttackTransitionGuard | undefined, ctx: AttackTransitionContext): boolean =>
    guard === undefined || guard(ctx)

/**
 * 起手解析：该攻击键的起手候选按声明顺序取第一个**守卫通过且冷却完毕**的段。
 * 无候选 → undefined（idle/walking 的攻击转换 guard 与段末切链都用它判定）。
 */
export const resolveEntrySegment = (
    attacks: WeaponAttacks,
    key: AttackKey,
    ctx: AttackTransitionContext,
    currentSegmentId?: string,
): AttackSegment | undefined => {
    for (const entry of chainOf(attacks, key).entries) {
        const segment = findSegment(attacks, entry.segmentId)
        if (segment === undefined) continue
        /* 不切到自身（攻击中重复按同键不应重启本段） */
        if (currentSegmentId !== undefined && segment.id === currentSegmentId) continue
        if (ctx.cooldownRemaining(segment.id) > 0) continue
        if (!evalGuard(entry.guard, ctx)) continue
        return segment
    }
    return undefined
}

/** 段的下一个状态：本段声明的 next 候选按顺序取第一个守卫通过者；无 → undefined（链终止） */
export const resolveNextSegment = (
    attacks: WeaponAttacks,
    segment: AttackSegment,
    ctx: AttackTransitionContext,
): AttackSegment | undefined => {
    for (const transition of segment.next) {
        const next = findSegment(attacks, transition.to)
        if (next === undefined) continue
        if (!evalGuard(transition.guard, ctx)) continue
        return next
    }
    return undefined
}

/**
 * 按攻击键分组的有序段清单（HUD / 展示模式 / 骨骼动画内置动作库的统一枚举顺序）：
 * 每个攻击键先按 `steps` 主干顺序（同链 1、2… 段相邻），再补该键的其它段（条件起手变体，如蓄力段）。
 */
export const orderedSegments = (attacks: WeaponAttacks): readonly AttackSegment[] => {
    const out: AttackSegment[] = []
    const taken = new Set<string>()
    for (const key of ATTACK_KEYS) {
        const chain = chainOf(attacks, key)
        for (const segmentId of chain.steps) {
            const segment = findSegment(attacks, segmentId)
            if (segment === undefined || taken.has(segment.id)) continue
            taken.add(segment.id)
            out.push(segment)
        }
        for (const segment of Object.values(attacks.segments)) {
            if (segment.key !== key || taken.has(segment.id)) continue
            taken.add(segment.id)
            out.push(segment)
        }
    }
    return out
}

/** 段的展示名（缺省 轻击/重击 + 序号；条件变体段由武器模组给 label） */
export const segmentDisplayName = (segment: AttackSegment): string =>
    segment.label ?? translate({
        key: 'character.segment_name',
        args: [translate(ATTACK_KEY_LABELS[segment.key]), String(segment.step)],
    })

/** 段总时长（动作 + 恢复） */
export const segmentTotalDuration = (segment: AttackSegment): number =>
    segment.duration + segment.recovery
