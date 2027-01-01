import {movementDefaults} from '../../character/movement.ts'
import {groundStride, locomotionScale} from '../../entity/character/body_form/common/skeleton_animation/locomotion_progress.ts'
import {snapshotJoints} from '../../entity/character/appearance/joint_blend.ts'
import {PREVIEW_RUNG_SPACING} from '../../entity/character/appearance/constants.ts'
import {showcaseHorizontalSpeed, showcaseVerticalSpeed} from './root_posture.ts'
import {FIXED_TIME_STEP} from '../../physics/constants.ts'
import type {PoseSubject} from '../../entity/character/pose_processing/subject.ts'
import {createPoseProcessor} from '../../entity/character/pose_processing/system.ts'
import {createCharacterSupportState} from '../../character/state/support.ts'
import type {CharacterStateName} from '../../character/state_machine/types.ts'
import {createBreathVisual} from '../../entity/character/combat_vfx/breath.ts'
import {launchAnchor} from '../../entity/character/appearance/launch_anchor.ts'
import {launchPitch} from '../../entity/character/projectile/trajectory.ts'
import {Group, Vector3, Mesh, Sprite, Quaternion} from 'three'
import type {Material, Scene} from 'three'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import type {AnimationContext, CreatureModel} from '../../entity/character/appearance/types.ts'
import type {AppearanceSystem} from '../../entity/character/appearance/types.ts'
import {createActorDebug} from './actor_debug.ts'
import type {ShowcaseActorHandle} from './actor_handle.ts'
import type {WeaponTrail} from '../../entity/character/appearance/weapon_trail.ts'
import {createWeaponTrail} from '../../entity/character/appearance/weapon_trail.ts'
import {createAttackVfx, type AttackVfx} from '../../entity/character/appearance/attack_vfx.ts'
import {collectTrailSlots} from '../../entity/character/appearance/trail_slots.ts'
import {resolveAttackEffect} from '../../character/weapon/attack_effect.ts'
import type {NameLabel} from './label.ts'
import {resolvePhases, phaseDurationOf, isWindupStrike} from '../../character/combat/attack_phases.ts'
import type {AttackPhaseName} from '../../character/combat/attack_phases.ts'
import {attackModuleDefOf, defaultAttackModule, weaponAttacksOf} from '../../character/weapon/catalog.ts'
import {DEFAULT_HANDEDNESS} from '../../character/handedness.ts'
import {translate, type StringLocaleKey} from '../../i18n/index.ts'
import type {WeaponConfig} from '../../character/weapon/catalog.ts'
import type {EquipmentState} from '../../character/equipment/types.ts'
import type {SharedWorld} from '../../physics/world.ts'
import type {ShowcaseAction} from './actor_handle.ts'
import {createShowcaseProjectiles} from './projectile.ts'
import {
    orderedSegments,
    segmentDisplayName,
    segmentTotalDuration,
    type AttackSegment,
} from '../../character/weapon/attack_chain.ts'
import {
    ACTOR_JUMP_HEIGHT,
    SUSPENDED_HEIGHT,
    ACTOR_SCALE,
    ACTOR_SPEED,
    CHAIN_PAUSE_IDLE,
    CHARGE_HOLD_DURATION,
    DIMMED_OPACITY,
    IDLE_LEAD,
    IDLE_TRAIL,
} from './constants.ts'

/** 本击衔接方式（供人工审查连段推进路径）：值为文案键，展示时经 `translate` 解析 */
export const LINK_LABELS = [
    'showcase.link.first',
    'showcase.link.advance',
    'showcase.link.restart',
    'showcase.link.none',
] as const satisfies readonly StringLocaleKey[]
export type LinkLabel = typeof LINK_LABELS[number]

/** 具名衔接方式键（可读性优于下标） */
export const LINK_FIRST: LinkLabel = 'showcase.link.first'
export const LINK_ADVANCE: LinkLabel = 'showcase.link.advance'
export const LINK_RESTART: LinkLabel = 'showcase.link.restart'
export const LINK_NONE: LinkLabel = 'showcase.link.none'

/** 面板展示用的单个攻击段计时快照（与 play HUD 三计时器同语义） */
export interface SkillTimerStatus {
    /** 段显示名（`segmentDisplayName`：轻击一段 / 重击二段 / 变体段 label） */
    readonly label: string
    readonly duration: number
    readonly recovery: number
    readonly cooldown: number
    /** 动作已进行时间（秒）；-1 = 本段未在播动作段 */
    readonly actionElapsed: number
    /** 恢复已进行时间（秒）；-1 = 未进入恢复段 */
    readonly recoveryElapsed: number
    /** 冷却剩余时间（秒，触发时刻满值递减） */
    readonly cooldownRemaining: number
}

/** 面板展示用的角色运行状态快照 */
export interface ActorStatus {
    readonly swimming: boolean
    readonly id: number
    /** 当前段 id（= 动画键，武器内唯一；idle 时为下一段） */
    readonly skillId: string
    /**
     * 展示名（重构后无技能概念：与 weaponName 同为武器中文名，
     * 保留字段以兼容面板「名称 + 副名」两段式渲染）
     */
    readonly skillName: string
    readonly weaponName: string
    /** 当前攻击模组中文名 */
    readonly attackModuleLabel: string
    readonly isMelee: boolean
    /** 是否正在演示格挡姿态（盾牌待机时举盾） */
    readonly isBlocking: boolean
    /** 'charging' = 近战重击前的满蓄力前置表现（按蓄力进度缓慢完成抬手段） */
    readonly mode: 'idle' | 'charging' | 'attacking'
    /** 当前段（1 起，idle 时为下一段的段号） */
    readonly hitNumber: number
    readonly totalHits: number
    /** 当前阶段名（idle = 'idle'，全部阶段完成 = 'done'，蓄力前置 = 'charging'） */
    readonly phaseName: AttackPhaseName | 'idle' | 'done' | 'charging'
    /** 当前阶段进度 0-1 */
    readonly phaseProgress: number
    /** 当前段总进度 0-1 */
    readonly attackProgress: number
    readonly timeline?: {readonly time: number; readonly duration: number}
    /** 本段的衔接方式 */
    readonly link: LinkLabel
    /** 每段一行的三计时器快照（顺序 = 段展示顺序，与清单/播放顺序同源） */
    readonly slotTimers: readonly SkillTimerStatus[]
}

