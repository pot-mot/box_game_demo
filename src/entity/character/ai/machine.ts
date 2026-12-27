import {inRecoveryWindow} from '../../../character/combat/attack_runtime.ts'
import {canAffordStaminaEntry} from '../../../character/stamina/runtime.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {CombatSubStrategy} from '../../../character/ai_strategy/combat.ts'
import {DEFAULT_COMBAT_CONFIGS} from '../../../character/ai_strategy/combat.ts'
import type {PeaceConfig} from '../../../character/ai_strategy/peace.ts'
import {DEFAULT_PEACE_CONFIGS} from '../../../character/ai_strategy/peace.ts'
import type {OriginSubStrategy} from '../../../character/ai_strategy/origin.ts'
import {DEFAULT_ORIGIN_CONFIGS} from '../../../character/ai_strategy/origin.ts'
import type {AIContext, AISetInput, AttackDetectChecker} from './types.ts'
import type {LineOfSightChecker} from './line_of_sight.ts'
import {AI_PERCEPTION_INTERVAL, AI_PERCEPTION_EPSILON, AI_LOST_SIGHT_MEMORY, AI_TARGET_RELEASE_RANGE_FACTOR, AI_VISION_HALF_ANGLE_COS, STALL_INPUT_EPS, STALL_CHECK_TRAVEL, STALL_TIMEOUT, COMBAT_REENTRY_COOLDOWN, COMBAT_STALL_MAX_RETRIES, COMBAT_STALL_DETOUR_DURATION, COMBAT_RETARGET_INTERVAL} from './constants.ts'
import {formEyeHeight} from '../body_form/common/geometry.ts'
import {initCombatContext, updateCombatFSM} from './combat/machine.ts'
import {initPeaceContext, updatePeaceFSM} from './peace/machine.ts'
import {updateOrigin} from './origin.ts'
import {fleeHandler} from './combat/states/flee.ts'
import {shouldReactiveBlock} from './combat/shield_block.ts'
import {rerollWaypoint} from './peace/states/patrol.ts'
import {createNavRunContext} from './nav/machine.ts'

/** 发现目标时检查后方盲区，保持和全向重选仍检查空间距离和遮挡。 */
const canSeeEnemy = (ctx: AIContext, character: CharacterEntity, other: CharacterEntity, requireFacing: boolean, allowBeyondDetection = false): boolean => {
    const pos = character.body.translation()
    const op = other.body.translation()
    const dx = op.x - pos.x
    const dz = op.z - pos.z
    const dy = op.y - pos.y
    const distSq = dx * dx + dy * dy + dz * dz
    const detectionRange = character.state.combat.weapon.detectionRange
    const range = allowBeyondDetection ? detectionRange * AI_TARGET_RELEASE_RANGE_FACTOR : detectionRange
    if (distSq > range * range) return false
    if (requireFacing && distSq > 0) {
        const facing = ctx.getFacingAngle?.() ?? 0
        const dot = (dx * Math.sin(facing) + dz * Math.cos(facing)) / Math.sqrt(distSq)
        if (dot < AI_VISION_HALF_ANGLE_COS - Number.EPSILON) return false
    }
    const los = ctx.losChecker
    if (los === null) return true
    const eyeY = pos.y + formEyeHeight(character.state.config)
    if (los.hasLOSPrepared(pos.x, eyeY, pos.z, op.x, op.y, op.z, other.mesh, character.mesh)) return true
    return los.hasLOSPrepared(pos.x, eyeY, pos.z, op.x, op.y + formEyeHeight(other.state.config), op.z, other.mesh, character.mesh)
}

