import {v3Set, v3Length, type RapVector3} from '../../../../../physics/rapier_utils.ts'
import type {CombatStateHandler} from '../types.ts'
import {canStartAttack} from '../../../../../character/combat/attack_runtime.ts'
import {MELEE_FALLBACK_DETECT_RANGE} from '../../../combat/constants.ts'
import {COMBAT_LOSE_RANGE_FACTOR, COMBAT_SHOT_INTERVAL, KITE_PROGRESS_EPS, KITE_RETREAT_WINDOW} from '../../constants.ts'
import {isAimingAtTarget} from '../aim.ts'

const _dir: RapVector3 = {x: 0, y: 0, z: 0}

/** 本次风筝是否已有有效后撤进展（从最近接近点拉开 ≥ KITE_PROGRESS_EPS）；未采样时按无进展处理 */
const hasKiteProgress = (ctx: {readonly combatKiteMinDist: number}, dist: number): boolean =>
    ctx.combatKiteMinDist >= 0 && dist - ctx.combatKiteMinDist >= KITE_PROGRESS_EPS

export const kiteHandler: CombatStateHandler = {
    enter: (ctx) => {
        /* 进入风筝时重置最近距离采样：超时判定据此区分「正在拉开」与「被咬住 / 被堵」 */
        ctx.combatKiteMinDist = -1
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
        /* 逐帧记录最近接近距离（enter 拿不到目标列表）：进度判定用 */
        if (ctx.combatKiteMinDist < 0 || dist < ctx.combatKiteMinDist) ctx.combatKiteMinDist = dist
        const len = dist
        const adx = _dir.x / len
        const adz = _dir.z / len

        const canStart = canStartAttack(character.state.combat, {dx: adx, dz: adz, holdDuration: 0, attackKey: 'light'})
        if (character.state.combat.attackActive) {
            /* 射击动作期间继续后撤（边退边射）：远程攻击动作长于开火节流，
             * 若此处站定会让开火动作占满整个风筝周期、AI 原地不动。
             * 朝向由 world 锁到目标；动作结束后至少保留 KITE_RETREAT_WINDOW 的整速后撤窗口。 */
            ctx.combatAimActive = true
            ctx.combatShotTimer = Math.max(ctx.combatShotTimer, KITE_RETREAT_WINDOW)
            /* 跑步输入在 attacking 内被忽略、动作结束立即生效：保证后撤窗口是真正的整速后撤 */
            setInput(-adx, -adz, false, undefined, undefined, undefined, true)
            return
        }
        if (canStart && ctx.combatShotTimer <= 0 && dist <= weapon.range) {
            /* 回身射击：边后撤边转身，未对准不站定；对准后沿后撤方向开火 */
            ctx.combatAimActive = true
            if (!isAimingAtTarget(ctx, character, target)) {
                setInput(-adx, -adz, false)
                return
            }
            setInput(-adx, -adz, true, adx, adz)
            ctx.combatShotTimer = COMBAT_SHOT_INTERVAL
            return
        }
        /* 纯后撤相位：面朝移动方向（远离目标），跑步拉开距离 */
        setInput(-adx, -adz, false, undefined, undefined, undefined, true)
    },
    exit: () => {},
    transitions: [
        {
            /* 后撤超时且未拉开距离 → 目标在射程内则回头硬打（无法风筝时不再空耗） */
            to: 'attack',
            guard: (ctx, character, allCharacters) => {
                const timeout = ctx.combatConfig.kiteTimeout
                if (timeout <= 0) return false
                if (ctx.combatStateTime < timeout) return false
                const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
                if (!target || target.state.combat.isDead) return false
                const pos = character.body.translation()
                const tp = target.body.translation()
                v3Set(_dir, tp.x - pos.x, 0, tp.z - pos.z)
                const dist = v3Length(_dir)
                /* 仍在有效拉开距离：保持风筝，不按时间打断 */
                if (hasKiteProgress(ctx, dist)) return false
                const weapon = character.state.combat.weapon
                if (weapon.type === 'melee' && ctx.attackDetectChecker) {
                    return ctx.attackDetectChecker(character, target)
                }
                /* 近战无射程概念，用检测回退常量默认值 */
                const fallbackRange = weapon.type === 'melee' ? MELEE_FALLBACK_DETECT_RANGE : weapon.range
                return dist < fallbackRange
            },
        },
        {
            /* 后撤超时、未拉开距离且目标不在射程 → 重新追逐 */
            to: 'chase',
            guard: (ctx, character, allCharacters) => {
                const timeout = ctx.combatConfig.kiteTimeout
                if (timeout <= 0) return false
                if (ctx.combatStateTime < timeout) return false
                const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
                if (!target || target.state.combat.isDead) return false
                const pos = character.body.translation()
                const tp = target.body.translation()
                v3Set(_dir, tp.x - pos.x, 0, tp.z - pos.z)
                const dist = v3Length(_dir)
                if (hasKiteProgress(ctx, dist)) return false
                const weapon = character.state.combat.weapon
                const fallbackRange = weapon.type === 'melee' ? MELEE_FALLBACK_DETECT_RANGE : weapon.range
                return dist >= fallbackRange
            },
        },
        {
            /* cowardly 策略：直接逃而不是后退 */
            to: 'flee',
            guard: (ctx) => {
                if (ctx.combatStrategy !== 'cowardly') return false
                return ctx.combatBurstAttackCount < ctx.combatConfig.attackBurstCount
            },
        },
        {
            to: 'volley',
            guard: (ctx, character, allCharacters) => {
                const target = allCharacters.find(c => c.state.identity.id === ctx.combatTargetId)
                if (!target || target.state.combat.isDead) return false
                const pos = character.body.translation()
                const tp = target.body.translation()
                v3Set(_dir, tp.x - pos.x, 0, tp.z - pos.z)
                const weapon = character.state.combat.weapon
                if (weapon.type !== 'ranged') return false
                return v3Length(_dir) > weapon.retreatRange * 1.5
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
