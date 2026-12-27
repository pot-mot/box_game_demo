import type {StateHandler} from '../types.ts'
import {SLOPE_WALK_THRESHOLD, SLOPE_TRANSIENT_MIN_NY, STATE_FLIP_MIN_TIME, SWIM_ENTER_FLUID} from '../constants.ts'
import {shouldFall, isSupportedOn, projectToSlopeAtSpeed, applySlopeSink} from '../ground.ts'
import {fluidFractionOf} from '../fluid.ts'
import {canStartAttack} from '../../combat/attack_runtime.ts'
import {walkSpeedOf} from '../../types.ts'
import {canAffordStaminaEntry, canEnterSustainedStamina} from '../../stamina/runtime.ts'
import {canEnterFlight} from './flying.ts'

export const walkingHandler: StateHandler = {
    enter: (entity) => {
        entity.body.wakeUp()
    },
    update: (_dt, input, entity) => {
        const len = Math.hypot(input.dx, input.dz)
        if (len < 0.001) return
        const speed = walkSpeedOf(entity)
        const dx = input.dx / len
        const dz = input.dz / len
        if (!projectToSlopeAtSpeed(entity, dx, dz, speed, SLOPE_WALK_THRESHOLD)) {
            /* 行走阈值以下接触：可能是瞬态棱法线伪影（胶囊跨过 trimesh 网格棱线），
             * 仍按支撑面限速投影，防止纯水平速度把角色沿近平垂直墙面甩离表面 */
            if (!projectToSlopeAtSpeed(entity, dx, dz, speed, SLOPE_TRANSIENT_MIN_NY)) {
                const linvel = entity.body.linvel()
                entity.body.setLinvel({x: dx * speed, y: linvel.y, z: dz * speed}, true)
            }
        } else {
            /* 弹跳悬空（宽限期）时向坡面吸附，快速落回 */
            applySlopeSink(entity)
        }
    },
    exit: () => {},
    transitions: [
        {
            /* 入水：浸没时切换游泳 */
            to: 'water_movement',
            guard: (_input, entity) => fluidFractionOf(entity) >= SWIM_ENTER_FLUID,
        },
        {
            to: 'interacting',
            guard: (input, entity) => input.interact && entity.state.interaction.active === true,
        },
        {
            to: 'blocking',
            /* 持盾且长按格挡键（blockHeld）且格挡槽未空时举盾（可限速移动） */
            guard: (_input, entity) => entity.state.combat.blockHeld
                && entity.state.combat.block !== undefined
                && entity.state.combat.guard > 0
                && entity.state.combat.health > 0
                && canEnterSustainedStamina(entity.state.stamina),
        },
        {
            to: 'rolling',
            guard: (input, entity) => input.roll
                && canAffordStaminaEntry(entity.state.stamina, 'roll')
                && entity.state.combat.rollSkill.cooldownTimer <= 0,
        },
        {
            to: 'flying',
            guard: (input, entity) => input.fly && canEnterFlight(entity),
        },
        {
            to: 'sprinting',
            guard: (input, entity) => input.sprint
                && (entity.state.combat.engagementRemaining === 0 || canEnterSustainedStamina(entity.state.stamina)),
        },
        {
            to: 'attacking',
            /* 起手解析：攻击键的起手候选按守卫（蓄力/方向组合键）与冷却求值，存在候选才进入。
             * 置于 idle 之前：原地站定开火（移动输入为 0）时攻击优先于「停下」，否则会转入 idle 而漏掉攻击 */
            guard: (input, entity) => input.attack
                && canAffordStaminaEntry(entity.state.stamina, 'attack')
                && canStartAttack(entity.state.combat, {
                    dx: input.dx,
                    dz: input.dz,
                    holdDuration: input.attackHoldDuration,
                    attackKey: input.attackKey,
                }),
        },
        { to: 'idle', guard: (input) => Math.hypot(input.dx, input.dz) < 0.001 },
        {
            to: 'jumping',
            guard: (input, entity) =>
                input.jump
                && canAffordStaminaEntry(entity.state.stamina, 'jump')
                && isSupportedOn(entity, SLOPE_WALK_THRESHOLD),
        },
        {
            to: 'dying',
            guard: (_input, entity) => entity.state.combat.health <= 0,
        },
        {
            to: 'flinching',
            guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0,
        },
        {
            to: 'falling',
            guard: (_input, entity) =>
                shouldFall(entity) && entity.state.physics.airborneTime >= STATE_FLIP_MIN_TIME,
        },
    ],
}
