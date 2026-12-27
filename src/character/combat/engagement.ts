import {DISENGAGE_SECONDS, ENGAGEMENT_TIME_EPSILON} from './constants.ts'
import type {CombatComponent} from './types.ts'

/** 只在进出战斗的边沿通知持握系统。物理步末统一消费双方信号，计时不受角色顿帧影响。 */
export const advanceEngagement = (combat: CombatComponent, dt: number): 'enter' | 'leave' | undefined => {
    const previous = combat.engagementRemaining
    const active = combat.engagementPending || combat.attackActive
    combat.engagementPending = false
    if (combat.health <= 0) {
        combat.engagementRemaining = 0
        return undefined
    }
    if (active) {
        combat.engagementRemaining = DISENGAGE_SECONDS
        return previous === 0 ? 'enter' : undefined
    }
    if (previous === 0) return undefined
    if (previous <= dt + ENGAGEMENT_TIME_EPSILON) {
        combat.engagementRemaining = 0
        return 'leave'
    }
    combat.engagementRemaining -= dt
    return undefined
}
