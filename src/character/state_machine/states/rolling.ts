import type {StateHandler} from '../types.ts'
import {ROLL_SPEED_MULTIPLIER, SLOPE_WALK_THRESHOLD, SLOPE_TRANSIENT_MIN_NY, SWIM_ENTER_FLUID} from '../constants.ts'
import {shouldFall, isSupportedOn, projectToSlopeAtSpeed, applySlopeSink} from '../ground.ts'
import {fluidFractionOf} from '../fluid.ts'
import {moveSpeedOf} from '../../types.ts'
import {spendStaminaEntry} from '../../stamina/runtime.ts'

/**
 * 翻滚状态：向锁定方向位移一段距离，**翻滚无敌帧**（`rollSkill.config.iframeStart/End`）内
 * `combat.invincibleTimer > 0`，伤害结算完全免疫；无敌期间模型材质切换为半透明白（world 层驱动）。
 * 根自转（前滚翻）与死亡倒地同模式：clip 只含蜷缩姿态，world 层按状态驻留时间合成 2π 根旋转。
 */
export const rollingHandler: StateHandler = {
    enter: (entity) => {
        spendStaminaEntry(entity.state.stamina, 'roll')
        const skill = entity.state.combat.rollSkill
        const linvel = entity.body.linvel()
        const vx = linvel.x
        const vz = linvel.z
        const vLen = Math.hypot(vx, vz)
        if (vLen > 0.1) {
            skill.dirX = vx / vLen
            skill.dirZ = vz / vLen
        } else {
            const angle = entity.appearanceGroup.rotation.y
            skill.dirX = Math.sin(angle)
            skill.dirZ = Math.cos(angle)
        }
        skill.cooldownTimer = skill.config.cooldown
        entity.state.combat.invincibleTimer = 0
        entity.body.wakeUp()
    },
    update: (_dt, _input, entity, ctx) => {
        const {config, dirX, dirZ} = entity.state.combat.rollSkill
        /* 无敌帧：窗口内逐帧重算剩余时间（不累积计时；窗口外清零，默认起手前 20% 可被命中） */
        entity.state.combat.invincibleTimer = ctx.stateTime >= config.iframeStart && ctx.stateTime < config.iframeEnd
            ? config.iframeEnd - ctx.stateTime
            : 0
        const speed = moveSpeedOf(entity) * ROLL_SPEED_MULTIPLIER
        if (!projectToSlopeAtSpeed(entity, dirX, dirZ, speed, SLOPE_WALK_THRESHOLD)) {
            /* 瞬态棱法线伪影时限速投影（同 walking），防止水平速度把角色甩离近平垂直墙面 */
            if (!projectToSlopeAtSpeed(entity, dirX, dirZ, speed, SLOPE_TRANSIENT_MIN_NY)) {
                const linvel = entity.body.linvel()
                entity.body.setLinvel({x: dirX * speed, y: linvel.y, z: dirZ * speed}, true)
            }
        } else {
            /* 弹跳悬空（宽限期）时向坡面吸附，快速落回 */
            applySlopeSink(entity)
        }
    },
    exit: (entity) => {
        entity.state.combat.invincibleTimer = 0
    },
    transitions: [
        {
            to: 'swimming',
            guard: (input, entity, ctx) =>
                ctx.stateTime >= entity.state.combat.rollSkill.config.duration
                && fluidFractionOf(entity) >= SWIM_ENTER_FLUID
                && (Math.hypot(input.dx, input.dz) > 0.001 || input.swimLift !== 0),
        },
        {
            to: 'floating',
            guard: (_input, entity, ctx) =>
                ctx.stateTime >= entity.state.combat.rollSkill.config.duration
                && fluidFractionOf(entity) >= SWIM_ENTER_FLUID,
        },
        {
            to: 'walking',
            guard: (input, entity, ctx) =>
                ctx.stateTime >= entity.state.combat.rollSkill.config.duration
                && Math.hypot(input.dx, input.dz) > 0.001
                && isSupportedOn(entity, SLOPE_WALK_THRESHOLD),
        },
        {
            to: 'idle',
            guard: (_input, entity, ctx) =>
                ctx.stateTime >= entity.state.combat.rollSkill.config.duration
                && isSupportedOn(entity, SLOPE_WALK_THRESHOLD),
        },
        {
            to: 'falling',
            guard: (_input, entity, ctx) =>
                ctx.stateTime >= entity.state.combat.rollSkill.config.duration
                && shouldFall(entity),
        },
        {
            to: 'dying',
            guard: (_input, entity) => entity.state.combat.health <= 0,
        },
        {
            to: 'flinching',
            guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0,
        },
    ],
}
