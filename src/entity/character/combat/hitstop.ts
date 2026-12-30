import type {CombatComponent} from '../../../character/combat/types.ts'
import type {MeleeWeaponConfig} from '../../../character/weapon/melee_weapon.ts'
import {HITSTOP_DURATION, HITSTOP_TIMESCALE} from './constants.ts'

export const contactDuration = (combat: CombatComponent, weapon: MeleeWeaponConfig, blocked: boolean): number => {
    const profile = weapon.hitstop
    if (!profile) return HITSTOP_DURATION
    const key = combat.activeSegment?.key
    const base = key === 'heavy' ? profile.heavy : key === 'air' ? (profile.light + profile.heavy) / 2 : profile.light
    return Math.min(0.15, base * (1 + 0.18 * combat.attackCharge) * (blocked ? 0.75 : 1))
}

/** 前六成保持接触，后四成平滑释放。积分后不足一帧的尾段也能精确结算。 */
export const contactStep = (combat: CombatComponent, dt: number): number => {
    const left = combat.hitstopRemaining
    if (left <= 0) return dt
    const release = combat.hitstopDuration * 0.4
    const next = Math.max(0, left - dt)
    combat.hitstopRemaining = next
    // 以剩余时间为自变量，积分 smoothstep 得到被扣除的时间。
    const lost = (t: number): number => {
        if (t >= release) return t - release * 0.5
        const u = t / release
        return t * u * u * (1 - 0.5 * u)
    }
    return dt - (1 - HITSTOP_TIMESCALE) * (lost(left) - lost(next))
}

/** 当前步所有命中在下一物理步一起生效，避免角色遍历顺序影响顿帧。 */
export const createContactQueue = () => {
    const pending = new Map<CombatComponent, number>()
    const queue = (combat: CombatComponent, duration: number): void => {
        if (duration > (pending.get(combat) ?? 0)) pending.set(combat, duration)
    }
    const flush = (): void => {
        for (const [combat, duration] of pending) {
            if (combat.hitstopRemaining >= duration) continue
            combat.hitstopRemaining = combat.hitstopDuration = duration
        }
        pending.clear()
    }
    return {queue, flush}
}
