import {v3Set, v3Length, type RapVector3} from '../../../../../physics/rapier_utils.ts'
import type {CombatStateHandler} from '../types.ts'
import {hasClearCombatShot} from '../aim.ts'
import {canStartAttack} from '../../../../../character/combat/attack_runtime.ts'
import {COMBAT_LOSE_RANGE_FACTOR, COMBAT_SHOT_INTERVAL} from '../../constants.ts'
import {aimAndFireAt} from '../aim.ts'

const _dir: RapVector3 = {x: 0, y: 0, z: 0}

export const volleyHandler: CombatStateHandler = {
    enter: (ctx, _character) => {
        ctx.combatStrafeDir = Math.random() < 0.5 ? 1 : -1
        ctx.combatStrafeTimer = 1.5
    },
    update: (_dt, ctx, character, allCharacters, setInput) => {
        const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
        if (!target || target.state.combat.isDead) { setInput(0, 0, false); return }

        const pos = character.body.translation()
        const tp = target.body.translation()
        v3Set(_dir, tp.x - pos.x, 0, tp.z - pos.z)
        const dist = v3Length(_dir)

        const weapon = character.state.combat.weapon
        if (weapon.type !== 'ranged') { setInput(0, 0, false); return }

        if (dist < 0.01) { setInput(0, 0, false); return }
        const len = dist
        const adx = _dir.x / len
        const adz = _dir.z / len

        ctx.combatStrafeTimer -= _dt
        if (ctx.combatStrafeTimer <= 0) {
            ctx.combatStrafeDir *= -1
            ctx.combatStrafeTimer = 1.5
        }

        const canStart = canStartAttack(character.state.combat, {dx: adx, dz: adz, holdDuration: 0, attackKey: 'light'})
        const strafeX = -adz * ctx.combatStrafeDir
        const strafeZ = adx * ctx.combatStrafeDir
        if (character.state.combat.attackActive) {
            /* 环形射击身份：攻击动作期间保持横向绕走，朝向锁到目标 */
            ctx.combatAimActive = true
            setInput(strafeX * 0.7 + adx * 0.15, strafeZ * 0.7 + adz * 0.15, false)
        } else if (canStart && ctx.combatShotTimer <= 0) {
            /* 节流到点：站定转身瞄准 → 开火；其余时间继续环形走位 */
            if (aimAndFireAt(ctx, character, target, setInput) === 'firing') {
                ctx.combatShotTimer = COMBAT_SHOT_INTERVAL
            }
        } else {
            setInput(strafeX * 0.7 + adx * 0.15, strafeZ * 0.7 + adz * 0.15, false)
        }

        let nearestId = target.state.identity.id
        let nearestDist = dist
        for (const other of allCharacters) {
            if (other.state.identity.id === character.state.identity.id || other.state.combat.isDead) continue
            if (!character.state.combat.attackTendency(character.state.combat.faction, other.state.combat.faction)) continue
            const ox = other.body.translation().x - pos.x
            const oz = other.body.translation().z - pos.z
            const od = Math.hypot(ox, oz)
            if (od < weapon.detectionRange && od < nearestDist * 0.6 && hasClearCombatShot(ctx, character, other)) {
                nearestDist = od
                nearestId = other.state.identity.id
            }
        }
        if (nearestId !== target.state.identity.id) {
            ctx.combatTargetId = nearestId
            const seen = allCharacters.find(other => other.state.identity.id === nearestId)?.body.translation()
            if (seen !== undefined) {
                character.state.ai.lastSeenTarget.x = seen.x
                character.state.ai.lastSeenTarget.y = seen.y
                character.state.ai.lastSeenTarget.z = seen.z
                ctx.combatTargetVisible = true
            }
        }
    },
    exit: () => {},
    transitions: [
        {
            /* 扫射超时 → 变招追逐 */
            to: 'chase',
            guard: (ctx) => {
                const timeout = ctx.combatConfig.volleyTimeout
                if (timeout <= 0) return false
                return ctx.combatStateTime >= timeout
            },
        },
        {
            /* cowardly 策略：扫射时敌人靠近就逃 */
            to: 'flee',
            guard: (ctx, character, allCharacters) => {
                if (ctx.combatStrategy !== 'cowardly') return false
                if (ctx.combatBurstAttackCount >= ctx.combatConfig.attackBurstCount) return false
                const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
                if (!target || target.state.combat.isDead) return false
                const pos = character.body.translation()
                const tp = target.body.translation()
                const weapon = character.state.combat.weapon
                if (weapon.type !== 'ranged') return false
                return Math.hypot(tp.x - pos.x, tp.z - pos.z) < weapon.retreatRange
            },
        },
        {
            to: 'approach',
            guard: (ctx, character, allCharacters) => {
                const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
                if (!target || target.state.combat.isDead) return false
                const pos = character.body.translation()
                const tp = target.body.translation()
                v3Set(_dir, tp.x - pos.x, 0, tp.z - pos.z)
                const weapon = character.state.combat.weapon
                if (weapon.type !== 'ranged') return false
                return v3Length(_dir) > weapon.idealRange * 1.3
            },
        },
        {
            to: 'kite',
            guard: (ctx, character, allCharacters) => {
                const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
                if (!target || target.state.combat.isDead) return false
                const pos = character.body.translation()
                const tp = target.body.translation()
                v3Set(_dir, tp.x - pos.x, 0, tp.z - pos.z)
                const weapon = character.state.combat.weapon
                if (weapon.type !== 'ranged') return false
                return v3Length(_dir) < weapon.retreatRange
            },
        },
        {
            to: 'inactive',
            guard: (ctx, character, allCharacters) => {
                const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
                if (!target || target.state.combat.isDead) return true
                const pos = character.body.translation()
                const tp = target.body.translation()
                v3Set(_dir, tp.x - pos.x, 0, tp.z - pos.z)
                const detRange = character.state.combat.weapon.detectionRange
                return v3Length(_dir) >= detRange * COMBAT_LOSE_RANGE_FACTOR
            },
        },
    ],
}