const findNearestEnemy = (ctx: AIContext, character: CharacterEntity, allCharacters: readonly CharacterEntity[], ignoreFacing = false): {id: number; dist: number} | undefined => {
    const pos = character.body.translation()
    let bestDistSq = Infinity
    let bestId: number | undefined
    for (const other of allCharacters) {
        if (other.state.identity.id === character.state.identity.id || other.state.combat.isDead) continue
        if (!character.state.combat.attackTendency(character.state.combat.faction, other.state.combat.faction)) continue
        const op = other.body.translation()
        const dx = op.x - pos.x
        const dz = op.z - pos.z
        const dy = op.y - pos.y
        const distSq = dx * dx + dy * dy + dz * dz
        const range = character.state.combat.weapon.detectionRange
        if (distSq > range * range || distSq >= bestDistSq) continue
        if (!canSeeEnemy(ctx, character, other, !ignoreFacing)) continue
        bestDistSq = distSq
        bestId = other.state.identity.id
    }
    return bestId !== undefined ? {id: bestId, dist: Math.sqrt(bestDistSq)} : undefined
}

const setCombatTarget = (ctx: AIContext, character: CharacterEntity, target: CharacterEntity, visible: boolean): void => {
    ctx.combatTargetId = target.state.identity.id
    ctx.combatTargetVisible = visible
    const position = target.body.translation()
    character.state.ai.lastSeenTarget.x = position.x
    character.state.ai.lastSeenTarget.y = position.y
    character.state.ai.lastSeenTarget.z = position.z
    character.state.ai.lostSightTimer = AI_LOST_SIGHT_MEMORY
}

export const createAIMachine = (
    character: CharacterEntity,
    spawnX: number, spawnY: number, spawnZ: number,
    losChecker: LineOfSightChecker | null = null,
    peaceConfig: PeaceConfig = DEFAULT_PEACE_CONFIGS.patrol,
    combatStrategy: CombatSubStrategy = 'tactical',
    attackDetectChecker?: AttackDetectChecker,
    getFacingAngle?: () => number,
    originStrategy: OriginSubStrategy = 'resident',
    originInterval: number = 0,
): AIContext => {
    const originConfig = DEFAULT_ORIGIN_CONFIGS[originStrategy]
    const ctx: AIContext = {
        characterId: character.state.identity.id,
        spawnPoint: {x: spawnX, y: spawnY, z: spawnZ},
        origin: {x: spawnX, y: spawnY, z: spawnZ},
        originStrategy,
        originConfig,
        originTimer: originInterval > 0 ? originInterval : originConfig.interval,
        losChecker,
        attackDetectChecker,
        getFacingAngle,
        nav: createNavRunContext(character.state.ai.navEnabled),
        navSensor: null,
        activeFsm: 'peace',

        /* 感知节流与当前目标视线状态 */
        perceptionTimer: 0,
        combatTargetVisible: false,

        /* 静止检测（卡死自愈）字段 */
        stallTimer: 0,
        stallAnchorX: spawnX,
        stallAnchorZ: spawnZ,
        combatReentryTimer: 0,
        combatStallRetries: 0,
        combatDetourX: 0,
        combatDetourZ: 0,
        combatDetourTimer: 0,

        /* 战斗 FSM 字段 */
        combatState: 'inactive',
        combatStateTime: 0,
        combatTargetId: undefined,
        combatStrafeDir: 0,
        combatStrafeTimer: 0,
        combatFleeDir: {x: 0, z: 0},
        combatKiteMinDist: -1,
        combatBurstAttackCount: 0,
        combatStrategy,
        combatConfig: DEFAULT_COMBAT_CONFIGS[combatStrategy],
        combatRetargetTimer: 0,
        combatShotTimer: 0,
        combatAimActive: false,
        combatBlockTimer: 0,
        combatBlockCooldownTimer: 0,

        /* 和平 FSM 字段 */
        peaceState: 'patrol',
        peaceStateTime: 0,
        peaceConfig,
        waypoint: {x: spawnX, y: spawnY, z: spawnZ},
        waitTimer: 0,
        buildTimer: 0,
    }

    initCombatContext(ctx, combatStrategy, DEFAULT_COMBAT_CONFIGS[combatStrategy])
    initPeaceContext(ctx, peaceConfig)
    rerollWaypoint(ctx)

    return ctx
}