/** 武器攻击展示驱动器：在通用展示角色接口之上额外提供攻击状态快照 */
export interface ShowcaseActor extends ShowcaseActorHandle {
    setSwimming: (enabled: boolean) => void
    status: () => ActorStatus
    /** 展示弹丸在飞数量（测试 / 调试用） */
    projectileCount: () => number
}

export interface SegmentCharge {
    readonly percent: number
    readonly holdSeconds: number
}

export const canPreviewCharge = (segment: AttackSegment): boolean =>
    segment.chargeFullTime !== undefined && resolvePhases(segment.phases)[0]?.chargeable === true

export interface ShowcaseActorInit {
    readonly id: number
    readonly scene: Scene
    /** 展示武器模组：攻击链（段/时长/阶段/冷却/倾斜角）+ 模型一并取自它 */
    readonly weapon: WeaponConfig
    /** 展示的攻击模组 id（人形三持握 / 生物嘴爪吐息等） */
    readonly attackModule: string
    /** 可选：覆盖模组的攻击链（跨槽组合模组，如龙吐息） */
    readonly attacks?: import('../../character/weapon/attack_chain.ts').WeaponAttacks
    /** 可选：段 id → 实际开火武器（龙吐息等跨槽模组） */
    readonly attackWeapons?: ReadonlyMap<string, WeaponConfig>
    readonly faction: number
    readonly x: number
    readonly z: number
    readonly weaponName: string
    /** 体形 id（缺省 = 人形；龙 / 马 / 狼等展示其天然 / 允许武器攻击模组） */
    readonly bodyFormId?: string
    /** 初始装备（护甲 / 肢体；可选） */
    readonly equipment?: EquipmentState
}

/** 聚焦变暗前的材质状态快照（恢复时精确还原） */
interface MaterialSnapshot {
    readonly material: Material
    readonly opacity: number
    readonly transparent: boolean
}

/**
 * 展示角色驱动器。
 *
 * 数据流（与生产 physics/world.ts + state_machine/states/attacking/ 逐段对应）：
 * 1. 时间线调度镜像 attackingHandler.update：attackTimer/phaseTimer 递增 →
 *    阶段推进（phaseDurationOf：动作阶段按 ratio 分摊 duration，recovery 取段 recovery）→
 *    最终阶段完整播完时的段末推进（缓冲恒有值 → 重置计时切换下一段，不出 attacking 状态）→
 *    脚本播完或链间停顿 → idle。
 * 2. 数据源 = 武器模组拥有的攻击链（`WeaponAttacks`）：演示脚本即 `orderedSegments(weapon.attacks)`
 *    的段展示顺序（轻 1 → 轻 2 → 重 1 → 重 2，条件起手变体段接在所属键末尾），
 *    故播放顺序、面板计时行顺序与清单枚举顺序三者同源一致（不再需要槽位重排）。
 *    链间停顿位置由脚本内首个重段派生：停顿插在它之前（模拟松开攻击键），
 *    无重段（远程单段 / 单键武器）自然不停顿。
 * 3. 动画注入镜像 world.ts：AnimationContext 携带 attackSegment（段即动画键），
 *    段切换触发动画键变化走快照混合（修复旧版段切换单帧姿态跳变）。
 * 4. 刀光镜像 world.ts：strike/release/spin 阶段激活，采样 weaponTip。
 *
 * 展示场景省略的部分（与生产差异）：物理速度缩放（moveSpeedMultiplier）、
 * 命中执行器、hitstop、伤害 / 受击结算——攻击中角色静止站立；普通远程展示弹丸，吐息在释放期持续跟随龙口，
 * 但不产生伤害与受击。段冷却计时仅镜像展示（进入段即挂、逐帧递减），不阻断脚本推进。
 */
