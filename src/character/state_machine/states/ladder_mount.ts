import type {StateHandler} from '../types.ts'
import {LADDER_MOUNT_DURATION} from '../constants.ts'

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
const smoothstep = (p: number): number => p * p * (3 - 2 * p)
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k

/**
 * 上梯过渡状态（ladder_mount）：
 * - 从底部上梯：脚底平滑跨到梯前贴梯起点；
 * - 从顶部下梯：先水平退到梯前净空（前 50%），再垂直下降到顶部抓梯位（后 50%），避免胶囊擦撞顶台棱角被挤进墙体。
 */
export const ladderMountHandler: StateHandler = {
    enter: (entity) => {
        entity.body.setGravityScale(0, true)
        entity.body.setLinvel({x: 0, y: 0, z: 0}, true)
        entity.state.interaction.active = false
        const ladder = entity.state.interaction.ladder
        if (ladder !== undefined) ladder.verticalSpeed = 0
    },
    update: (_dt, _input, entity, ctx) => {
        const ladder = entity.state.interaction.ladder
        if (ladder === undefined) return
        const t = clamp01(ctx.stateTime / LADDER_MOUNT_DURATION)
        let fx: number
        let fy: number
        let fz: number
        if (ladder.entryEnd === 'top') {
            if (t < 0.5) {
                const k = smoothstep(t * 2)
                fx = lerp(ladder.transitionStartX, ladder.transitionEndX, k)
                fy = ladder.transitionStartY
                fz = lerp(ladder.transitionStartZ, ladder.transitionEndZ, k)
            } else {
                const k = smoothstep((t - 0.5) * 2)
                fx = ladder.transitionEndX
                fy = lerp(ladder.transitionStartY, ladder.transitionEndY, k)
                fz = ladder.transitionEndZ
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
        /* 仅当未正常进入 ladder_climb（被死亡 / 硬直 / reset 打断）时恢复重力并清空攀爬态 */
        const ladder = entity.state.interaction.ladder
        if (ladder === undefined || ladder.phase !== 'climbing' || entity.state.combat.health <= 0 || entity.state.combat.pendingFlinch) {
            entity.body.setGravityScale(1, true)
            entity.state.interaction.ladder = undefined
        }
    },
    transitions: [
        {to: 'dying', guard: (_input, entity) => entity.state.combat.health <= 0},
        {to: 'flinching', guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0},
        {to: 'falling', guard: (_input, entity) => entity.state.interaction.ladder === undefined},
        {
            to: 'ladder_climb',
            guard: (_input, entity, ctx) => {
                const ladder = entity.state.interaction.ladder
                if (ladder === undefined) return false
                if (ctx.stateTime >= LADDER_MOUNT_DURATION) {
                    ladder.phase = 'climbing'
                    return true
                }
                return false
            },
        },
    ],
}
