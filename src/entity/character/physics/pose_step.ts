import {alignRangedPose} from './ranged_pose.ts'
import {launchAnchor} from '../appearance/launch_anchor.ts'
import {runningAttack} from '../body_form/common/support.ts'
import {alignAirStrike, breathPitch, forwardTarget} from './attack_alignment.ts'
import {resolveAttackEffect} from '../../../character/weapon/attack_effect.ts'
import {collectTrailSlots} from '../appearance/trail_slots.ts'
import {yawDelta} from '../../../character/yaw.ts'
import {Quaternion, Vector3} from 'three'
import {bodyFormOf, HUMANOID_BODY_FORM} from '../body_form/index.ts'
import {jumpHeightOf, type CharacterEntity} from '../../../character/types.ts'
import {BODY_MOTION as MOTION} from '../body_form/humanoid/state/constants.ts'
import {GAIT, SUPPORT_CHAINS} from '../body_form/humanoid/skeleton/support.ts'
import {groundStride} from '../body_form/common/skeleton_animation/locomotion_progress.ts'
import {humanoidBodyStateOf} from '../body_form/humanoid/state/body_state.ts'
import type {AttackSegment} from '../../../character/weapon/attack_chain.ts'
import {isHorizontalSwim} from '../../../character/state_machine/state_names.ts'
import {swimKickDuration} from '../../../character/state_machine/fluid.ts'
import {isAttackState} from '../../../character/state_machine/types.ts'
import type {AIContext} from '../ai/types.ts'
import {leadAimDirection, leadAimPoint} from '../ai/combat/aim.ts'
import type {AppearanceSystem, CreatureModel} from '../appearance/types.ts'
import {ROTATION_SPEED, SWIM_PITCH_SMOOTH_SPEED, SWIM_PRONE_PITCH, VELOCITY_DIR_THRESHOLD} from '../appearance/constants.ts'
import {DYING_FALL_DURATION, GET_UP_TURN_SPEED, FALLBACK_GUARD_BREAK_DURATION} from '../../../character/combat/constants.ts'
import {phaseDurationOf, resolvePhases} from '../../../character/combat/attack_phases.ts'
import {rollSpinProgress} from '../../../character/combat/roll_skill.ts'
import {DRINK_DURATION} from '../../../character/state_machine/constants.ts'
import {INTERACTION_DURATION} from '../../../character/interaction/types.ts'
import type {LineOfSightChecker} from '../ai/line_of_sight.ts'
import {ATTACK_FOOTWORK, LADDER_DISMOUNT_DURATION, LADDER_MOUNT_DURATION} from '../../../character/state_machine/constants.ts'
import {holdModeOf} from './equipment_runtime.ts'
import {originToCenterY} from './collider_desc.ts'
import type {CharacterRegistry} from './character_registry.ts'
import type {createRenderSync} from './render_sync.ts'
import type {createColliderSync} from './collider_sync.ts'
import type {createPlayerInput} from './player_input.ts'

/** 远程枪口世界坐标采样复用对象（武器骨骼世界位置） */
const _landingFoot = new Vector3()
const _muzzlePos = new Vector3()
const _vfxBurstPos = new Vector3()
const _vfxBurstQuat = new Quaternion()

/** 远程 AI 弹道瞄准方向复用对象（目标方向 + 移动提前量） */
const _aiAimDir = {x: 0, z: 1}

/** 死亡倒下合成复用对象（绕「上 × 倒向」轴旋转 dyingFallAngle 再叠加朝向，避免每帧分配） */
const _deathFallAxis = new Vector3()
const _deathFallQuat = new Quaternion()
const _deathYawQuat = new Quaternion()
const _upAxis = new Vector3(0, 1, 0)

/** 翻滚根旋转合成复用对象（朝向 × 本地前滚翻自转，并绕身体中心做位置补偿，避免每帧分配） */
const _rollAxis = new Vector3(1, 0, 0)
const _rollSpinQuat = new Quaternion()
const _rollYawQuat = new Quaternion()
const _rollPivot = new Vector3()
const _rollOffset = new Vector3()

const _swimPitchQuat = new Quaternion()

