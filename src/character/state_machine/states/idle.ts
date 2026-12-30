import type {StateHandler} from '../types.ts'
import {GROUND_DAMPING, SLOPE_WALK_THRESHOLD, STATE_FLIP_MIN_TIME, SWIM_ENTER_FLUID} from '../constants.ts'
import {shouldFall, isSupportedOn, projectToSlope, applySlopeAntiGravity, iceResponse} from '../ground.ts'
import {fluidFractionOf} from '../fluid.ts'
import {canStartAttack} from '../../combat/attack_runtime.ts'
import {canAffordStaminaEntry, canEnterSustainedStamina} from '../../stamina/runtime.ts'
import {canEnterFlight} from './flying.ts'

export const idleHandler: StateHandler = {
    enter: () => {},
    update: (dt, _input, entity) => {
        const linvel = entity.body.linvel()
        const ice = iceResponse(entity, dt)
        const damping = ice < 1 ? 1 - ice : GROUND_DAMPING
        const vx = linvel.x * damping
        const vz = linvel.z * damping
        /* 斜坡防滑：可站立坡面上速度清零并沿坡投影 + 反力抵消重力沿坡分量，防止自然下滑 */
        if (!projectToSlope(entity, ice < 1 ? vx : 0, ice < 1 ? vz : 0, SLOPE_WALK_THRESHOLD)) {
            entity.body.setLinvel({x: vx, y: linvel.y, z: vz}, true)
        } else {
            applySlopeAntiGravity(entity)
        }
    },
    exit: () => {},
    transitions: [
        {
            to: 'water_movement',
            guard: (_input, entity) => fluidFractionOf(entity) >= SWIM_ENTER_FLUID,
        },
        {
            to: 'interacting',
            guard: (input, entity) => input.interact && entity.state.interaction.active === true,
        },
        {
            to: 'blocking',
            /* 持盾且长按格挡键（blockHeld）且格挡槽未空时举盾 */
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
        // 同步按下移动和攻击时先消费单帧攻击输入。
        {
            to: 'attacking',
            /* 起手解析：攻击键的起手候选按守卫（蓄力/方向组合键）与冷却求值，存在候选才进入 */
            guard: (input, entity) => input.attack
                && canAffordStaminaEntry(entity.state.stamina, 'attack')
                && canStartAttack(entity.state.combat, {
                    dx: input.dx,
                    dz: input.dz,
                    holdDuration: input.attackHoldDuration,
                    attackKey: input.attackKey,
                }),
        },
        {
            to: 'sprinting',
            guard: (input, entity) => input.sprint
                && (entity.state.combat.engagementRemaining === 0 || canEnterSustainedStamina(entity.state.stamina))
                && Math.hypot(input.dx, input.dz) > 0.001,
        },
        { to: 'walking', guard: (input) => Math.hypot(input.dx, input.dz) > 0.001 },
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
