import {createBreathSystem} from './breath.ts'
import {launchPitch} from '../projectile/trajectory.ts'
import type {Scene} from 'three'
import {v3Set, type RapVector3} from '../../../physics/rapier_utils.ts'
import type {SharedWorld} from '../../../physics/world.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {SkillExecutor, ExecutorContext} from '../../../character/combat/executor.ts'
import type {CombatComponent} from '../../../character/combat/types.ts'
import type {WorldDamageTarget} from '../../../character/combat/world_targets.ts'
import {phaseDurationOf, resolvePhases} from '../../../character/combat/attack_phases.ts'
import {RANGED_DEFAULT_IMPACT, RANGED_DEFAULT_POISE_DAMAGE} from '../../../character/weapon/ranged_attacks.ts'
import {createProjectileSystem} from '../projectile/system.ts'
import type {ProjectileSystem} from '../projectile/types.ts'

/**
 * 远程开火控制层 —— 只负责「何时开火、朝哪个方向、几发散布」，
 * 弹丸的物理 / 生命期 / 命中 / 爆炸 / 视觉 / 特效全部委托给
 * `entity/character/projectile` 分包（`createProjectileSystem`）。
 *
 * 吐息每步提交持续判定，普通远程开火时机 = `release` 阶段开始的那一帧（先拉弓 / 举枪，释放帧才出弹，每段只发射一次）；
 * 玩家从释放帧的实际挂点瞄向准星或锁定点，AI 保持提前量，吐息独立求解。
 * 没有三维落点时按水平瞄准方向或段起手方向发射。
 */

/** 当前段阶段名（无段/阶段用尽时 undefined；开火门控用） */
const activePhaseName = (combat: CombatComponent): string | undefined => {
    const segment = combat.activeSegment
    if (segment === undefined) return undefined
    const phases = resolvePhases(segment.phases)
    return combat.phaseIndex < phases.length ? phases[combat.phaseIndex].name : undefined
}

const _tmpVec: RapVector3 = {x: 0, y: 0, z: 0}
const _origin: RapVector3 = {x: 0, y: 0, z: 0}