/** 在关节动画之后合成根姿态，并让游泳碰撞节点跟随平滑俯卧姿势。 */
const applyRootPose = (
    entity: CharacterEntity,
    model: CreatureModel,
    newAngle: number,
    dt: number,
    swimPitchAngles: Map<number, number>,
): void => {
    const state = entity.stateMachine.currentState
    const uprightRoot = bodyFormOf(entity.state.config.bodyFormId).uprightRoot !== false
    const id = entity.state.identity.id
    const targetSwimPitch = uprightRoot && isHorizontalSwim(state) ? SWIM_PRONE_PITCH : 0
    const prevSwimPitch = swimPitchAngles.get(id) ?? 0
    const swimPitch = dt <= 0
        ? prevSwimPitch
        : prevSwimPitch + Math.max(-SWIM_PITCH_SMOOTH_SPEED * dt, Math.min(SWIM_PITCH_SMOOTH_SPEED * dt, targetSwimPitch - prevSwimPitch))
    if (swimPitch > 1e-4) swimPitchAngles.set(id, swimPitch)
    else swimPitchAngles.delete(id)

    const {timers} = entity.state
    if (timers.isDying || state === 'knockdown' || state === 'getting_up') {
        // 人型绕世界轴「上 × 倒向」倾倒；兽形由骨链收折完成倒地。
        const dx = timers.isDying ? timers.dyingFallDirX : timers.knockdownFallDirX
        const dz = timers.isDying ? timers.dyingFallDirZ : timers.knockdownFallDirZ
        const angle = timers.isDying ? timers.dyingFallAngle : timers.knockdownFallAngle
        _deathFallAxis.set(dz, 0, -dx)
        if (uprightRoot && _deathFallAxis.lengthSq() > 1e-8) {
            _deathFallAxis.normalize()
            _deathFallQuat.setFromAxisAngle(_deathFallAxis, angle)
            _deathYawQuat.setFromAxisAngle(_upAxis, newAngle)
            model.group.quaternion.copy(_deathFallQuat).multiply(_deathYawQuat)
            // 根在脚底，贴地时为胸背与侧肩预留厚度。只补偿外观，不改变物理原点。
            const lateral = Math.abs(dx * Math.cos(newAngle) - dz * Math.sin(newAngle))
            model.group.position.y += (0.21 + 0.09 * lateral) * entity.state.config.scale * Math.sin(angle) ** 4
        } else {
            model.group.rotation.set(0, newAngle, 0)
        }
    } else if (state === 'rolling') {
        /* 翻滚前滚翻：clip 只含蜷缩姿态，根自转由状态驻留时间推导（与死亡倒地同样由根姿态合成）；
         * 根原点在脚底，绕身体中心自转需位置补偿 `center − Q·center`，否则会绕脚底划大圈 */
        /* 根自转圈数按体形（四足 0 = 低伏冲刺不做前滚翻；缺省 1 = 前滚翻一周） */
        const rollTurns = bodyFormOf(entity.state.config.bodyFormId).rollSpinTurns ?? 1
        _rollSpinQuat.setFromAxisAngle(_rollAxis, Math.PI * 2 * rollTurns * rollSpinProgress(
            entity.stateMachine.stateTime,
            entity.state.combat.rollSkill.config.duration,
        ))
        _rollYawQuat.setFromAxisAngle(_upAxis, newAngle)
        model.group.quaternion.copy(_rollYawQuat).multiply(_rollSpinQuat)
        _rollPivot.set(0, originToCenterY(entity.state.config), 0)
        _rollOffset.copy(_rollPivot).applyQuaternion(model.group.quaternion)
        model.group.position.add(_rollPivot).sub(_rollOffset)
    } else if (uprightRoot && swimPitch > 1e-4) {
        /* 竖直体形俯卧游泳（含平滑过渡回正）：绕本地 X 轴前倾（face-down），绕身体中心做位置补偿；
         * 俯卧体形骨架本身已水平，不能再叠加前倾 */
        _swimPitchQuat.setFromAxisAngle(_rollAxis, swimPitch)
        _rollYawQuat.setFromAxisAngle(_upAxis, newAngle)
        model.group.quaternion.copy(_rollYawQuat).multiply(_swimPitchQuat)
        _rollPivot.set(0, originToCenterY(entity.state.config), 0)
        _rollOffset.copy(_rollPivot).applyQuaternion(model.group.quaternion)
        model.group.position.add(_rollPivot).sub(_rollOffset)
    } else {
        /* 运行时朝向仅绕 Y（清除编辑态可能残留的 X/Z 视觉倾斜） */
        model.group.rotation.set(0, newAngle, 0)
    }
    /* 碰撞箱可视化同步跟随身体朝向 */
    entity.mesh.rotation.set(0, newAngle, 0)

    /* 俯卧游泳：让上/下半身碰撞节点前倾，使 B2 驱动的半胶囊随之俯卧（与视觉一致） */
    {
        const lowerNode = model.jointGroups.get('lowerBodyCollider')
        const upperNode = model.jointGroups.get('upperBodyCollider')
        if (lowerNode !== undefined) lowerNode.rotation.x = swimPitch
        if (upperNode !== undefined) upperNode.rotation.x = swimPitch
    }
}

