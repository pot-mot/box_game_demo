import RAPIER from '@dimforge/rapier3d-compat'
import {Box3, Ray, Vector3, type Scene} from 'three'
import type {CharacterEntity} from '../../../character/types.ts'
import type {WorldDamageTargetProvider} from '../../../character/combat/world_targets.ts'
import {applyDamage, isDamageImmune} from '../../../character/combat/damage.ts'
import {segmentIntersectsHurt} from '../../../character/combat/shapes.ts'
import {chargeDamageScale} from '../../../character/weapon/charge_tuning.ts'
import type {BreathKind, RangedWeaponConfig} from '../../../character/weapon/ranged_weapon.ts'
import {isBlockingGeometry, collisionCategoryOf} from '../../../physics/collision_category.ts'
import type {SharedWorld} from '../../../physics/world.ts'
import {FIRE_SLOPE} from '../../../character/weapon/breath_module.ts'
import {createBreathVisual, type ArcLink} from '../combat_vfx/breath.ts'

interface Channel {
    visual: ReturnType<typeof createBreathVisual>
    owner: CharacterEntity
    weapon: RangedWeaponConfig
    kind: BreathKind
    progress: number
    tick: number
    pending: boolean
    enabled: boolean
}

/** 在所有角色更新完姿态后结算。按释放进度切分整段伤害，不以渲染帧数决定伤害。 */
export const createBreathSystem = (shared: SharedWorld, scene: Scene, worldTargets?: WorldDamageTargetProvider,
    shieldOwner?: (handle: number) => number | undefined) => {
    const channels = new Map<number, Channel>()
    const idle: Channel['visual'][] = []
    const start = (owner: CharacterEntity, weapon: RangedWeaponConfig, kind: BreathKind, progress: number, enabled = true) => {
        const id = owner.state.identity.id
        let channel = channels.get(id)
        if (!channel) {
            channel = {owner, weapon, kind, progress, tick: -1, enabled, pending: true, visual: idle.pop() ?? createBreathVisual(scene)}
            channels.set(id, channel)
        }
        channel.progress = progress
        channel.pending = true
        channel.enabled = enabled
    }
    const stop = (id: number) => {
        const channel = channels.get(id)
        if (!channel) return
        channels.delete(id)
        channel.visual.hide()
        idle.push(channel.visual)
    }
    const origin = new Vector3(), direction = new Vector3(), end = new Vector3()
    const offset = new Vector3(), toward = new Vector3()
    const ray = new RAPIER.Ray(origin, direction)
    const box = new Box3(), worldRay = new Ray(origin, direction)
    const links: ArcLink[] = []
    let ownerId = 0
    const blocks = (c: RAPIER.Collider) => {
        const groups = c.collisionGroups()
        return isBlockingGeometry(groups) && collisionCategoryOf(groups) !== 'area' && shieldOwner?.(c.handle) !== ownerId
    }
    const reach = (from: Vector3, dir: Vector3, range: number) => {
        ray.origin = from
        ray.dir = dir
        return shared.world.castRay(ray, range, true, undefined, undefined, undefined, undefined, blocks)?.timeOfImpact ?? range
    }
    const update = (characters: readonly CharacterEntity[]) => {
        for (const [id, channel] of channels) {
            if (!channel.pending) {
                stop(id)
                continue
            }
            channel.pending = false
            const {owner, weapon, kind, progress} = channel
            const combat = owner.state.combat
            if (!channel.enabled) {
                channel.visual.hide()
                continue
            }
            ownerId = id
            origin.set(combat.muzzleX, combat.muzzleY, combat.muzzleZ)
            const yaw = Math.atan2(combat.attackDirX, combat.attackDirZ)
            const pitch = combat.breathPitch
            direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
            let length = reach(origin, direction, weapon.range)
            end.copy(origin).addScaledVector(direction, length)
            const pulses = weapon.breathPulses ?? 1
            const tick = Math.min(pulses - 1, Math.floor(progress * pulses))
            const pulse = tick !== channel.tick
            channel.tick = tick
            if (!pulse && kind === 'fireball') {
                channel.visual.show(kind, origin, direction, length, progress)
                continue
            }
            const multiplier = weapon.charge && owner.state.identity.isPlayer ? chargeDamageScale(weapon.charge, combat.attackCharge) : 1
            const amount = (weapon.damage + combat.attackBonus[weapon.damageType]) * multiplier / pulses
            const damage = (target: CharacterEntity, scale: number, dir: Vector3) => {
                if (!pulse || isDamageImmune(target.state.combat)) return
                const dealt = amount * scale
                applyDamage(target.state.combat, {
                    sourceId: id, targetId: target.state.identity.id, damageType: weapon.damageType,
                    baseAmount: dealt, finalAmount: dealt, skillId: weapon.id,
                    impact: tick === 0 ? 'medium' : 'light',
                    poiseDamage: (combat.activeSegment?.poiseDamage ?? 0) / pulses, dirX: dir.x, dirZ: dir.z,
                })
            }
            links.length = 0
            const candidates: {target: CharacterEntity, distance: number}[] = []
            for (const target of characters) {
                if (target === owner || target.state.combat.isDead ||
                    !combat.attackTendency(combat.faction, target.state.combat.faction)) continue
                const point = target.body.translation()
                offset.subVectors(point, origin)
                const distance = offset.dot(direction)
                if (distance < 0 || distance > length) continue
                const separation = offset.lengthSq() - distance * distance
                const inside = target.state.hurtBlocks?.some(block =>
                    segmentIntersectsHurt(origin.x, origin.y, origin.z, end.x, end.y, end.z, block))
                if (!inside && separation > (kind === 'fireball' ? 0.15 + distance * FIRE_SLOPE : 0.16) ** 2) continue
                if (kind === 'fireball' && reach(origin, toward.copy(offset).normalize(), offset.length()) < offset.length()) continue
                candidates.push({target, distance})
            }
            candidates.sort((a, b) => a.distance - b.distance)
            const limit = kind === 'fireball' ? candidates.length : 1 + (weapon.pierceCount ?? 0)
            for (const {target} of candidates.slice(0, limit)) damage(target, 1, direction)
            if (kind === 'laser' && candidates.length >= limit) length = candidates[limit - 1].distance
            if (kind === 'lightning' && candidates.length) {
                const first = candidates[0]
                length = first.distance
                const from = end.copy(origin).addScaledVector(direction, length)
                const branches = []
                for (const target of characters) {
                    if (target === owner || target === first.target || target.state.combat.isDead ||
                        !combat.attackTendency(combat.faction, target.state.combat.faction)) continue
                    const to = new Vector3().copy(target.body.translation())
                    const distance = from.distanceTo(to)
                    if (distance > (weapon.chainRadius ?? 0)) continue
                    toward.subVectors(to, from).normalize()
                    if (reach(from, toward, distance) >= distance) branches.push({target, to, distance})
                }
                branches.sort((a, b) => a.distance - b.distance)
                for (const {target, to} of branches.slice(0, weapon.chainCount)) {
                    links.push({from, to})
                    damage(target, (weapon.chainFalloff ?? 1) ** links.length, toward.subVectors(to, from).normalize())
                }
            }
            if (pulse && worldTargets) {
                for (const item of worldTargets()) {
                    if (item.dead) continue
                    box.min.set(item.x - item.hx, item.y - item.hy, item.z - item.hz)
                    box.max.set(item.x + item.hx, item.y + item.hy, item.z + item.hz)
                    if (worldRay.intersectBox(box, offset) && offset.distanceTo(origin) <= length + 0.001)
                        item.onAttacked('ranged', weapon.damageType, amount, direction.x, direction.z)
                }
            }
            channel.visual.show(kind, origin, direction, length, progress, links)
        }
    }
    const clear = () => {
        for (const channel of channels.values()) channel.visual.dispose()
        for (const visual of idle) visual.dispose()
        idle.length = 0
        channels.clear()
    }
    return {start, stop, update, clear}
}
