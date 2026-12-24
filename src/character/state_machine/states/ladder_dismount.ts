import type {StateHandler} from '../types.ts'
import {LADDER_DISMOUNT_DURATION, SLOPE_RECOVER_THRESHOLD} from '../constants.ts'
import {isSupportedOn, shouldFall} from '../ground.ts'

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
const smoothstep = (p: number): number => p * p * (3 - 2 * p)
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k

/**
 * 下梯过渡状态（ladder_dismount）：
 * - 顶部翻上平台：先垂直攀升至台面以上（前 45%），再水平跨上顶部平台（后 55%），胶囊彻底避开墙体棱角；
 * - 底部脱离落回地面：平滑后撤落地并恢复重力。
 */
export const ladderDismountHandler: StateHandler = {
    enter: (entity) => {
        entity.body.setGravityScale(0, true)
        entity.body.setLinvel({x: 0, y: 0, z: 0}, true)
        const ladder = entity.state.interaction.ladder
        if (ladder !== undefined) ladder.verticalSpeed = 0
    },
    update: (_dt, _input, entity, ctx) => {
        const ladder = entity.state.interaction.ladder
        if (ladder === undefined) return
        const t = clamp01(ctx.stateTime / LADDER_DISMOUNT_DURATION)
        let fx: number
        let fy: number
        let fz: number
        if (ladder.exitEnd === 'top') {
            if (t < 0.45) {
                const k = smoothstep(t / 0.45)
                fx = ladder.transitionStartX
                fy = lerp(ladder.transitionStartY, ladder.transitionEndY, k)
                fz = ladder.transitionStartZ
            } else {
                const k = smoothstep((t - 0.45) / 0.55)
                fx = lerp(ladder.transitionStartX, ladder.transitionEndX, k)
                fy = ladder.transitionEndY
                fz = lerp(ladder.transitionStartZ, ladder.transitionEndZ, k)
            }
        } else {
            const k = smoothstep(t)
            fx = lerp(ladder.transitionStartX, ladder.transitionEndX, k)
            fy = lerp(ladder.transitionStartY, ladder.transitionEndY, k)
            fz = lerp(ladder.transitionStartZ, ladder.transitionEndZ, k)
        }
        entity.body.setTranslation({x: fx, y: fy + ladder.centerOffsetY, z: fz}, true)
        entity.body.setLinvel({x: 0, y: 0, z: 0}, true)
    },
    exit: (entity) => {
        entity.body.setGravityScale(1, true)
        entity.state.interaction.ladder = undefined
    },
    transitions: [
        {to: 'dying', guard: (_input, entity) => entity.state.combat.health <= 0},
        {to: 'flinching', guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0},
        {
            to: 'walking',
            guard: (input, entity, ctx) =>
                ctx.stateTime >= LADDER_DISMOUNT_DURATION
                && Math.hypot(input.dx, input.dz) > 0.001
                && isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD),
        },
        {
            to: 'idle',
            guard: (_input, entity, ctx) =>
                ctx.stateTime >= LADDER_DISMOUNT_DURATION
                && isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD),
        },
        {
            to: 'falling',
            guard: (_input, entity, ctx) =>
                ctx.stateTime >= LADDER_DISMOUNT_DURATION
                && shouldFall(entity),
        },
        {
            /* 刚离开梯子首帧接触追踪可能尚未建立：保底回到 idle 并由重力检测接管 */
            to: 'idle',
            guard: (_input, _entity, ctx) => ctx.stateTime >= LADDER_DISMOUNT_DURATION,
        },
    ],
}
