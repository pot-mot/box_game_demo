import type {StateHandler} from '../types.ts'
import {LADDER_EXIT_INPUT_THRESHOLD, LADDER_SPEED_RATIO} from '../constants.ts'
import {sprintSpeedOf, walkSpeedOf} from '../../types.ts'
import {canEnterSustainedStamina, isStaminaExhausted, updateStamina} from '../../stamina/runtime.ts'

/**
 * 爬梯状态（ladder_climb）：
 * 优先按相机水平前向投影移动输入（按 W 恒定向上、按 S 恒定向下，旋转镜头不反向）；
 * 无相机前向时回退梯子面朝方向投影。到达顶/底端边界并继续推动输入则进入 `ladder_dismount`。
 */
export const ladderClimbHandler: StateHandler = {
    enter: (entity) => {
        entity.body.setGravityScale(0, true)
        entity.body.setLinvel({x: 0, y: 0, z: 0}, true)
        const ladder = entity.state.interaction.ladder
        if (ladder !== undefined) {
            ladder.phase = 'climbing'
            ladder.sprinting = false
            ladder.verticalSpeed = 0
        }
    },
    update: (dt, input, entity) => {
        const ladder = entity.state.interaction.ladder
        if (ladder === undefined) return
        const fwdLen = Math.hypot(input.forwardX, input.forwardZ)
        const rawInput = fwdLen > 0.001
            ? (input.dx * (input.forwardX / fwdLen) + input.dz * (input.forwardZ / fwdLen))
            : (input.dx * Math.sin(ladder.facingYaw) + input.dz * Math.cos(ladder.facingYaw))
        const climbInput = Math.max(-1, Math.min(1, rawInput))
        const curPos = entity.body.translation()
        const curFootY = curPos.y - ladder.centerOffsetY
        const stamina = entity.state.stamina
        const walking = walkSpeedOf(entity)
        const running = sprintSpeedOf(entity)
        const accelerating = input.sprint && Math.abs(climbInput) > LADDER_EXIT_INPUT_THRESHOLD
            && running > walking && (ladder.sprinting || canEnterSustainedStamina(stamina))
        updateStamina(stamina, accelerating ? 'sprinting' : 'ladder_climb', dt)
        ladder.sprinting = accelerating && !isStaminaExhausted(stamina)
        const speed = (ladder.sprinting ? running : walking) * LADDER_SPEED_RATIO
        const nextFootY = curFootY + climbInput * speed * dt

        if (nextFootY >= ladder.topY && climbInput > LADDER_EXIT_INPUT_THRESHOLD) {
            ladder.sprinting = false
            ladder.phase = 'dismounting'
            ladder.exitEnd = 'top'
            ladder.transitionStartX = ladder.x
            ladder.transitionStartY = curFootY
            ladder.transitionStartZ = ladder.z
            ladder.transitionEndX = ladder.exitTopX
            ladder.transitionEndY = ladder.topY + 0.08
            ladder.transitionEndZ = ladder.exitTopZ
            ladder.verticalSpeed = 0
            return
        }
        if (nextFootY <= ladder.bottomY && climbInput < -LADDER_EXIT_INPUT_THRESHOLD) {
            ladder.sprinting = false
            ladder.phase = 'dismounting'
            ladder.exitEnd = 'bottom'
            ladder.transitionStartX = ladder.x
            ladder.transitionStartY = curFootY
            ladder.transitionStartZ = ladder.z
            ladder.transitionEndX = ladder.exitBottomX
            ladder.transitionEndY = ladder.bottomY + 0.05
            ladder.transitionEndZ = ladder.exitBottomZ
            ladder.verticalSpeed = 0
            return
        }
        const clampedY = Math.max(ladder.bottomY, Math.min(ladder.topY, nextFootY))
        ladder.verticalSpeed = dt > 0 ? (clampedY - curFootY) / dt : 0
        entity.body.setTranslation({x: ladder.x, y: clampedY + ladder.centerOffsetY, z: ladder.z}, true)
        entity.body.setLinvel({x: 0, y: 0, z: 0}, true)
    },
    exit: (entity) => {
        const ladder = entity.state.interaction.ladder
        if (ladder === undefined || ladder.phase !== 'dismounting' || entity.state.combat.health <= 0 || entity.state.combat.pendingFlinch) {
            entity.body.setGravityScale(1, true)
            entity.state.interaction.ladder = undefined
        }
    },
    transitions: [
        {to: 'dying', guard: (_input, entity) => entity.state.combat.health <= 0},
        {to: 'flinching', guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0},
        {to: 'falling', guard: (_input, entity) => entity.state.interaction.ladder === undefined},
        {to: 'ladder_dismount', guard: (_input, entity) => entity.state.interaction.ladder?.phase === 'dismounting'},
    ],
}
