import type {RangedWeaponConfig} from '../../../../character/weapon/ranged_weapon.ts'
import {launchPitch} from '../../projectile/trajectory.ts'
import {yawDelta} from '../../../../character/yaw.ts'
import {inTargetVolume} from '../../../../character/lock_point.ts'
import type {CharacterEntity} from '../../../../character/types.ts'
import type {AIContext, AISetInput} from '../types.ts'
import {AIM_ALIGN_HALF_ANGLE, MAX_AIM_LEAD_TIME} from '../constants.ts'
import {PROJECTILE_RADIUS} from '../../projectile/constants.ts'
import {formCenterOffsetY, formEyeHeight} from '../../body_form/common/geometry.ts'


/** 远程开火路径从发射者眼高直达目标中心，遮挡时禁止瞄准或发起攻击。 */
export const hasClearCombatShot = (ctx: AIContext, character: CharacterEntity, target: CharacterEntity, radius = character.state.combat.weapon.detectionRange): boolean => {
    const from = character.body.translation()
    const to = target.body.translation()
    const dx = to.x - from.x
    const dz = to.z - from.z
    if (!inTargetVolume(dx * dx + dz * dz, to.y - from.y, radius)) return false
    const los = ctx.losChecker
    if (los === null) return true
    los.collectBlockers()
    return los.hasLOSPrepared(
        from.x, from.y + formEyeHeight(character.state.config), from.z,
        to.x, to.y, to.z,
        target.mesh, character.mesh,
    )
}

/**
 * 目标方位与角色朝向的夹角（rad，0 = 正对目标）。
 * `getFacingAngle` 未注入（单元测试等）或与目标重合时返回 0，视为已对准。
 */
export const facingAngleTo = (
    ctx: AIContext,
    character: CharacterEntity,
    target: CharacterEntity,
): number => {
    const facing = ctx.getFacingAngle?.()
    if (facing === undefined) return 0
    const pos = character.body.translation()
    const tp = target.body.translation()
    const dx = tp.x - pos.x
    const dz = tp.z - pos.z
    if (Math.hypot(dx, dz) < 0.001) return 0
    const diff = yawDelta(Math.atan2(dx, dz), facing)
    return Math.abs(diff)
}

/**
 * 是否已瞄准目标（远程出招前的转向/瞄准门控）：
 * 超出 `AIM_ALIGN_HALF_ANGLE` 说明尚未转身到位，应先转向再开火，避免弹道背身飞离。
 */
export const isAimingAtTarget = (
    ctx: AIContext,
    character: CharacterEntity,
    target: CharacterEntity,
): boolean => facingAngleTo(ctx, character, target) <= AIM_ALIGN_HALF_ANGLE

/**
 * 远程 AI 弹道瞄准方向（含目标移动提前量，写入 out 的 x/z，水平单位向量）。
 *
 * 弹道不再取武器骨骼实际朝向：各武器释放帧的枪口 / 弓臂相对身体朝向存在固定姿态偏差
 *（实测长弓约 6°），且角色转身尚未到位时会进一步放大，直接按枪口发射会系统性地打偏。
 * 这里按「目标当前位置 + 目标水平速度 × 弹丸飞行时间」求提前量，飞行时间用弹丸水平速度
 *（`projectileSpeed × cos(throwAngle)`）估算，并受 `MAX_AIM_LEAD_TIME` 上限保护。
 * 目标与射手重合 / 速度无效时退化为朝目标当前位置。
 */
export const leadAimDirection = (
    character: CharacterEntity,
    target: CharacterEntity,
    projectileSpeed: number,
    throwAngle: number,
    out: {x: number; z: number},
): void => {
    const pos = character.body.translation()
    const tp = target.body.translation()
    let dx = tp.x - pos.x
    let dz = tp.z - pos.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.001) {
        out.x = 0
        out.z = 1
        return
    }
    const hSpeed = projectileSpeed * Math.cos(throwAngle)
    if (hSpeed > 0.001) {
        const leadTime = Math.min(dist / hSpeed, MAX_AIM_LEAD_TIME)
        const tv = target.body.linvel()
        dx += tv.x * leadTime
        dz += tv.z * leadTime
    }
    const len = Math.hypot(dx, dz)
    if (len < 0.001) {
        out.x = 0
        out.z = 1
        return
    }
    out.x = dx / len
    out.z = dz / len
}

/** 以实际挂点为起点，按弹道飞行时间迭代预测目标水平位移。AI 不使用玩家蓄力倍率。 */
export const leadAimPoint = (
    origin: {x: number, y: number, z: number}, target: CharacterEntity, weapon: RangedWeaponConfig,
    out: {x: number, y: number, z: number},
): void => {
    const pos = target.body.translation()
    const velocity = target.body.linvel()
    out.x = pos.x
    // 枪口低于目标脚底时，向躯干上部预留弹丸半径，避免中心射线越过台沿而弹体被截住。
    const halfHeight = formCenterOffsetY(target.state.config)
    const rise = Math.max(0, pos.y - halfHeight - origin.y)
    out.y = pos.y + Math.min(rise, PROJECTILE_RADIUS, halfHeight)
    out.z = pos.z
    if (Math.hypot(velocity.x, velocity.z) < 0.001) return
    for (let i = 0; i < 3; i++) {
        const distance = Math.hypot(out.x - origin.x, out.z - origin.z)
        const pitch = launchPitch(weapon, distance, out.y - origin.y)
        const speed = weapon.projectileSpeed * Math.cos(pitch)
        if (speed < 0.001) break
        const time = Math.min(distance / speed, MAX_AIM_LEAD_TIME)
        out.x = pos.x + velocity.x * time
        out.z = pos.z + velocity.z * time
    }
}

/** 回身射击流程结果：`aiming` = 正在站定转身，`firing` = 已对准并开火 */
export const AIM_FIRE_RESULTS = ['aiming', 'firing'] as const
export type AimFireResult = typeof AIM_FIRE_RESULTS[number]

/**
 * 远程「回身射击」完整流程（寻找目标由调用方完成）：**站定 → 转向目标 → 攻击**。
 * - 进入即置 `ctx.combatAimActive = true`，由 `world.ts` 把朝向锁到目标（移动阶段不锁，逃跑时面朝移动方向）；
 * - 未对准：站定（移动输入 0）并继续转身，返回 `aiming`；
 * - 已对准：原地开火（移动输入 0 + attack），返回 `firing`。
 * 调用方需先确认武器在射程内且起手就绪（冷却）；调用后应停止再输出移动输入（否则会边跑边瞄）。
 */
export const aimAndFireAt = (
    ctx: AIContext,
    character: CharacterEntity,
    target: CharacterEntity,
    setInput: AISetInput,
): AimFireResult => {
    ctx.combatAimActive = true
    const weapon = character.state.combat.weapon
    if (!hasClearCombatShot(ctx, character, target, weapon.type === 'ranged' ? weapon.range : weapon.detectionRange)) {
        setInput(0, 0, false)
        return 'aiming'
    }
    const pos = character.body.translation()
    const tp = target.body.translation()
    const dx = tp.x - pos.x
    const dz = tp.z - pos.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.001 || !isAimingAtTarget(ctx, character, target)) {
        setInput(0, 0, false)
        return 'aiming'
    }
    setInput(0, 0, true, dx / dist, dz / dist)
    return 'firing'
}
