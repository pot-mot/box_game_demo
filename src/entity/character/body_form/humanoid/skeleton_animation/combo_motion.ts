import type {AnimationContext} from '../../../appearance/types.ts'

// 不同武器保留的随挥时间、下一段起势进度。重锤先沉底再提，长剑尽早反撩。
const hammerLight = {start: 0.68, lead: 0.14}
const profiles = {
    long_sword: {start: 0.68, lead: 0.15},
    dual_axe: {start: 0.72, lead: 0.13},
    war_hammer: {start: 0.74, lead: 0.105},
} as const

/** 仅在玩家预输入或展示脚本确认连段时预采样。事件时钟和伤害窗口仍归原段。 */
export const createComboMotion = () => {
    let prepared: string | undefined
    let amount = 0
    let carry = 0
    let queuedTime = 0
    return (ctx: AnimationContext, progress: number, changed: boolean, dt: number) => {
        const weapon = ctx.humanoid?.weaponClassId
        const segment = ctx.attackSegment
        const profile = weapon === 'war_hammer' && segment?.moduleId === 'two_handed' && segment.key === 'light'
            ? hammerLight
            : weapon === 'long_sword' || weapon === 'dual_axe' || weapon === 'war_hammer'
                ? profiles[weapon] : undefined
        if (changed) {
            carry = profile && segment && prepared === segment.id && !ctx.attackHolding ? amount : 0
            prepared = undefined
            queuedTime = 0
        }
        const continuation = changed && carry > 0
        const seamless = continuation && carry >= (profile?.lead ?? 1) * 0.92
        if (!profile || !segment || ctx.attackHolding) {
            carry = amount = queuedTime = 0
            prepared = undefined
            return {sample: progress, continuation: false, blend: 0, preview: 0}
        }
        // 预滚的时间差在下一段抬手结束前平滑归零，避免重复播放起手。
        const sample = progress + carry * Math.max(0, 1 - progress / 0.35) ** 1.25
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
        const time = Math.min((ctx.attackTotalProgress - profile.start) / span, queuedTime / 0.14)
        const u = Math.min(1, Math.max(0, time))
        const blend = u * u * (3 - 2 * u)
        const preview = profile.lead * Math.min(1.15, Math.max(0, time))
        const step = dt / ((segment.duration + segment.recovery) * span)
        amount = Math.min(0.18, (preview + profile.lead * step) * blend)
        return {sample, continuation, seamless, blend, preview}
    }
}