/** 推进动画与根姿态，再同步碰撞、挂点和调试图形。 */
export const createPoseStep = (
    registry: Pick<CharacterRegistry,
        'processing' | 'charById' | 'aiTargetDirs' | 'appearanceModels' | 'appearanceSystems' | 'weaponTrails' | 'attackVfx'
        | 'facingAngles' | 'previousFacingAngles' | 'smoothedTurnRates' | 'swimPitchAngles'>,
    view: Pick<ReturnType<typeof createRenderSync>, 'syncCharacterDebug'>,
    collision: Pick<ReturnType<typeof createColliderSync>, 'refreshHurtBlocks' | 'syncCollidersFromNodes'>,
    player: Pick<ReturnType<typeof createPlayerInput>, 'moveX' | 'moveZ' | 'lockYaw' | 'attackHeld'>,
    getSight: () => LineOfSightChecker | null,
    hitWindows: {
        readonly offhandActive: (entity: CharacterEntity) => boolean
        readonly mainhandActive: (entity: CharacterEntity) => boolean
        readonly anyHitWindow: (entity: CharacterEntity) => boolean
    },
) => {
    const {
        charById, aiTargetDirs, appearanceModels, appearanceSystems, weaponTrails, attackVfx, facingAngles,
        previousFacingAngles, smoothedTurnRates, swimPitchAngles,
    } = registry

    /** 非锁定时仅在每段起手取一次可见近敌。挥动后不因击中或目标横移重新索敌。 */
    const assistYaw = (entity: CharacterEntity, yaw: number): number => {
        const pos = entity.body.translation()
        const combat = entity.state.combat
        const sight = getSight()
        const radius = ATTACK_FOOTWORK.assistRadius * entity.state.config.scale
        let best = radius
        let result = yaw
        for (const other of charById.values()) {
            if (other === entity || other.state.combat.isDead || !other.body.isEnabled()
                || !combat.attackTendency(combat.faction, other.state.combat.faction)) continue
            const point = other.body.translation()
            const x = point.x - pos.x
            const z = point.z - pos.z
            const length = Math.hypot(x, z)
            if (length < VELOCITY_DIR_THRESHOLD || x * Math.sin(yaw) + z * Math.cos(yaw)
                < length * Math.cos(ATTACK_FOOTWORK.assistAngle)) continue
            const distance = Math.hypot(length, point.y - pos.y)
            if (distance >= best || (sight && !sight.hasLOS(pos.x, pos.y, pos.z, point.x, point.y, point.z, other.mesh, entity.mesh))) continue
            best = distance
            result = Math.atan2(x, z)
        }
        return result
    }

    const advanceAnimation = (
        entity: CharacterEntity, dt: number, model: CreatureModel, sys: AppearanceSystem,
        activeSegment: AttackSegment | undefined,
    ) => {
        const linvel = entity.body.linvel()
        const hSpeed = Math.hypot(linvel.x, linvel.z)
        /* 计算阶段动画上下文（仅 attacking 状态注入当前段信息） */
        const inAttacking = activeSegment !== undefined
        const upcoming = inAttacking ? entity.state.combat.bufferedSegment : undefined
        // 只跳过从戒备姿态重新蓄力的预演，保留输入缓冲和松键后的普通续招。
        const willCharge = upcoming?.chargeFullTime !== undefined && entity.state.identity.isPlayer
            && player.attackHeld() && resolvePhases(upcoming.phases)[0]?.chargeable === true
        const phases = inAttacking ? resolvePhases(activeSegment.phases) : []
        const phaseDuration = inAttacking && entity.state.combat.phaseIndex < phases.length
            ? phaseDurationOf(phases[entity.state.combat.phaseIndex], activeSegment.duration, activeSegment.recovery)
            : 1
        const totalDuration = activeSegment !== undefined ? activeSegment.duration + activeSegment.recovery : 1
        const ctxPhaseName = inAttacking && entity.state.combat.phaseIndex < phases.length
            ? phases[entity.state.combat.phaseIndex].name
            : undefined

        /* 持盾手（可能双手各持一盾）：过渡前半程沿用旧持握模式的视觉盾手状态；
         * 双手共持时副手盾挂背不计入，收起武器时主副手均挂背不计入。 */
        const weaponSwitch = entity.state.combat.weaponSwitch
        const visualHoldMode = weaponSwitch.active && !weaponSwitch.swapped
            ? weaponSwitch.fromHoldMode
            : holdModeOf(entity)
        const mainSlotWeapon = entity.state.combat.weapons.get('main_hand')?.weapon ?? entity.state.combat.weapon
        const offWeapon = entity.state.combat.weapons.get('off_hand') ?? entity.state.combat.offhand
        const animState = entity.stateMachine.currentState
        model.showDrinkProp?.(animState === 'drinking')
        const isClimbingState = animState === 'ladder_mount' || animState === 'ladder_climb' || animState === 'ladder_dismount'
        const isSheathedVisual = visualHoldMode === 'sheathed' || isClimbingState
        const shieldHands = isSheathedVisual
            ? {main: false, off: false}
            : {
                main: mainSlotWeapon.type === 'melee' && mainSlotWeapon.block !== undefined,
                off: visualHoldMode !== 'two_handed'
                    && offWeapon !== undefined && offWeapon.weapon.type === 'melee' && offWeapon.weapon.block !== undefined,
            }
        const weaponSwitchProgress = weaponSwitch.active && weaponSwitch.duration > 0
            ? Math.max(0, Math.min(1, weaponSwitch.timer / weaponSwitch.duration))
            : undefined
        const weaponSwitchKind = weaponSwitch.active ? weaponSwitch.kind : undefined
        const effectiveWeaponHeld = !isSheathedVisual && mainSlotWeapon.mesh.id !== 'none'

        /* 倒地 / 起身时长可配置：动画层按同一状态时长定位 clip，与根旋转曲线同拍 */
        const stateDuration = animState === 'swim_jumping' ? swimKickDuration(jumpHeightOf(entity))
            : animState === 'dying' ? DYING_FALL_DURATION
            : animState === 'knockdown'
                ? entity.state.combat.knockdownDuration
                : animState === 'getting_up'
                    ? entity.state.combat.getUpDuration
                    : animState === 'flinching'
                        ? entity.state.combat.flinchDuration
                        : animState === 'rolling'
                            ? entity.state.combat.rollSkill.config.duration
                            : animState === 'drinking' ? DRINK_DURATION
                            : animState === 'interacting'
                                ? INTERACTION_DURATION
                                : animState === 'ladder_mount'
                                    ? LADDER_MOUNT_DURATION
                                    : animState === 'ladder_dismount'
                                        ? LADDER_DISMOUNT_DURATION
                                        : animState === 'guard_broken'
                                            ? (entity.state.combat.block?.guardBreakDuration ?? FALLBACK_GUARD_BREAK_DURATION)
                                            : undefined
        /* 进入起身首帧时按实际面朝重算翻身时长（180° = 0.25s），保证倒地段朝向漂移后仍按角速度对齐 */
        const facingYaw = facingAngles.get(entity.state.identity.id) ?? 0
        if (animState === 'getting_up' && entity.stateMachine.stateTime === 0) {
            const targetYaw = Math.atan2(entity.state.timers.knockdownFallDirX, entity.state.timers.knockdownFallDirZ)
            const turnDiff = yawDelta(targetYaw, facingYaw)
            entity.state.combat.getUpTurnDuration = Math.abs(turnDiff) / GET_UP_TURN_SPEED
        }
        /* 起身前翻身阶段不算爬起进度：动画停在伏地首帧，翻身结束后再推进 */
        const animStateTime = animState === 'getting_up'
            ? Math.max(entity.stateMachine.stateTime - Math.max(entity.state.combat.getUpTurnDuration, 0), 0)
            : entity.stateMachine.stateTime
        const isHumanoid = bodyFormOf(entity.state.config.bodyFormId).id === HUMANOID_BODY_FORM.id
        // 倒地锁定世界倒向，翻身时随角色转向逐渐过渡到正伏地。
        const {timers, combat} = entity.state
        const down = animState === 'knockdown' || animState === 'getting_up'
        let impact
        if (down || animState === 'dying' || animState === 'flinching') {
            const dx = down ? timers.knockdownFallDirX : animState === 'dying' ? timers.dyingFallDirX : combat.lastHitDirX
            const dz = down ? timers.knockdownFallDirZ : animState === 'dying' ? timers.dyingFallDirZ : combat.lastHitDirZ
            const length = Math.hypot(dx, dz)
            if (length > 0) {
                const sin = Math.sin(facingYaw), cos = Math.cos(facingYaw)
                impact = {side: (dx * cos - dz * sin) / length, forward: (dx * sin + dz * cos) / length}
            }
        }
        const previousFacing = previousFacingAngles.get(entity.state.identity.id) ?? facingYaw
        const turnDelta = yawDelta(facingYaw, previousFacing)
        const targetTurnRate = dt > 0 ? Math.max(-8, Math.min(8, turnDelta / dt)) : 0
        const previousTurnRate = smoothedTurnRates.get(entity.state.identity.id) ?? 0
        const turnRate = previousTurnRate + (targetTurnRate - previousTurnRate) * Math.min(1, dt * 12)
        smoothedTurnRates.set(entity.state.identity.id, turnRate)
        previousFacingAngles.set(entity.state.identity.id, facingYaw)
        const aimDirection = {
            x: Math.sin(facingYaw),
            y: 0,
            z: Math.cos(facingYaw),
        }
        const stateProgress = stateDuration !== undefined && stateDuration > 0
            ? animStateTime / stateDuration
            : 0
        const attackTotalProgress = inAttacking && totalDuration > 0 ? entity.state.combat.attackTimer / totalDuration : 0
        const verticalSpeedForAnim = animState === 'ladder_climb'
            ? (entity.state.interaction.ladder?.verticalSpeed ?? 0)
            : linvel.y
        const animParams = entity.state.animation.params
        const attackGait = !entity.state.physics.isOnGround ? 'air'
            : runningAttack(hSpeed, entity.state.config.speed) ? 'sprinting' : 'walking'
        if (isHumanoid) {
            const forward = linvel.x * aimDirection.x + linvel.z * aimDirection.z
            const drive = (animParams.drive ?? 0) * Math.exp(-MOTION.driveDecay * dt)
                + (forward - (animParams.forwardSpeed ?? 0)) / MOTION.driveSpeed
            animParams.drive = Math.max(-1, Math.min(1, drive))
            animParams.forwardSpeed = forward
            const impact = entity.state.physics.isOnGround && entity.state.physics.groundedTime <= dt
                ? -animParams.verticalSpeed / MOTION.landingSpeed : 0
            animParams.landing = Math.max((animParams.landing ?? 0) * Math.exp(-MOTION.landingDecay * dt), Math.min(1, impact))
            /* 累积相位，不用总状态时长乘瞬时速度。换招及走跑切换保留支撑脚。 */
            if (animState === 'walking' || animState === 'sprinting' || animState === 'blocking'
                || ((animState === 'attacking' || animState === 'air_attacking') && attackGait !== 'air')) {
                const sprint = animState === 'sprinting' || (inAttacking && attackGait === 'sprinting')
                // 空袭触地时按上帧实际前脚进入支撑期，避免沿用起跳前的半步而把前脚拖回身后。
                if (animState === 'air_attacking' && impact > 0 && hSpeed > VELOCITY_DIR_THRESHOLD) {
                    const right = model.jointGroups.get('rightFoot')!.getWorldPosition(_landingFoot).dot(aimDirection)
                    const left = model.jointGroups.get('leftFoot')!.getWorldPosition(_landingFoot).dot(aimDirection)
                    const leadRight = (right >= left) !== (animParams.handedness === 'left')
                    const foot = SUPPORT_CHAINS[leadRight ? 0 : 1]
                    animParams.strideProgress = 1 - (sprint ? foot.run : foot.walk)
                }
                const stride = groundStride(GAIT, sprint, hSpeed, entity.state.config.scale)
                const rate = hSpeed > VELOCITY_DIR_THRESHOLD ? hSpeed / stride : 0
                const phase = (animParams.strideProgress ?? 0) + (forward < 0 ? -1 : 1) * dt * rate
                animParams.strideProgress = phase - Math.floor(phase)
            }
        }
        animParams.horizontalSpeed = hSpeed
        animParams.verticalSpeed = verticalSpeedForAnim
        animParams.turnRate = turnRate
        animParams.aimDirection = aimDirection
        animParams.facingYaw = facingYaw
        animParams.attackCharge = entity.state.combat.attackCharge
        animParams.stateProgress = stateProgress
        if (isHumanoid) {
            animParams.holdMode = visualHoldMode ?? 'one_handed'
            animParams.handedness = humanoidBodyStateOf(entity.state.bodyState).handedness
            animParams.weaponClassId = mainSlotWeapon.classId
            animParams.shieldHands = shieldHands
        }
        animParams.attackModule = entity.state.combat.attackModule
        animParams.weaponSwitchProgress = weaponSwitchProgress
        animParams.weaponSwitchKind = weaponSwitchKind
        const attackPhaseProgress = phaseDuration > 0 ? entity.state.combat.phaseTimer / phaseDuration : 0
        sys.update(dt, model, animState, {
            deferDeform: true,
            stateTime: animStateTime,
            ...(stateDuration !== undefined ? {stateDuration} : {}),
            horizontalSpeed: hSpeed,
            strideProgress: animParams.strideProgress,
            attackGait,
            verticalSpeed: verticalSpeedForAnim,
            rungSpacing: entity.state.interaction.ladder?.rungSpacing,
            turnRate,
            facingYaw,
            impact,
            aimDirection,
            ...(isHumanoid
                ? {humanoid: {
                    holdMode: visualHoldMode ?? 'one_handed',
                    handedness: humanoidBodyStateOf(entity.state.bodyState).handedness,
                    weaponClassId: mainSlotWeapon.classId,
                    shieldHands,
                }}
                : {}),
            attackSegment: inAttacking ? activeSegment : undefined,
            queuedAttack: willCharge ? undefined : upcoming,
            attackPhase: ctxPhaseName,
            attackPhaseProgress,
            attackTotalProgress,
            attackPhaseIndex: entity.state.combat.phaseIndex,
            attackCharge: entity.state.combat.attackCharge,
            attackHolding: entity.state.combat.attackHolding,
            weaponHeld: effectiveWeaponHeld,
            attackModule: entity.state.combat.attackModule,
            ...(weaponSwitchProgress !== undefined ? {weaponSwitchProgress} : {}),
            ...(weaponSwitchKind !== undefined ? {weaponSwitchKind} : {}),
        })
        animParams.attackTotalProgress = sys.attackPoseProgress ?? attackTotalProgress
        return {
            trailActive: inAttacking && (ctxPhaseName === 'strike' || ctxPhaseName === 'release' || ctxPhaseName === 'spin'),
            phaseName: ctxPhaseName,
            phaseProgress: attackPhaseProgress,
            phaseIndex: entity.state.combat.phaseIndex,
        }
    }

    const updateFacingAndMounts = (entity: CharacterEntity, dt: number, model: CreatureModel, aiCtx: AIContext | undefined,
        inAttacking: boolean, animResult: ReturnType<typeof advanceAnimation>): void => {
        const vx = entity.body.linvel().x
        const vz = entity.body.linvel().z
        const currentAngle = facingAngles.get(entity.state.identity.id) ?? 0
        const isRolling = entity.stateMachine.currentState === 'rolling'
        const isKnockdown = entity.stateMachine.currentState === 'knockdown'
        const isGettingUp = entity.stateMachine.currentState === 'getting_up'
        /* 起身前置翻身：躺在地上按固定角速度转到倒向（正面朝下），180° = 0.25s。
         * 末尾多允许一个物理步，确保离散步长下也能转到目标角（步进按剩余角夹紧，不越过）。 */
        const turnDuration = Math.max(entity.state.combat.getUpTurnDuration, 0)
        const turningOver = isGettingUp
            && entity.stateMachine.stateTime > 0
            && turnDuration - entity.stateMachine.stateTime > -dt

        let targetAngle: number
        /** 当前攻击实际武器（吐息重击 = 吐息模组；其余 = 主武器） */
        const attackWeapon = entity.state.combat.attackActive ? (entity.state.combat.activeWeapon ?? entity.state.combat.weapon) : entity.state.combat.weapon
        /** 远程武器（近战不受瞄准朝向影响，攻击判定箱随武器模型） */
        const rangedWeapon = attackWeapon.type === 'ranged'
        /** 当前战斗目标 id（仅 AI 处于 combat 时有效） */
        const aiCombatTargetId = aiCtx !== undefined && aiCtx.activeFsm === 'combat'
            ? (aiCtx.combatTargetVisible ? aiCtx.combatTargetId : undefined)
            : undefined
        const aiCombatTarget = !entity.state.identity.isPlayer && !entity.state.timers.isDying && rangedWeapon && aiCombatTargetId !== undefined
            ? charById.get(aiCombatTargetId)
            : undefined
        const aiAimTarget = aiCombatTarget !== undefined && !aiCombatTarget.state.combat.isDead ? aiCombatTarget : undefined
        // 保留水平瞄准方向供朝向与吐息使用；普通远程攻击在贴地后从实际挂点预测落点。
        const aiShot = inAttacking && attackWeapon.type === 'ranged' && attackWeapon.breathKind === undefined
            ? aiAimTarget : undefined
        if (!entity.state.identity.isPlayer && !aiShot) entity.state.combat.rangedTarget = undefined
        if (aiAimTarget !== undefined && attackWeapon.type === 'ranged') {
            leadAimDirection(entity, aiAimTarget, attackWeapon.projectileSpeed, attackWeapon.throwAngle ?? 0, _aiAimDir)
            entity.state.combat.attackDirX = _aiAimDir.x
            entity.state.combat.attackDirZ = _aiAimDir.z
        }
        /** 仅在「站定转身瞄准 / 射击动作」期间把朝向锁到目标；移动阶段（含逃跑/回撤）朝向跟随移动方向 */
        const aiFacingTarget = aiAimTarget !== undefined
            && (entity.state.combat.attackActive || (aiCtx !== undefined && aiCtx.combatAimActive))
        const isClimbLocked = (
            entity.stateMachine.currentState === 'ladder_mount'
            || entity.stateMachine.currentState === 'ladder_climb'
            || entity.stateMachine.currentState === 'ladder_dismount'
        ) && entity.state.interaction.ladder !== undefined
        if (isClimbLocked) {
            /* 攀爬全过程朝向强锁面向梯子，禁止下爬输入或交互朝向覆盖 */
            targetAngle = entity.state.interaction.ladder!.facingYaw
        } else if (isKnockdown || (isGettingUp && !turningOver)) {
            /* 倒地段与翻身结束后的爬起段都锁定朝向：避免躺地时被 AI / 输入带着原地打转 */
            targetAngle = currentAngle
        } else if (entity.state.identity.isPlayer) {
            const inputLen = Math.hypot(player.moveX(), player.moveZ())
            if (isRolling) {
                /* 翻滚期间朝向锁定翻滚方向：输入转向不改变朝向，避免边滚边原地打转 */
                targetAngle = Math.atan2(entity.state.combat.rollSkill.dirX, entity.state.combat.rollSkill.dirZ)
            } else if (entity.stateMachine.currentState === 'interacting' && entity.state.interaction.active) {
                /* 交互期间朝向锁定交互目标 */
                const myPos = entity.body.translation()
                const tdx = (entity.state.interaction.targetX ?? myPos.x) - myPos.x
                const tdz = (entity.state.interaction.targetZ ?? myPos.z) - myPos.z
                targetAngle = Math.hypot(tdx, tdz) > VELOCITY_DIR_THRESHOLD
                    ? Math.atan2(tdx, tdz)
                    : currentAngle
            } else if (rangedWeapon && inAttacking) {
                /* 玩家远程攻击：转向锁定点或相机前方，draw/aim 阶段完成转向后武器才对准目标 */
                const aimLen = Math.hypot(entity.state.combat.attackDirX, entity.state.combat.attackDirZ)
                targetAngle = aimLen > VELOCITY_DIR_THRESHOLD
                    ? Math.atan2(entity.state.combat.attackDirX, entity.state.combat.attackDirZ)
                    : currentAngle
            } else if (inAttacking && !rangedWeapon) {
                const c = entity.state.combat
                const phase = resolvePhases(c.activeSegment?.phases)[c.phaseIndex]
                if (phase?.name === 'windup') {
                    c.assistedYaw ??= player.lockYaw() ?? assistYaw(entity, currentAngle)
                    targetAngle = player.lockYaw() ?? c.assistedYaw
                } else {
                    targetAngle = phase?.name === 'recovery' ? player.lockYaw() ?? currentAngle : currentAngle
                }
            } else if (player.lockYaw() !== undefined) {
                targetAngle = player.lockYaw() ?? currentAngle
            } else if (inputLen > VELOCITY_DIR_THRESHOLD) {
                targetAngle = Math.atan2(player.moveX(), player.moveZ())
            } else {
                targetAngle = currentAngle
            }
        } else if (aiFacingTarget) {
            /* 转向/瞄准流程：站定瞄准或射击动作期间持续对准目标 */
            const myPos = entity.body.translation()
            const tp = aiAimTarget.body.translation()
            const tdx = tp.x - myPos.x
            const tdz = tp.z - myPos.z
            targetAngle = Math.hypot(tdx, tdz) > VELOCITY_DIR_THRESHOLD
                ? Math.atan2(tdx, tdz)
                : currentAngle
        } else {
            const aiDir = aiTargetDirs.get(entity.state.identity.id)
            if (aiDir !== undefined) {
                const aiDirLen = Math.hypot(aiDir.dx, aiDir.dz)
                targetAngle = aiDirLen > VELOCITY_DIR_THRESHOLD
                    ? Math.atan2(aiDir.dx, aiDir.dz)
                    : currentAngle
            } else {
                targetAngle = Math.hypot(vx, vz) > VELOCITY_DIR_THRESHOLD
                    ? Math.atan2(vx, vz)
                    : currentAngle
            }
        }

        let newAngle: number
        if (isClimbLocked) {
            newAngle = targetAngle
        } else if (turningOver) {
            const targetYaw = Math.atan2(entity.state.timers.knockdownFallDirX, entity.state.timers.knockdownFallDirZ)
            const turnDiff = yawDelta(targetYaw, currentAngle)
            const step = GET_UP_TURN_SPEED * dt
            newAngle = currentAngle + Math.max(-step, Math.min(step, turnDiff))
        } else {
            const diff = yawDelta(targetAngle, currentAngle)
            newAngle = currentAngle + diff * Math.min(ROTATION_SPEED * dt, 1)
        }
        facingAngles.set(entity.state.identity.id, newAngle)
        applyRootPose(entity, model, newAngle, dt, swimPitchAngles)
        registry.processing.get(entity)?.updateBody(dt, appearanceSystems.get(entity.state.identity.id)?.supportProgress)

        const combat = entity.state.combat
        if (inAttacking && combat.activeSegment?.key === 'air' && combat.attackTimer === 0) {
            const below = forwardTarget(entity, charById.values(), newAngle, ATTACK_FOOTWORK.assistRadius * entity.state.config.scale,
                Math.PI / 5, getSight(), true)
            if (below) alignAirStrike(entity, below)
        }
        combat.breathPitch = 0
        const breath = inAttacking && attackWeapon.type === 'ranged' && attackWeapon.breathKind !== undefined
        const aim = breath && attackWeapon.type === 'ranged'
            ? entity.state.identity.isPlayer
                ? forwardTarget(entity, charById.values(), targetAngle, attackWeapon.range, Math.PI / 10, getSight(), false)
                : aiAimTarget
            : undefined
        if (aim && attackWeapon.type === 'ranged') {
            const mouth = model.jointGroups.get(attackWeapon.mountJointId ?? '')
            const head = model.jointGroups.get('head')
            const segment = combat.activeSegment
            if (mouth && head && segment) {
                const point = aim.body.translation()
                mouth.getWorldPosition(_muzzlePos)
                const distance = Math.hypot(point.x - _muzzlePos.x, point.z - _muzzlePos.z)
                const pitch = breathPitch(point.y - _muzzlePos.y, distance)
                const weight = animResult.phaseName === 'draw' ? animResult.phaseProgress
                    : animResult.phaseName === 'recovery' ? 1 - animResult.phaseProgress : 1
                head.rotateX(-pitch * weight * 0.65)
                mouth.getWorldPosition(_muzzlePos)
                const dx = point.x - _muzzlePos.x, dz = point.z - _muzzlePos.z
                const horizontal = Math.hypot(dx, dz)
                if (dx * Math.sin(targetAngle) + dz * Math.cos(targetAngle) > 0.05) {
                    combat.breathPitch = breathPitch(point.y - _muzzlePos.y, horizontal)
                    combat.attackDirX = dx / horizontal
                    combat.attackDirZ = dz / horizontal
                }
            }
        }

        /* 受击子块世界化（动画 + 根姿态之后；命中检定读取 entity.hurtBlocks） */
        collision.refreshHurtBlocks(entity, model)
        /* 上半身/下半身半胶囊碰撞箱随骨骼（碰撞节点）同步 */
        collision.syncCollidersFromNodes(entity, model)

        /* 远程枪口世界坐标：在骨骼姿势与身体朝向写入后采样，供弹丸从枪口 / 口部生成
         *（地形和上身瞄准修正后再次采样，供释放帧计算弹道） */
        if (rangedWeapon && !entity.state.timers.isDying) {
            const muzzleGroup = launchAnchor(model, attackWeapon)
            if (muzzleGroup !== null && muzzleGroup !== undefined) {
                if (aiShot) {
                    if (combat.rangedTarget?.targetId !== aiShot.state.identity.id) {
                        combat.rangedTarget = {x: 0, y: 0, z: 0, targetId: aiShot.state.identity.id}
                    }
                    leadAimPoint(muzzleGroup.getWorldPosition(_muzzlePos), aiShot, attackWeapon, combat.rangedTarget)
                }
                if (inAttacking && combat.rangedTarget && attackWeapon.breathKind === undefined) {
                    alignRangedPose(model, muzzleGroup, attackWeapon, combat.rangedTarget, aiShot ? undefined : combat.attackCharge,
                        entity.state.animation.params.attackTotalProgress ?? 0, entity.state.animation.params.handedness === 'left')
                }
                muzzleGroup.getWorldPosition(_muzzlePos)
                if (aiShot && combat.rangedTarget) leadAimPoint(_muzzlePos, aiShot, attackWeapon, combat.rangedTarget)
                entity.state.combat.muzzleX = _muzzlePos.x
                entity.state.combat.muzzleY = _muzzlePos.y
                entity.state.combat.muzzleZ = _muzzlePos.z
            }
        }
    }

    const lastBurstKeys = new WeakMap<CharacterEntity, string>()
    const prevDualWindows = new WeakMap<CharacterEntity, {main: boolean; off: boolean}>()
    const forget = (entity: CharacterEntity): void => {
        lastBurstKeys.delete(entity)
        prevDualWindows.delete(entity)
    }
    const updatePose = (entity: CharacterEntity, dt: number, aiCtx: AIContext | undefined): void => {
        const model = appearanceModels.get(entity.state.identity.id)
        const sys = appearanceSystems.get(entity.state.identity.id)
        if (!model || !sys) return
        const state = entity.stateMachine.currentState
        const segment = isAttackState(state) ? entity.state.combat.activeSegment : undefined
        registry.processing.prepare(entity, model)
        const animResult = advanceAnimation(entity, dt, model, sys, segment)
        updateFacingAndMounts(entity, dt, model, aiCtx, segment !== undefined, animResult)

        /* 刀光/打击/施法特效：按武器实例与招式配置解析，支持任意多槽位（双持/龙爪/翼刃/狼爪等） */
        const trail = weaponTrails.get(entity.state.identity.id)
        const vfx = attackVfx.get(entity.state.identity.id)
        const combat = entity.state.combat
        const activeWeapon = combat.activeWeapon ?? combat.weapon
        model.syncThrownWeapon?.(activeWeapon, animResult.phaseName)
        const effect = resolveAttackEffect(activeWeapon, segment?.attackEffect)
        if (trail) {
            const dualWield = segment !== undefined && holdModeOf(entity) === 'dual_wield' && activeWeapon.type === 'melee'
            if (dualWield) {
                // 双持按各自 hitbox 窗口独立驱动主/副手刀光，彻底消除错位抢跑或提前熄灭。
                const mainWin = hitWindows.mainhandActive(entity)
                const offWin = hitWindows.offhandActive(entity)
                trail.updateSlots(dt, collectTrailSlots(model, segment, hitWindows.anyHitWindow(entity), offWin, effect, mainWin))
            } else {
                const offActive = segment !== undefined && hitWindows.offhandActive(entity)
                trail.updateSlots(dt, collectTrailSlots(model, segment, animResult.trailActive, offActive, effect))
            }
        }
        if (vfx) {
            const phaseName = animResult.phaseName
            const charging = segment !== undefined && (
                combat.attackHolding
                || ((effect.kind === 'cast' || effect.kind === 'breath') && (phaseName === 'draw' || phaseName === 'aim' || phaseName === 'windup'))
            )
            const bodyAnchor = model.jointGroups.get('spine') ?? model.jointGroups.get('body') ?? model.group
            const castAnchor = (effect.kind === 'breath' || effect.kind === 'cast') && activeWeapon.type === 'ranged'
                ? launchAnchor(model, activeWeapon) ?? bodyAnchor
                : bodyAnchor
            const progress = combat.attackCharge > 0 ? combat.attackCharge : animResult.phaseProgress
            vfx.updateCharge(dt, castAnchor, charging, progress, effect)

            // 配置命中反馈的武器只在实际接触时爆发，避免挥空、收招重复发射。
            const contactOnly = activeWeapon.type === 'melee' && activeWeapon.hitstop !== undefined
            const dualWieldVfx = segment !== undefined && holdModeOf(entity) === 'dual_wield' && activeWeapon.type === 'melee'
            if (!contactOnly && dualWieldVfx && (effect.kind === 'blunt' || effect.kind === 'shock')) {
                const mainWin = hitWindows.mainhandActive(entity)
                const offWin = hitWindows.offhandActive(entity)
                const prev = prevDualWindows.get(entity) ?? {main: false, off: false}
                if (prev.main && !mainWin) {
                    const anchor = model.weaponTip ?? model.jointGroups.get('rightHandPivot') ?? model.group
                    anchor.getWorldPosition(_vfxBurstPos)
                    vfx.emitBurst(_vfxBurstPos, effect, effect.kind === 'blunt')
                }
                if (prev.off && !offWin) {
                    const anchor = model.offhandWeaponTip ?? model.jointGroups.get('leftHandPivot') ?? model.group
                    anchor.getWorldPosition(_vfxBurstPos)
                    vfx.emitBurst(_vfxBurstPos, effect, effect.kind === 'blunt')
                }
                prev.main = mainWin
                prev.off = offWin
                prevDualWindows.set(entity, prev)
                lastBurstKeys.delete(entity)
            } else {
                prevDualWindows.delete(entity)
                const triggerKey = !contactOnly && effect.kind !== 'breath' && segment && (
                    phaseName === 'release'
                    || ((effect.kind === 'blunt' || effect.kind === 'shock') && phaseName === 'recovery')
                ) ? `${segment.id}:${phaseName}:${animResult.phaseIndex}` : ''
                if (triggerKey && lastBurstKeys.get(entity) !== triggerKey) {
                    lastBurstKeys.set(entity, triggerKey)
                    const burstAnchor = (effect.kind === 'cast' || effect.kind === 'breath')
                        ? castAnchor
                        : (model.weaponTip ?? model.jointGroups.get('rightHandPivot') ?? model.group)
                    if (burstAnchor) {
                        burstAnchor.getWorldPosition(_vfxBurstPos)
                        const isShield = activeWeapon.mesh.id.startsWith('shield_')
                        if (isShield && model.weaponGroup) {
                            model.weaponGroup.getWorldQuaternion(_vfxBurstQuat)
                            vfx.emitBurst(_vfxBurstPos, effect, false, 1, _vfxBurstQuat)
                        } else {
                            vfx.emitBurst(_vfxBurstPos, effect, effect.kind === 'blunt')
                        }
                    }
                } else if (!segment) {
                    lastBurstKeys.delete(entity)
                }
            }
            vfx.updateBursts(dt)
        }

        /* 角色调试可视化：各分类开关由角色调试视图内部门控，
         * 几何与判定同源（攻击 / 受击 / 检测 / 视线） */
        const bPos = entity.body.translation()
        const yaw = facingAngles.get(entity.state.identity.id) ?? 0
        view.syncCharacterDebug(entity, bPos.x, bPos.y, bPos.z, yaw, false)
    }

    return {
        updatePose,
        forget,
    }
}