export const createRangedExecutor = (
    shared: SharedWorld,
    scene: Scene,
    getWorldTargets?: () => readonly WorldDamageTarget[],
    getShieldOwner?: (colliderHandle: number) => number | undefined,
    canRelease?: (entity: CharacterEntity, origin: RapVector3 | undefined) => boolean,
): SkillExecutor & {
    updateBullets: (dt: number, allCharacters: readonly CharacterEntity[]) => void
    getBulletCount: () => number
    clear: () => void
    shiftOrigin: (dx: number, dz: number) => void
    visitFlights: ProjectileSystem['visitFlights']
} => {
    const projectiles = createProjectileSystem(shared, scene, getWorldTargets, getShieldOwner)
    const breath = createBreathSystem(shared, scene, getWorldTargets, getShieldOwner)
    const firedThisAttack = new Set<number>()
    const attackDirections = new Map<number, {dx: number; dz: number}>()

    const start = (
        _combat: CombatComponent,
        entity: CharacterEntity,
        direction: RapVector3,
        _ctx: ExecutorContext,
    ): void => {
        firedThisAttack.delete(entity.state.identity.id)
        attackDirections.set(entity.state.identity.id, {dx: direction.x, dz: direction.z})
    }

    const update = (
        _dt: number,
        combat: CombatComponent,
        entity: CharacterEntity,
        _ctx: ExecutorContext,
    ): void => {
        const segment = combat.activeSegment
        const weapon = segment !== undefined && combat.attackWeapons?.has(segment.id) === true
            ? (combat.activeWeapon ?? combat.weapon)
            : combat.weapon
        if (weapon.type !== 'ranged') return

        if (!segment || combat.attackHolding || activePhaseName(combat) !== 'release') return
        if (weapon.breathKind) {
            v3Set(_origin, combat.muzzleX, combat.muzzleY, combat.muzzleZ)
            const enabled = canRelease?.(entity, _origin) ?? true
            const phase = resolvePhases(segment.phases)[combat.phaseIndex]
            const duration = phaseDurationOf(phase, segment.duration, segment.recovery)
            breath.start(entity, weapon, weapon.breathKind, Math.min(1, combat.phaseTimer / duration), enabled)
            return
        }
        if (firedThisAttack.has(entity.state.identity.id)) return
        firedThisAttack.add(entity.state.identity.id)

        const dir = attackDirections.get(entity.state.identity.id)
        const aimReady = Math.hypot(combat.attackDirX, combat.attackDirZ) > 0.001
        /* 无三维落点时沿用输入方向。 */
        const ndx = aimReady ? combat.attackDirX : (dir?.dx ?? 0)
        const ndz = aimReady ? combat.attackDirZ : (dir?.dz ?? 1)
        const dirLen = Math.hypot(ndx, ndz)
        let fixedDx = dirLen < 0.001 ? 0 : ndx / dirLen
        let fixedDz = dirLen < 0.001 ? 1 : ndz / dirLen

        let throwAngle = weapon.throwAngle ?? 0
        const spreadCount = weapon.spreadCount ?? 1
        /* 玩家蓄力：把蓄力值交给弹丸系统按武器 charge 曲线缩放速度/伤害/生命期；AI 不蓄力 */
        const chargeProp = entity.state.identity.isPlayer ? {charge: combat.attackCharge} : {}
        /* 弹丸冲击力 / 削韧取自当前开火段（缺省沿用远程默认值） */
        const impact = combat.activeSegment?.impact ?? RANGED_DEFAULT_IMPACT
        const poiseDamage = combat.activeSegment?.poiseDamage ?? RANGED_DEFAULT_POISE_DAMAGE
        /* 武器挂点世界坐标（口部吐息 / 枪口）：有效时从挂点发射，否则回退身体中心 */
        const muzzlePositioned = Math.abs(combat.muzzleX) + Math.abs(combat.muzzleY) + Math.abs(combat.muzzleZ) > 1e-6
        if (muzzlePositioned) v3Set(_origin, combat.muzzleX, combat.muzzleY, combat.muzzleZ)
        const origin = muzzlePositioned ? _origin : undefined
        const target = combat.rangedTarget
        if (target && origin) {
            const dx = target.x - origin.x, dz = target.z - origin.z
            const distance = Math.hypot(dx, dz)
            if (distance > 0) {
                fixedDx = dx / distance
                fixedDz = dz / distance
            }
            throwAngle = launchPitch(weapon, distance, target.y - origin.y, chargeProp.charge)
        }
        if (canRelease !== undefined && !canRelease(entity, origin)) return

        if (spreadCount > 1) {
            const halfSpread = (weapon.spreadAngle ?? 0) / 2
            for (let i = 0; i < spreadCount; i++) {
                const offset = -halfSpread + (i / (spreadCount - 1)) * halfSpread * 2
                const cosOff = Math.cos(offset)
                const sinOff = Math.sin(offset)
                const px = fixedDx * cosOff - fixedDz * sinOff
                const pz = fixedDx * sinOff + fixedDz * cosOff
                v3Set(_tmpVec, px, 0, pz)
                projectiles.spawn({owner: entity, direction: _tmpVec, weapon, throwAngle, impact, poiseDamage, ...(origin !== undefined ? {origin} : {}), ...chargeProp})
            }
        } else {
            v3Set(_tmpVec, fixedDx, 0, fixedDz)
            projectiles.spawn({owner: entity, direction: _tmpVec, weapon, throwAngle, impact, poiseDamage, ...(origin !== undefined ? {origin} : {}), ...chargeProp})
        }
    }

    const end = (
        _combat: CombatComponent,
        entity: CharacterEntity,
        _ctx: ExecutorContext,
    ): void => {
        breath.stop(entity.state.identity.id)
        attackDirections.delete(entity.state.identity.id)
        firedThisAttack.delete(entity.state.identity.id)
    }

    return {
        type: 'ranged',
        start,
        update,
        end,
        updateBullets: (dt, allCharacters) => { projectiles.update(dt, allCharacters); breath.update(allCharacters) },
        getBulletCount: () => projectiles.count(),
        clear: () => { projectiles.clear(); breath.clear() },
        shiftOrigin: projectiles.shiftOrigin,
        visitFlights: projectiles.visitFlights,
    }
}