/** 卡死恢复：按当前活跃 FSM 分发自救动作 */
const recoverFromStall = (ctx: AIContext, character: CharacterEntity, allCharacters: readonly CharacterEntity[]): void => {
    if (ctx.activeFsm === 'peace') {
        /* 巡逻/建造：重掷路点（新路点大概率换方向，卡缝/贴人状态自然解除） */
        rerollWaypoint(ctx)
        ctx.waitTimer = 0
        return
    }
    if (ctx.combatState === 'flee') {
        /* 逃跑卡死：仅重掷逃跑方向（旋转 ±60°〜120° 换被堵轴），不轻易放弃战斗 */
        const sign = Math.random() < 0.5 ? -1 : 1
        const angle = sign * (Math.PI / 3 + Math.random() * Math.PI / 3)
        const cosA = Math.cos(angle)
        const sinA = Math.sin(angle)
        const fx = ctx.combatFleeDir.x * cosA - ctx.combatFleeDir.z * sinA
        const fz = ctx.combatFleeDir.x * sinA + ctx.combatFleeDir.z * cosA
        const fl = Math.hypot(fx, fz)
        if (fl > STALL_INPUT_EPS) {
            ctx.combatFleeDir.x = fx / fl
            ctx.combatFleeDir.z = fz / fl
        }
        return
    }
    /* 其他战斗状态卡死：先横向绕行重试（重掷接近路线、打破贴脸顶牛/正面被堵），
     * 重试达上限仍卡死才放弃战斗，避免对峙一卡就退战 */
    ctx.combatStallRetries += 1
    if (ctx.combatStallRetries < COMBAT_STALL_MAX_RETRIES) {
        ctx.combatState = 'chase'
        ctx.combatStateTime = 0
        /* 朝目标方向随机偏转 ±60°〜120° 形成绕行：侧向移动可脱离接触推挤闸门的正面清零 */
        const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
        let dx = 0
        let dz = 0
        if (target && !target.state.combat.isDead) {
            const pos = character.body.translation()
            const tp = target.body.translation()
            dx = tp.x - pos.x
            dz = tp.z - pos.z
        }
        const len = Math.hypot(dx, dz)
        if (len < STALL_INPUT_EPS) {
            /* 无目标时取随机方向 */
            const a = Math.random() * Math.PI * 2
            dx = Math.sin(a)
            dz = Math.cos(a)
        } else {
            dx /= len
            dz /= len
            const sign = Math.random() < 0.5 ? -1 : 1
            const angle = sign * (Math.PI / 3 + Math.random() * Math.PI / 3)
            const cosA = Math.cos(angle)
            const sinA = Math.sin(angle)
            const rx = dx * cosA - dz * sinA
            const rz = dx * sinA + dz * cosA
            dx = rx
            dz = rz
        }
        ctx.combatDetourX = dx
        ctx.combatDetourZ = dz
        ctx.combatDetourTimer = COMBAT_STALL_DETOUR_DURATION
        return
    }
    /* 重试耗尽：强制放弃并进入重新接敌冷却（避免超时→立刻回追的空转） */
    ctx.combatStallRetries = 0
    ctx.combatDetourTimer = 0
    ctx.activeFsm = 'peace'
    ctx.peaceState = 'patrol'
    ctx.peaceStateTime = 0
    ctx.combatState = 'inactive'
    ctx.waitTimer = 0
    rerollWaypoint(ctx)
    ctx.combatReentryTimer = COMBAT_REENTRY_COOLDOWN
}

/** 静止检测记账：有移动意图但长时间无水平位移则触发恢复；
 * 攻击中（有攻击意图或攻击动作进行中）视为有效战斗行为，不计入卡死 */
