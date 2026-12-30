import type {AnimationContext} from '../../../appearance/types.ts'
import {COMBO_MOTION as motion} from '../state/constants.ts'

const profileOf = (ctx: AnimationContext, swimming: boolean) => {
    const weapon = ctx.humanoid?.weaponClassId
    const segment = ctx.attackSegment
    switch (weapon) {
        case 'heavy_sword':
            return swimming || segment?.key === 'air' ? motion.suspendedSweep : undefined
        case 'spear':
        case 'short_sword':
        case 'unarmed':
        case 'shield_small':
        case 'shield_medium':
        case 'shield_large':
            return swimming ? motion.suspendedThrust : undefined
        case 'war_hammer':
            return segment?.moduleId === 'two_handed' && segment.key === 'light' ? motion.hammerLight : motion.war_hammer
        case 'long_sword':
        case 'dual_axe':
            return motion[weapon]
    }
}

/** 仅在玩家预输入或展示脚本确认连段时预采样。事件时钟和伤害窗口仍归原段。 */
export const createComboMotion = () => {
    let prepared: string | undefined
    let amount = 0
    let carry = 0
    let queuedTime = 0
    return (ctx: AnimationContext, progress: number, changed: boolean, dt: number, swimming = false) => {
        const segment = ctx.attackSegment
        const profile = profileOf(ctx, swimming)
        if (changed) {
            carry = profile && segment && prepared === segment.id && !ctx.attackHolding ? amount : 0
            prepared = undefined
            queuedTime = 0
        }
        if (!profile || !segment || ctx.attackHolding) {
            carry = amount = queuedTime = 0
            prepared = undefined
            return {sample: progress, continuation: false, blend: 0, preview: 0}
        }
        const continuation = changed && carry > 0
        const seamless = continuation && carry >= profile.lead * motion.seamless
        // 预滚的时间差在下一段抬手结束前平滑归零，避免重复播放起手。
        const sample = progress + carry * Math.max(0, 1 - progress / motion.catchUp) ** motion.decay
        const next = ctx.queuedAttack
        if (!next || next.key !== segment.key || progress < profile.start) {
            amount = queuedTime = 0
            prepared = undefined
            return {sample, continuation, seamless, blend: 0, preview: 0}
        }
        if (prepared !== next.id) queuedTime = 0
        prepared = next.id
        queuedTime += dt
        // 整段进度可能在阶段切换时比末帧多出一个物理步。姿态混合封顶，起势时间继续走。
        const span = 1 - profile.start
        const time = Math.min((ctx.attackTotalProgress - profile.start) / span, queuedTime / motion.queueWindow)
        const u = Math.min(1, Math.max(0, time))
        const blend = u * u * (3 - 2 * u)
        const preview = profile.lead * Math.min(motion.maxPreview, Math.max(0, time))
        const step = dt / ((segment.duration + segment.recovery) * span)
        amount = Math.min(motion.maxCarry, (preview + profile.lead * step) * blend)
        return {sample, continuation, seamless, blend, preview}
    }
}