export const createShowcaseActor = (init: ShowcaseActorInit): ShowcaseActor => {
    const {id, scene, faction, x, z, weaponName, attackModule} = init
    const moduleDef = attackModuleDefOf(init.weapon, attackModule)
        ?? attackModuleDefOf(init.weapon, defaultAttackModule(init.weapon))
    const holdMode = moduleDef?.holdMode
    const isMelee = init.weapon.type === 'melee'
    /** 盾牌（声明 block）：攻击模组之外，待机时改为演示**格挡姿态** */
    const isShield = isMelee && init.weapon.block !== undefined
    /*
     * 演示脚本 = 段展示顺序本身（下标 0..n-1 即播放顺序）：
     * 播放顺序、面板计时行顺序与清单顺序三者一致（统一枚举源，无需重排映射）。
     */
    const regularSegments: readonly AttackSegment[] = orderedSegments(init.attacks ?? weaponAttacksOf(init.weapon, attackModule))
    if (regularSegments.length === 0) {
        throw new Error(`[showcase] actor ${id} 武器 ${init.weapon.id} 没有可展示的攻击段`)
    }

    const waterSegments = regularSegments.filter(segment => segment.key !== 'air')
    let swimming = false
    let showEffects = true
    let overrideAction: ShowcaseAction | undefined
    let currentEquipment: EquipmentState = init.equipment ?? {weapon: {}, armor: {}, limb: {}}
    const segments = (): readonly AttackSegment[] => swimming ? waterSegments : regularSegments
    const form = bodyFormOf(init.bodyFormId)
    const model: CreatureModel = form.createModel(
        {speed: ACTOR_SPEED, jumpHeight: ACTOR_JUMP_HEIGHT, scale: ACTOR_SCALE},
        faction,
    )
    const hurtProfile = form.skeleton.hurtProfile
    let groundingWorld: SharedWorld | undefined
    let pose: ReturnType<typeof createPoseProcessor> | undefined
    const pace = movementDefaults(form.id)
    const previewVelocity = new Vector3()
    const playbackState: {currentState: CharacterStateName} = {currentState: 'idle'}
    const poseInput: PoseSubject = {
        mesh: model.group,
        previewVelocity,
        stateMachine: playbackState,
        state: {
            identity: {id},
            config: {bodyFormId: form.id, scale: ACTOR_SCALE, speed: ACTOR_SPEED},
            physics: {isOnGround: true},
            combat: {activeSegment: undefined},
            animation: {params: {horizontalSpeed: 0, verticalSpeed: 0, attackTotalProgress: 0, handedness: DEFAULT_HANDEDNESS}},
            support: createCharacterSupportState(0),
        },
    }
    const resetPose = (rewinding = false): void => {
        pose?.restore()
        // 新动画桥从当前关节建立初始变换，不能把回退前的姿态当作静止骨架。
        if (rewinding) {
            for (const {joint, rotation, px, py, pz} of initialJoints) {
                joint.position.set(px, py, pz)
                joint.quaternion.copy(rotation)
            }
        }
        pose = groundingWorld && createPoseProcessor(poseInput, model, groundingWorld)
    }
    const noContacts = [] as const
    const samplePose = (dt: number, state: CharacterStateName, ctx: AnimationContext): void => {
        pose?.restore()
        system.update(dt, model, state, ctx)
        if (!pose) return
        playbackState.currentState = state
        poseInput.state.physics.isOnGround = !swimming && state !== 'air_attacking'
        poseInput.state.combat.activeSegment = ctx.attackSegment
        previewVelocity.set(0, ctx.verticalSpeed ?? 0, ctx.horizontalSpeed).applyQuaternion(model.group.quaternion)
        poseInput.state.animation.params.horizontalSpeed = ctx.horizontalSpeed
        poseInput.state.animation.params.verticalSpeed = ctx.verticalSpeed ?? 0
        poseInput.state.animation.params.attackTotalProgress = ctx.attackTotalProgress ?? 0
        model.group.updateWorldMatrix(true, true)
        // 重建处理器时以零耗时初始化接触，播放和跳转均逐固定步推进。
        pose.updateBody(dt, system.supportProgress)
        pose.finish(0, true)
        pose.render(1)
    }
    if (init.equipment !== undefined) model.equipEquipmentState?.(init.equipment)
    /* 近战三模式分开展示副手：
     * - 单持：不装备副手武器（单持模组本身即主手单手使用）；
     * - 双持：同类武器握在左手；
     * - 双手共持：副手挂背（展示挂背逻辑），双手 IK 仍贴合主手武器。
     * 远程无副手。 */
    /* 天然武器可指定专属挂点（如马踢击挂前蹄 / 飞龙爪击挂翼爪） */
    const mainMount = init.weapon.mountJointId !== undefined ? {mainMountJointId: init.weapon.mountJointId} : {}
    if (isMelee && holdMode !== undefined && holdMode !== 'one_handed') {
        /* 双持：副手握同类武器；双手共持：副手武器挂背（保留实际装备与外观，支撑手仍握主武器） */
        model.equipWeapon({
            main: init.weapon.mesh,
            mainMounts: init.weapon.mounts,
            mainAttackBoxes: init.weapon.attackBoxes,
            offhand: init.weapon.mesh,
            offhandAttackBoxes: init.weapon.attackBoxes,
            offhandStowed: holdMode === 'two_handed',
            ...mainMount,
        })
    } else {
        model.equipWeapon({
            main: init.weapon.mesh,
            mainMounts: init.weapon.mounts,
            mainAttackBoxes: init.weapon.attackBoxes,
            ...mainMount,
        })
    }

    const initialJoints = snapshotJoints(model)
    const anchor = new Group()
    anchor.position.set(x, 0, z)
    anchor.add(model.group)
    scene.add(anchor)

    /* 调试箱（物理碰撞箱 / 受击箱 / 攻击箱）：默认全隐 */
    const debug = createActorDebug(scene, model, hurtProfile, form.skeleton.support?.length)
    debug.setOffhandAttackEnabled(holdMode !== 'two_handed')
    /** 展示弹丸：只做视觉与弹道，不结算伤害 / 受击 */
    const projectiles = createShowcaseProjectiles(scene)
    let breath: ReturnType<typeof createBreathVisual> | undefined
    const mouth = new Vector3(), beamDirection = new Vector3()

    /** 当前生效的攻击箱槽位（hitbox_on/off 事件驱动）；非空 = 攻击箱 100%，空 = 30% */
    const activeAttackSlots = new Set<string>()
    const syncAttackWindow = (): void => debug.setAttackActive(activeAttackSlots.size > 0)
    const newSystem = (): AppearanceSystem => form.animation.createSystem({
        onAttackEvent: (record) => {
            if (record.eventName === 'hitbox_on') {
                const slot = typeof record.params?.slotKey === 'string' ? record.params.slotKey : 'default'
                activeAttackSlots.add(slot)
            } else if (record.eventName === 'hitbox_off') {
                const slot = record.params?.slotKey
                if (typeof slot === 'string') activeAttackSlots.delete(slot)
                else activeAttackSlots.clear()
            } else {
                return
            }
            syncAttackWindow()
        },
    })
    /* 远程角色同样创建刀光 —— 对齐生产 world.ts：远程 release 阶段的拖尾同样存在，
     * 激活门控已在 applyAnimation 中按 strike/release/spin 阶段判断 */
    let system = newSystem()
    const trail: WeaponTrail = createWeaponTrail(scene)
    const vfx: AttackVfx = createAttackVfx(scene)
    const burstPos = new Vector3()
    const burstQuat = new Quaternion()
    let lastBurstKey = ''
    let prevMainWin = false
    let prevOffWin = false

    /* —— 驱动状态（字段语义与生产 CombatComponent 同名一一对应） —— */
    let mode: 'idle' | 'charging' | 'attacking' = 'idle'
    let stateTime = 0
    let idleDuration = IDLE_LEAD
    let attackTimer = 0
    let phaseTimer = 0
    let phaseIndex = 0
    /** 当前段是否已发射过（避免 release 阶段逐帧重复开火） */
    let firedSegmentId: string | undefined
    /** 满蓄力前置保持计时（charging 模式用） */
    let chargeHoldTimer = 0
    /** 当前脚本位置（0 起；段末推进/重新起链时移动） */
    let scriptPos = 0
    /** 本段衔接方式（进入攻击时取 pendingLink，段末推进直接覆盖） */
    let link: LinkLabel = LINK_NONE
    let pendingLink: LinkLabel = isMelee ? LINK_FIRST : LINK_NONE
    /** 全链播完，收尾待机结束后重置循环（scriptPos 归零重新起手） */
    let resetPending = false
    /** 每段冷却剩余时间（镜像生产：段触发即挂自身冷却，逐帧递减；仅展示不挡推进） */
    const cooldownTimers = new Map<string, number>()

    /** 切换脚本时同步复位游标。 */
    const currentSegment = (): AttackSegment => segments()[scriptPos]
    const nextInChain = () => {
        const next = segments()[scriptPos + 1]
        return next?.key === currentSegment().key ? next : undefined
    }

    /** 是否为「蓄力重击段」（近战：满蓄力时长 + 抬手→挥斩）→ 展示时先播缓慢蓄力前置 */
    const chargeRatio = (segment: AttackSegment): number =>
        segment.chargeFullTime !== undefined && isWindupStrike(resolvePhases(segment.phases)) ? 1 : 0

    /** 蓄力重击段的**有效蓄力时长**（= 段声明的 `chargeFullTime`；缺省回退 `CHARGE_HOLD_DURATION`） */
    const chargeTimeOf = (segment: AttackSegment): number => segment.chargeFullTime ?? CHARGE_HOLD_DURATION

    /** 蓄力前置进度 0→1（0 = 持械戒备起始帧，1 = 满蓄力位）：按有效蓄力时长线性推进，镜像生产蓄力过程 */
    const chargeProgress = (): number => {
        const hold = chargeTimeOf(currentSegment())
        return hold > 0 ? Math.min(Math.max(chargeHoldTimer / hold, 0), chargeRatio(currentSegment())) : 1
    }

    /**
     * 正式进入 attacking（挂段冷却；stateTime 由调用方决定是否保留）。
     * `startTimer` = 从段内该时刻开始播（满蓄力前置结束后从抬手段末继续，不重播抬手）。
     */
    const enterAttacking = (pos: number, nextLink: LinkLabel, startTimer = 0, skipWindup = false): void => {
        scriptPos = pos
        mode = 'attacking'
        activeAttackSlots.clear()
        syncAttackWindow()
        attackTimer = startTimer
        phaseTimer = skipWindup ? 0 : startTimer
        phaseIndex = skipWindup ? 1 : 0
        firedSegmentId = undefined
        link = nextLink
        /* 触发即挂自身冷却（镜像生产起手 enter） */
        cooldownTimers.set(currentSegment().id, currentSegment().cooldown)
    }

    /** 进入指定脚本位置的段：蓄力重击先播满蓄力前置（charging），其余直接出招 */
    const beginSegment = (pos: number, nextLink: LinkLabel, preserveStateTime: boolean): void => {
        activeAttackSlots.clear()
        syncAttackWindow()
        if (!preserveStateTime) stateTime = 0
        const segment = segments()[pos]
        if (chargeRatio(segment) > 0) {
            scriptPos = pos
            mode = 'charging'
            chargeHoldTimer = 0
            link = nextLink
            return
        }
        enterAttacking(pos, nextLink)
    }

    /** 展台满蓄后从挥击开始，跳过已播过的抬手。 */
    const advanceCharging = (dt: number): void => {
        stateTime += dt
        chargeHoldTimer += dt
        const segment = currentSegment()
        if (chargeHoldTimer + 1e-9 >= chargeTimeOf(segment)) {
            const phases = resolvePhases(segment.phases)
            const windupDuration = phases.length > 0
                ? phaseDurationOf(phases[0], segment.duration, segment.recovery)
                : 0
            enterAttacking(scriptPos, link, windupDuration, true)
        }
    }

    /** 攻击时间线 —— 镜像 attackingHandler.update 的调度部分（省略物理/位移缩放） */
    const advanceAttack = (dt: number): void => {
        /* 状态时长累加 —— 镜像生产 world.ts 传入 entity.stateMachine.stateTime 的累加语义：
         * enterSegment（状态切换）置 0、段末推进不重置；aim/spin 微颤与头部摆动依赖它 */
        stateTime += dt
        attackTimer += dt
        phaseTimer += dt

        const segment = currentSegment()
        const phases = resolvePhases(segment.phases)

        /* 阶段推进（镜像 attacking.update 阶段调度） */
        if (phaseIndex < phases.length) {
            const phaseDuration = phaseDurationOf(phases[phaseIndex], segment.duration, segment.recovery)
            if (phaseTimer >= phaseDuration) {
                if (phaseIndex < phases.length - 1) {
                    phaseIndex++
                    phaseTimer = 0
                } else {
                    /* 最终阶段完整播完 */
                    phaseIndex = phases.length
                }
            }
        }

        /* 段末推进（镜像 attacking.update 的缓冲消费分支）：
         * 演示中缓冲恒有值（模拟玩家持续按键）→ 切换下一段、重置计时、取新段 tilt，不出 attacking 状态 */
        if (phaseIndex >= phases.length && scriptPos < segments().length - 1) {
            if (!nextInChain()) {
                /* 不同攻击键之间停顿，下一链重新起手 */
                mode = 'idle'
                stateTime = 0
                idleDuration = CHAIN_PAUSE_IDLE
                pendingLink = LINK_RESTART
                scriptPos++
                return
            }
            /* 同链段末推进：下一段若为重击蓄力段则先播满蓄力前置（stateTime 保留） */
            beginSegment(scriptPos + 1, LINK_ADVANCE, true)
            return
        }

        /* 收尾判定：脚本最后一段播完 → 进收尾待机，循环重置 */
        if (phaseIndex >= phases.length) {
            mode = 'idle'
            stateTime = 0
            idleDuration = IDLE_TRAIL
            resetPending = true
        }
    }

    /** 待机时间线：计时结束进入下一段（循环重置后重新起手） */
    const advanceIdle = (dt: number): void => {
        stateTime += dt
        if (stateTime >= idleDuration) {
            if (resetPending) {
                scriptPos = 0
                resetPending = false
                pendingLink = isMelee ? LINK_FIRST : LINK_NONE
            }
            beginSegment(scriptPos, pendingLink, false)
        }
    }

    /** 展示开火：仅在 release 阶段生成一次真实弹丸视觉（无伤害 / 受击） */
    const fireIfNeeded = (segment: AttackSegment, fireWeapon: WeaponConfig): void => {
        if (firedSegmentId === segment.id || fireWeapon.type !== 'ranged') return
        firedSegmentId = segment.id
        const originSource = launchAnchor(model, fireWeapon) ?? model.group
        originSource.updateWorldMatrix(true, false)
        const origin = originSource.getWorldPosition(new Vector3())
        const forward = new Vector3(0, 0, 1).applyQuaternion(model.group.getWorldQuaternion(new Quaternion()))
        forward.y = 0
        if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1)
        forward.normalize()
        const charge = fireWeapon.projectile.kind === 'thrown_weapon' ? chargeRatio(segment) : undefined
        const pitch = fireWeapon.projectile.kind === 'thrown_weapon'
            ? launchPitch(fireWeapon, fireWeapon.idealRange, model.group.position.y - origin.y, charge)
            : fireWeapon.throwAngle ?? 0
        projectiles.spawn(fireWeapon, origin, forward, pitch, charge)
    }

    /**
     * 动画注入 —— 镜像 world.ts 动画上下文装配：
     * 构造 AnimationContext（同名同语义，含 attackSegment）→ system.update（动画键 = state:segmentId，
     * 段切换触发快照混合）→ 刀光采样。
     */
    const applyAnimation = (dt: number): void => {
        if (overrideAction !== undefined) {
            breath?.hide()
            trail.clear()
            const ctx: AnimationContext = {
                stateTime,
                horizontalSpeed: showcaseHorizontalSpeed(overrideAction, pace),
                verticalSpeed: showcaseVerticalSpeed(overrideAction, pace),
                humanoid: {
                    holdMode: holdMode ?? 'one_handed',
                    handedness: DEFAULT_HANDEDNESS,
                    weaponClassId: init.weapon.classId,
                    shieldHands: {main: isShield, off: false},
                },
                attackSegment: undefined,
                attackPhase: undefined,
                attackPhaseProgress: 0,
                attackTotalProgress: 0,
                attackPhaseIndex: 0,
                attackCharge: 0,
                attackHolding: false,
                weaponHeld: model.weaponMesh !== null,
            }
            samplePose(dt, overrideAction, ctx)
            return
        }
        const inAttacking = mode === 'attacking'
        const upcoming = inAttacking ? nextInChain() : undefined
        const inCharging = mode === 'charging'
        const segment = currentSegment()
        const phases = resolvePhases(segment.phases)
        const phaseDuration = phaseIndex < phases.length
            ? phaseDurationOf(phases[phaseIndex], segment.duration, segment.recovery)
            : 1
        const ctxPhaseName: AttackPhaseName | undefined = inAttacking && phaseIndex < phases.length
            ? phases[phaseIndex].name
            : undefined
        if (!inAttacking && activeAttackSlots.size > 0) {
            activeAttackSlots.clear()
            syncAttackWindow()
        }
        const weapon = init.attackWeapons?.get(segment.id) ?? init.weapon
        model.syncThrownWeapon?.(weapon, ctxPhaseName)

        const ctx: AnimationContext = {
            stateTime,
            /* 展示场景站立攻击：速度恒 0（生产为物理体实时速度） */
            horizontalSpeed: 0,
            humanoid: {
                holdMode: holdMode ?? 'one_handed',
                handedness: DEFAULT_HANDEDNESS,
                weaponClassId: init.weapon.classId,
                shieldHands: {main: isShield && mode === 'idle', off: false},
            },
            /* 蓄力前置同样携带 attackSegment（外观据此取该段攻击 clip 的抬手段） */
            attackSegment: (inAttacking || inCharging) ? segment : undefined,
            // 蓄力从戒备姿态开始，提前混入下一段抬手会在切段时折返。
            queuedAttack: upcoming && chargeRatio(upcoming) === 0 ? upcoming : undefined,
            attackPhase: ctxPhaseName,
            attackPhaseProgress: inAttacking && phaseDuration > 0 ? phaseTimer / phaseDuration : 0,
            /* 总进度分母 = 动作时间 + 恢复时间（镜像 world.ts totalDuration） */
            attackTotalProgress: inAttacking && segmentTotalDuration(segment) > 0
                ? attackTimer / segmentTotalDuration(segment)
                : 0,
            attackPhaseIndex: inAttacking ? phaseIndex : 0,
            /* 满蓄力前置：按蓄力进度缓慢完成抬手段（0 = 持械戒备 → 1 = 满蓄力位，镜像生产蓄力） */
            attackCharge: inCharging ? chargeProgress() : 0,
            attackHolding: inCharging,
            weaponHeld: model.weaponMesh !== null,
        }
        const state = swimming
            ? mode === 'idle' ? 'floating' : 'swim_attacking'
            : mode === 'idle' ? 'idle' : segment.key === 'air' ? 'air_attacking' : 'attacking'
        samplePose(dt, state, ctx)
        if (dt === 0) return
        if (showEffects && !dimmed && ctxPhaseName === 'release' && weapon.type === 'ranged' && weapon.breathKind) {
            breath ??= createBreathVisual(scene)
            const anchor = launchAnchor(model, weapon) ?? model.group
            anchor.getWorldPosition(mouth)
            model.group.getWorldDirection(beamDirection)
            breath.show(weapon.breathKind, mouth, beamDirection, weapon.range, phaseTimer / phaseDuration)
        } else {
            breath?.hide()
            if (showEffects && ctxPhaseName === 'release') fireIfNeeded(segment, weapon)
        }

        const effect = resolveAttackEffect(weapon, segment.attackEffect)
        const trailActive = showEffects && inAttacking
            && (ctxPhaseName === 'strike' || ctxPhaseName === 'release' || ctxPhaseName === 'spin')
        const dualWield = inAttacking && holdMode === 'dual_wield' && init.weapon.type === 'melee'
        if (!showEffects) {
            trail.clear()
            vfx.clear()
        } else if (dualWield) {
            const mainWin = activeAttackSlots.has('weapon:main_hand') || activeAttackSlots.has('main_hand')
            const offWin = activeAttackSlots.has('weapon:off_hand') || activeAttackSlots.has('off_hand')
            trail.updateSlots(dt, collectTrailSlots(model, segment, mainWin || offWin, offWin, effect, mainWin))
        } else {
            const off = inAttacking && (activeAttackSlots.has('weapon:off_hand') || activeAttackSlots.has('off_hand'))
            trail.updateSlots(dt, collectTrailSlots(model, segment, trailActive, off, effect))
        }

        if (!showEffects) {
            prevMainWin = false
            prevOffWin = false
            lastBurstKey = ''
            vfx.clear()
            return
        }

        const charging = inCharging || (inAttacking && (
            (effect.kind === 'cast' || effect.kind === 'breath')
            && (ctxPhaseName === 'draw' || ctxPhaseName === 'aim' || ctxPhaseName === 'windup')
        ))
        const bodyAnchor = model.jointGroups.get('spine') ?? model.jointGroups.get('body') ?? model.group
        const castAnchor = (effect.kind === 'breath' || effect.kind === 'cast') && weapon.type === 'ranged'
            ? launchAnchor(model, weapon) ?? bodyAnchor
            : bodyAnchor
        const chargePct = inCharging ? chargeProgress() : (phaseDuration > 0 ? phaseTimer / phaseDuration : 0)
        vfx.updateCharge(dt, castAnchor, charging, chargePct, effect)

        // 钝器/气浪在打击末尾爆发；双持按主/副手各自的 hitbox_off 边沿分别触发，确保副手也有冲击波。
        if (dualWield && (effect.kind === 'blunt' || effect.kind === 'shock')) {
            const mainWin = activeAttackSlots.has('weapon:main_hand') || activeAttackSlots.has('main_hand')
            const offWin = activeAttackSlots.has('weapon:off_hand') || activeAttackSlots.has('off_hand')
            if (prevMainWin && !mainWin) {
                const anchorObj = model.weaponTip ?? model.jointGroups.get('rightHandPivot') ?? model.group
                anchorObj.getWorldPosition(burstPos)
                vfx.emitBurst(burstPos, effect, effect.kind === 'blunt')
            }
            if (prevOffWin && !offWin) {
                const anchorObj = model.offhandWeaponTip ?? model.jointGroups.get('leftHandPivot') ?? model.group
                anchorObj.getWorldPosition(burstPos)
                vfx.emitBurst(burstPos, effect, effect.kind === 'blunt')
            }
            prevMainWin = mainWin
            prevOffWin = offWin
            lastBurstKey = ''
        } else {
            prevMainWin = false
            prevOffWin = false
            const triggerKey = inAttacking && effect.kind !== 'breath' && (
                ctxPhaseName === 'release'
                || ((effect.kind === 'blunt' || effect.kind === 'shock') && ctxPhaseName === 'recovery')
            ) ? `${segment.id}:${ctxPhaseName}:${phaseIndex}` : ''
            if (triggerKey && lastBurstKey !== triggerKey) {
                lastBurstKey = triggerKey
                const anchorObj = (effect.kind === 'cast' || effect.kind === 'breath')
                    ? castAnchor
                    : (model.weaponTip ?? model.jointGroups.get('rightHandPivot') ?? model.group)
                if (anchorObj) {
                    anchorObj.getWorldPosition(burstPos)
                    if (isShield && model.weaponGroup) {
                        model.weaponGroup.getWorldQuaternion(burstQuat)
                        vfx.emitBurst(burstPos, effect, false, 1, burstQuat)
                    } else {
                        vfx.emitBurst(burstPos, effect, effect.kind === 'blunt')
                    }
                }
            } else if (!inAttacking) {
                lastBurstKey = ''
            }
        }
        vfx.updateBursts(dt)

    }

    const advanceClock = (dt: number): void => {
        if (overrideAction !== undefined) {
            stateTime += dt
            return
        }
        /* 冷却递减（镜像 world.ts 段冷却循环） */
        for (const [segmentId, remaining] of cooldownTimers) {
            cooldownTimers.set(segmentId, Math.max(0, remaining - dt))
        }
        if (mode === 'attacking') {
            advanceAttack(dt)
        } else if (mode === 'charging') {
            advanceCharging(dt)
        } else {
            advanceIdle(dt)
        }
    }

    let tick = 0
    let actionStart = 0
    let initialAttackTime = 0
    let firstAttackTick = 0
    const update = (dt: number): void => {
        if (dt <= 0) return
        const previousMode = mode
        const previousPos = scriptPos
        advanceClock(dt)
        tick++
        if (mode !== previousMode || scriptPos !== previousPos) {
            // 每轮演示从同一段起手。回退最多重演一轮，保留段间混合、蓄力和事件。
            if (previousMode === 'idle' && scriptPos === 0) {
                if (!firstAttackTick) firstAttackTick = tick
                tick = firstAttackTick
            }
            actionStart = tick
            initialAttackTime = mode === 'attacking' ? attackTimer : 0
        }
        applyAnimation(dt)
        projectiles.update(dt)
    }

    const actionTime = () => {
        if (overrideAction !== undefined) {
            const clip = form.base.animation[overrideAction]
            const {loop} = clip
            const speed = showcaseHorizontalSpeed(overrideAction, pace)
            const gait = form.skeleton.gait
            let duration = clip.duration
            if (gait && (overrideAction === 'walking' || overrideAction === 'sprinting')) {
                duration = groundStride(gait, overrideAction === 'sprinting', speed, ACTOR_SCALE) / speed
            } else if (overrideAction === 'ladder_climb') {
                duration = 2 * PREVIEW_RUNG_SPACING / showcaseVerticalSpeed(overrideAction, pace)
            } else if (speed > 0) {
                duration /= locomotionScale(overrideAction, speed, gait)
            }
            return {duration, time: loop && stateTime > duration ? stateTime % duration : Math.min(stateTime, duration)}
        }
        if (mode === 'charging') return {duration: chargeTimeOf(currentSegment()), time: chargeHoldTimer}
        if (mode === 'idle') return {duration: idleDuration, time: stateTime}
        const duration = segmentTotalDuration(currentSegment())
        return {duration, time: Math.min(attackTimer, duration)}
    }
    const status = (): ActorStatus => {
        const segment = currentSegment()
        const phases = resolvePhases(segment.phases)
        return {
            id,
            swimming,
            timeline: groundingWorld ? actionTime() : undefined,
            skillId: segment.id,
            skillName: weaponName,
            weaponName,
            attackModuleLabel: translate(moduleDef?.nameKey ?? 'character.idle'),
            isMelee,
            isBlocking: false,
            mode,
            hitNumber: scriptPos + 1,
            totalHits: segments().length,
            phaseName: mode === 'idle'
                ? 'idle'
                : mode === 'charging'
                    ? 'charging'
                    : phaseIndex < phases.length ? phases[phaseIndex].name : 'done',
            phaseProgress: mode === 'idle'
                ? 0
                : mode === 'charging'
                    ? chargeProgress()
                    : Math.min(Math.max(phaseIndex < phases.length ? phaseTimer / phaseDurationOf(phases[phaseIndex], segment.duration, segment.recovery) : 1, 0), 1),
            attackProgress: mode === 'attacking' ? Math.min(Math.max(attackTimer / segmentTotalDuration(segment), 0), 1) : 0,
            link: mode === 'attacking' ? link : LINK_NONE,
            /* 每段三计时器快照：当前段按 attackTimer 切分动作/恢复两格，冷却取递减值 */
            slotTimers: segments().map(seg => {
                const active = mode === 'attacking' && seg.id === segment.id
                const t = attackTimer
                return {
                    label: segmentDisplayName(seg),
                    duration: seg.duration,
                    recovery: seg.recovery,
                    cooldown: seg.cooldown,
                    actionElapsed: active && t <= seg.duration ? t : -1,
                    recoveryElapsed: active && seg.recovery > 0 && t > seg.duration ? t - seg.duration : -1,
                    cooldownRemaining: cooldownTimers.get(seg.id) ?? 0,
                }
            }),
        }
    }

    /* —— 头顶名称标签：sprite 挂锚点、dispose 句柄留存，随 dispose 统一回收 —— */
    let labelDispose: (() => void) | null = null
    let labelSprite: Sprite | null = null
    const attachLabel = (label: NameLabel): void => {
        anchor.add(label.sprite)
        labelSprite = label.sprite
        labelDispose = label.dispose
    }
    const setLabelVisible = (visible: boolean): void => {
        if (labelSprite !== null) labelSprite.visible = visible
    }

    /* —— 聚焦变暗：遍历锚点下全部 Mesh/Sprite 材质改透明度，恢复时按快照还原 —— */
    let dimmed = false
    const saved: MaterialSnapshot[] = []
    const setDimmed = (on: boolean): void => {
        if (on === dimmed) return
        dimmed = on
        if (on) breath?.hide()
        /* 刀光 Mesh 挂在 scene 根（不在 anchor 子树内），单独下发压暗系数；
         * 其材质 opacity 每帧由 update 覆写，须用缩放系数而非直接改材质 */
        trail.setOpacityScale(on ? DIMMED_OPACITY : 1)
        vfx.setOpacityScale(on ? DIMMED_OPACITY : 1)
        if (on) {
            anchor.traverse(obj => {
                if (!(obj instanceof Mesh || obj instanceof Sprite)) return
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
                for (const m of mats) {
                    saved.push({material: m, opacity: m.opacity, transparent: m.transparent})
                    m.transparent = true
                    m.opacity = DIMMED_OPACITY
                }
            })
        } else {
            for (const snap of saved) {
                snap.material.opacity = snap.opacity
                snap.material.transparent = snap.transparent
            }
            saved.length = 0
        }
    }

    const dispose = (): void => {
        setDimmed(false)
        debug.dispose()
        breath?.dispose()
        projectiles.dispose()
        trail.clear()
        trail.dispose()
        vfx.clear()
        vfx.dispose()
        labelDispose?.()
        model.dispose()
        scene.remove(anchor)
    }

    // 从同一待机姿态重新推进，复用网格和材质，清除上一轮事件与骨骼混合历史。
    const rewind = (): void => {
        tick = actionStart = initialAttackTime = firstAttackTick = 0
        resetPose(true)
        model.syncThrownWeapon?.(init.weapon, undefined)
        system = newSystem()
        mode = 'idle'
        idleDuration = IDLE_LEAD
        stateTime = attackTimer = phaseTimer = phaseIndex = chargeHoldTimer = scriptPos = 0
        link = LINK_NONE
        pendingLink = isMelee ? LINK_FIRST : LINK_NONE
        resetPending = prevMainWin = prevOffWin = false
        firedSegmentId = undefined
        lastBurstKey = ''
        activeAttackSlots.clear()
        syncAttackWindow()
        cooldownTimers.clear()
        breath?.hide()
        projectiles.clear()
        trail.clear()
        vfx.clear()
        applyAnimation(0)
    }

    const debugTick = (): void => {
        debug.syncGroundNormals(pose?.contacts() ?? noContacts)
        debug.tick()
    }

    const setSwimming = (enabled: boolean) => {
        if (enabled === swimming || (enabled && waterSegments.length === 0)) return
        swimming = enabled
        anchor.position.y = enabled ? SUSPENDED_HEIGHT : 0
        rewind()
        debugTick()
    }

    const setAction = (action: ShowcaseAction | undefined): void => {
        if (overrideAction === action) return
        overrideAction = action
        rewind()
        debugTick()
    }

    // 与展台播放共用固定步采样；回退时重建动画、支撑、事件、冷却与弹丸历史。
    const replayTo = (target: number, stayInAction = false): void => {
        if (!Number.isSafeInteger(target) || target < 0) return
        // 回退时需穿过前面的动作，只有从当前帧向前拖动才可能越过本段末端。
        const stopAtBoundary = stayInAction && target > tick
        const start = actionStart
        if (target < tick) rewind()
        for (let remaining = target - tick; remaining > 0; remaining--) {
            const previous = tick
            update(FIXED_TIME_STEP)
            if (stopAtBoundary && actionStart !== start) {
                // 末端按真实切段事件截断，保留切段前最后一帧。
                rewind()
                replayTo(previous)
                return
            }
        }
    }

    const seekAction = (time: number): void => {
        if (!Number.isFinite(time)) return
        const duration = actionTime().duration
        const target = Math.max(0, Math.min(duration, time))
        // 满蓄释放跳过抬手，首个可采样时刻以实际进入该段的时钟为准。
        const offset = Math.max(0, target - initialAttackTime)
        const steps = Math.min(Math.round(offset / FIXED_TIME_STEP), Math.floor(duration / FIXED_TIME_STEP))
        replayTo(actionStart + steps, true)
        debugTick()
    }

    return {id, anchor, setSwimming, seekAction,
        setAction,
        getAction: () => overrideAction,
        setEquipment: eq => {
            currentEquipment = eq
            model.equipEquipmentState?.(eq)
            debug.refreshModelVisibility()
        },
        getEquipment: () => currentEquipment,
        setGroundingWorld: (world) => {
            groundingWorld = world
            resetPose()
            applyAnimation(0)
            debugTick()
        },
        update, status, projectileCount: () => projectiles.count(),
        attachLabel, setLabelVisible, setDimmed, dispose,
        clearProjectiles: () => { breath?.hide(); projectiles.clear() },
        clearEffects: () => {
            prevMainWin = false
            prevOffWin = false
            lastBurstKey = ''
            trail.clear()
            vfx.clear()
        },
        setDebugVisible: (kind, on) => {
            if (kind === 'vfx') {
                showEffects = on
                if (!on) {
                    breath?.hide()
                    projectiles.clear()
                    trail.clear()
                    vfx.clear()
                }
                return
            }
            debug.setVisible(kind, on)
            if (kind === 'attack') projectiles.setAttackDebugVisible(on)
        },
        debugTick,
    }
}