const updateStallDetection = (
    dt: number,
    ctx: AIContext,
    character: CharacterEntity,
    allCharacters: readonly CharacterEntity[],
    intentDX: number,
    intentDZ: number,
    attacking: boolean,
): void => {
    const pos = character.body.translation()
    if ((character.state.environment?.fluidFraction ?? 0) > 0) {
        /* 浸没于流体：游泳拖拽会显著压低水平速度，豁免卡死判定避免误重掷路点 / 绕行 */
        ctx.stallTimer = 0
        ctx.stallAnchorX = pos.x
        ctx.stallAnchorZ = pos.z
        return
    }
    if (attacking) {
        /* 正在交火：面对面对峙位移为零属正常，重置检测基准 */
        ctx.stallTimer = 0
        ctx.stallAnchorX = pos.x
        ctx.stallAnchorZ = pos.z
        return
    }
    if (Math.hypot(intentDX, intentDZ) < STALL_INPUT_EPS) {
        /* 无移动意图（路点等待/射程内站桩等）：重置检测基准 */
        ctx.stallTimer = 0
        ctx.stallAnchorX = pos.x
        ctx.stallAnchorZ = pos.z
        return
    }
    const travel = Math.hypot(pos.x - ctx.stallAnchorX, pos.z - ctx.stallAnchorZ)
    if (travel > STALL_CHECK_TRAVEL && ctx.nav.state !== 'stuck') {
        /* 确认在动：推进锚点并清零（含 combat 卡死重试计数）。
         * nav stuck 期间的倒退逃逸位移不计入：反向跳跃不解决卡死，若计入会
         * 持续重置锚点与重试计数，导致坑底/墙角永不放弃战斗（无限向后连跳） */
        ctx.stallTimer = 0
        ctx.stallAnchorX = pos.x
        ctx.stallAnchorZ = pos.z
        ctx.combatStallRetries = 0
        return
    }
    ctx.stallTimer += dt
    if (ctx.stallTimer < STALL_TIMEOUT) return
    ctx.stallTimer = 0
    ctx.stallAnchorX = pos.x
    ctx.stallAnchorZ = pos.z
    recoverFromStall(ctx, character, allCharacters)
}

/** 受击转战斗（仇恨）：被击中时清除接敌冷却并强制锁定攻击者，
 * 解决和平态被背后/视野外攻击不还手、冷却期内挨打不反应的问题 */
export const notifyAIDamaged = (
    ctx: AIContext,
    character: CharacterEntity,
    allCharacters: readonly CharacterEntity[],
    sourceId: number,
): void => {
    if (character.state.combat.isDead) return
    ctx.combatReentryTimer = 0
    const source = allCharacters.find(c => c.state.identity.id === sourceId)
    if (!source || source.state.combat.isDead) return
    /* 友军误伤不强制开战 */
    if (!character.state.combat.attackTendency(character.state.combat.faction, source.state.combat.faction)) return
    ctx.activeFsm = 'combat'
    ctx.combatState = 'chase'
    ctx.combatStateTime = 0
    setCombatTarget(ctx, character, source, false)
    ctx.perceptionTimer = 0
    /* 新一场战斗：重置卡死重试计数与残留绕行 / 风筝最近距离 */
    ctx.combatKiteMinDist = -1
    ctx.combatStallRetries = 0
    ctx.combatDetourTimer = 0
    ctx.combatRetargetTimer = COMBAT_RETARGET_INTERVAL
}

export const updateAI = (
    dt: number,
    ctx: AIContext,
    character: CharacterEntity,
    allCharacters: readonly CharacterEntity[],
    setInput: AISetInput,
): void => {
    if (character.state.combat.isDead) return

    /* 行为原点更新（漫游者脱战后迁移原点；其余策略不动作） */
    updateOrigin(dt, ctx, character)

    /* 每帧重置「站定瞄准」标记：战斗状态在瞄准/开火时重新置位，其余时刻朝向跟随移动方向 */
    ctx.combatAimActive = false
    /* 近战节奏跟随实际动作，切换目标或追击状态不会重置停顿。 */
    const {ai, combat, stamina} = character.state
    const melee = combat.weapon.type === 'melee'
    if (melee && combat.attackActive) {
        ai.meleePauseRemaining = ai.aiMeleePause
    } else {
        ai.meleePauseRemaining = Math.max(0, ai.meleePauseRemaining - dt)
        ai.meleeFollowUpSent = false
    }
    if (!melee || stamina.entryCost.attack === 0) ai.meleeExhausted = false
    else if (stamina.current <= 0) ai.meleeExhausted = true
    else if (stamina.current >= stamina.max * ai.aiResumeRatio) ai.meleeExhausted = false

    /* 远程开火节流计时递减（与武器冷却共同节流） */
    ctx.combatShotTimer = Math.max(0, ctx.combatShotTimer - dt)

    /* 反应式举盾窗口 / 冷却递减：窗口结束进入冷却（时长取角色属性），冷却期不发起新举盾
     * （避免连续举盾永不出手） */
    if (ctx.combatBlockTimer > 0) {
        ctx.combatBlockTimer = Math.max(0, ctx.combatBlockTimer - dt)
        if (ctx.combatBlockTimer === 0) ctx.combatBlockCooldownTimer = character.state.ai.aiBlockCooldown
    } else if (ctx.combatBlockCooldownTimer > 0) {
        ctx.combatBlockCooldownTimer = Math.max(0, ctx.combatBlockCooldownTimer - dt)
    }

    /* 卡死放弃战斗后的重新接敌冷却递减 */
    ctx.combatReentryTimer = Math.max(0, ctx.combatReentryTimer - dt)

    /* ── 统一敌情检测 ── */
    if (ctx.combatTargetId !== undefined && !ctx.combatTargetVisible && character.state.ai.lostSightTimer > 0) {
        character.state.ai.lostSightTimer = Math.max(0, character.state.ai.lostSightTimer - dt)
        if (character.state.ai.lostSightTimer === 0) {
            ctx.combatTargetId = undefined
            ctx.combatKiteMinDist = -1
            ctx.combatDetourTimer = 0
        }
    }
    ctx.perceptionTimer = Math.max(0, ctx.perceptionTimer - dt)
    let enemy: {id: number; dist: number} | undefined
    if (ctx.perceptionTimer <= AI_PERCEPTION_EPSILON) {
        ctx.perceptionTimer = AI_PERCEPTION_INTERVAL
        ctx.losChecker?.collectBlockers()
        const current = ctx.combatTargetId === undefined ? undefined : allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
        let currentTargetVisible = false
        if (ctx.combatTargetId !== undefined && (current === undefined || current.state.combat.isDead)) {
            ctx.combatTargetId = undefined
            ctx.combatTargetVisible = false
            character.state.ai.lostSightTimer = 0
            ctx.combatKiteMinDist = -1
            ctx.combatDetourTimer = 0
        }
        if (current && !current.state.combat.isDead) {
            const pos = character.body.translation()
            const targetPos = current.body.translation()
            const dx = targetPos.x - pos.x
            const dz = targetPos.z - pos.z
            const range = character.state.combat.weapon.detectionRange
            const dy = targetPos.y - pos.y
            const distSq = dx * dx + dy * dy + dz * dz
            const visible = character.state.combat.attackTendency(character.state.combat.faction, current.state.combat.faction) && canSeeEnemy(ctx, character, current, false, true)
            ctx.combatTargetVisible = visible
            currentTargetVisible = visible
            if (visible) setCombatTarget(ctx, character, current, true)
            if (distSq > range * range * AI_TARGET_RELEASE_RANGE_FACTOR * AI_TARGET_RELEASE_RANGE_FACTOR || character.state.ai.lostSightTimer <= 0) {
                ctx.combatTargetId = undefined
                ctx.combatTargetVisible = false
                currentTargetVisible = false
                character.state.ai.lostSightTimer = 0
                ctx.combatKiteMinDist = -1
                ctx.combatDetourTimer = 0
            }
        }
        if (!currentTargetVisible) enemy = findNearestEnemy(ctx, character, allCharacters)
        if (enemy !== undefined && ctx.activeFsm === 'combat' && enemy.id !== ctx.combatTargetId) {
            const enemyId = enemy.id
            const seenTarget = allCharacters.find(c => c.state.identity.id === enemyId)
            if (seenTarget !== undefined) setCombatTarget(ctx, character, seenTarget, true)
            ctx.combatKiteMinDist = -1
            ctx.combatDetourTimer = 0
        }
    }


    if (enemy) {
        /* 有敌人 → 切到战斗 FSM（重新接敌冷却期内不进入，配合卡死放弃形成强制游走窗口） */
        if (ctx.activeFsm !== 'combat' && ctx.combatReentryTimer <= 0) {
            ctx.activeFsm = 'combat'
            ctx.combatState = 'chase'
            ctx.combatStateTime = 0
            const enemyId = enemy.id
            const seenTarget = allCharacters.find(c => c.state.identity.id === enemyId)
            if (seenTarget !== undefined) setCombatTarget(ctx, character, seenTarget, true)
            /* 新一场战斗：重置卡死重试计数与残留绕行 */
            ctx.combatStallRetries = 0
            ctx.combatDetourTimer = 0
            ctx.combatRetargetTimer = COMBAT_RETARGET_INTERVAL
        }
    } else if (ctx.activeFsm === 'combat') {
        /* 无敌人且战斗态 → 检查是否可退出 */
        if (ctx.combatState === 'inactive') {
            ctx.activeFsm = 'peace'
            ctx.peaceState = 'patrol'
            ctx.peaceStateTime = 0
        }
    }

    /* 战斗期定时**全向**重选目标：保留当前可见目标，定时检查是否存在更近的可见敌人，
     * 因此独立于朝向门控周期性扫描最近敌人（仍受侦测半径与视线遮挡约束），避免被绕后。 */
    if (ctx.activeFsm === 'combat') {
        ctx.combatRetargetTimer = Math.max(0, ctx.combatRetargetTimer - dt)
        if (ctx.combatRetargetTimer <= 0) {
            ctx.combatRetargetTimer = COMBAT_RETARGET_INTERVAL
            ctx.losChecker?.collectBlockers()
            const retarget = findNearestEnemy(ctx, character, allCharacters, true)
            if (retarget !== undefined && retarget.id !== ctx.combatTargetId) {
                const seenTarget = allCharacters.find(c => c.state.identity.id === retarget.id)
                if (seenTarget !== undefined) setCombatTarget(ctx, character, seenTarget, true)
                /* 换目标：清理旧目标的卡死绕行方向与风筝最近距离，避免沿用失效路线 / 进度基准 */
                ctx.combatDetourTimer = 0
                ctx.combatKiteMinDist = -1
            }
        }
    }

    /* 包装 setInput 记录本帧意图方向与攻击意图（过滤前），供静止检测使用；
     * 仅缓存最新一次调用，帧末统一转发（含反应式格挡），避免重复触发 world 侧接触/nav 处理 */
    let intentDX = 0
    let intentDZ = 0
    let intentAttack = false
    let pendingDX = 0
    let pendingDZ = 0
    let pendingAttack = false
    let pendingAttackDX: number | undefined
    let pendingAttackDZ: number | undefined
    let pendingSprint = false
    let pendingValid = false
    const trackedSetInput: AISetInput = (dx, dz, attack, attackDX, attackDZ, _block, sprint) => {
        intentDX = dx
        intentDZ = dz
        if (attack) intentAttack = true
        pendingDX = dx
        pendingDZ = dz
        pendingAttack = attack
        pendingAttackDX = attackDX
        pendingAttackDZ = attackDZ
        pendingSprint = sprint ?? false
        pendingValid = true
    }

    if (ctx.activeFsm === 'combat' && ctx.combatTargetId !== undefined && !ctx.combatTargetVisible && character.state.ai.lostSightTimer > 0) {
        const pos = character.body.translation()
        const dx = character.state.ai.lastSeenTarget.x - pos.x
        const dz = character.state.ai.lastSeenTarget.z - pos.z
        const distance = Math.hypot(dx, dz)
        if (distance > 0.4) setInput(dx / distance, dz / distance, false)
        else setInput(0, 0, false)
    } else if (ctx.activeFsm === 'combat') {
        /* 追击活动半径：被同速目标拖离行为原点过远时放弃，防止平行追到无限远 */
        if (ctx.combatState === 'chase') {
            const pos = character.body.translation()
            const leash = Math.hypot(pos.x - ctx.origin.x, pos.z - ctx.origin.z)
            if (leash > character.state.ai.chaseLeashRadius) {
                ctx.activeFsm = 'peace'
                ctx.peaceState = 'patrol'
                ctx.peaceStateTime = 0
                ctx.combatState = 'inactive'
                ctx.waitTimer = 0
                rerollWaypoint(ctx)
                ctx.combatReentryTimer = COMBAT_REENTRY_COOLDOWN
            }
        }
        /* cowardly 首次发现有敌人直接进入 flee */
        if (enemy && ctx.combatStrategy === 'cowardly' && ctx.combatState === 'chase' && ctx.combatStateTime === 0) {
            if (ctx.combatBurstAttackCount < ctx.combatConfig.attackBurstCount) {
                ctx.combatState = 'flee'
                ctx.combatStateTime = 0
                fleeHandler.enter(ctx, character)
            }
        }
        updateCombatFSM(dt, ctx, character, allCharacters, trackedSetInput)
        /* combat FSM 可能把状态切到 inactive */
        if (ctx.combatState === 'inactive') {
            ctx.activeFsm = 'peace'
            ctx.peaceState = 'patrol'
            ctx.peaceStateTime = 0
            /* 敌人仍存活可见时施加接敌冷却：防止超时→peace→下帧立即回 chase 的
             * 空转循环（同速目标永追不上时会演变为平行走到无限远） */
            const enemyChar = enemy ? allCharacters.find(c => c.state.identity.id === enemy.id) : undefined
            if (enemyChar && !enemyChar.state.combat.isDead) {
                ctx.combatReentryTimer = Math.max(ctx.combatReentryTimer, COMBAT_REENTRY_COOLDOWN)
            }
        }
    } else {
        updatePeaceFSM(dt, ctx, character, trackedSetInput)
    }

    /* 统一转发本帧输入：战斗态叠加反应式格挡（目标在威胁范围内起手/开火且朝向我方 → 举盾） */
    if (pendingValid) {
        if (melee && pendingAttack) {
            /* 每轮只在后摇窗口请求一次续招，避免循环连段无限预输入。 */
            pendingAttack = !ai.meleeExhausted && canAffordStaminaEntry(stamina, 'attack')
                && (combat.attackActive
                    ? !ai.meleeFollowUpSent && inRecoveryWindow(combat)
                    : ai.meleePauseRemaining <= 0)
            if (pendingAttack && combat.attackActive) ai.meleeFollowUpSent = true
        }
        if (ai.meleeExhausted) pendingSprint = false
        const block = !ai.meleeExhausted && ctx.activeFsm === 'combat' && shouldReactiveBlock(ctx, character, allCharacters)
        setInput(pendingDX, pendingDZ, pendingAttack, pendingAttackDX, pendingAttackDZ, block, pendingSprint)
    }

    /* 静止自检：决策层对被截断输入的兜底（接触阻断/nav stuck 清零后由这里触发自救）；
     * 攻击意图或攻击动作进行中视为有效战斗，不计入卡死 */
    updateStallDetection(dt, ctx, character, allCharacters, intentDX, intentDZ, intentAttack || character.state.combat.attackActive)
}
