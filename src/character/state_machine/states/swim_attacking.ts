import type {CharacterInput, StateHandler} from '../types.ts'
import type {CombatComponent} from '../../combat/types.ts'
import {segmentTotalDuration} from '../../weapon/attack_chain.ts'
import {isWindupStrike, phaseDurationOf, resolvePhases} from '../../combat/attack_phases.ts'
import {inRecoveryWindow} from '../../combat/attack_runtime.ts'
import {fireSegmentImpulses} from '../../combat/attack_impulses.ts'
import {
    SLOPE_RECOVER_THRESHOLD,
    SWIM_EXIT_FLUID,
    SWIM_H_DAMPING,
    SWIM_KICK_IMPULSE,
    SWIM_LIFT_SPEED,
    SWIM_SPEED_MULTIPLIER,
} from '../constants.ts'
import {shouldFall, isSupportedOn} from '../ground.ts'
import {fluidFractionOf} from '../fluid.ts'
import {moveSpeedOf} from '../../types.ts'
import {canAffordStaminaEntry, spendStaminaEntry} from '../../stamina/runtime.ts'
import {advanceSegmentPhases, enterAttackSegment, resolveSegmentNextState, type SegmentInput} from './attacking/segment.ts'

/**
 * swim_attacking meta-state —— 水中攻击状态。
 *
 * 复用地面 `attacking/segment.ts` 的段生命周期（支持轻/重链、蓄力、连段预输入与体力消耗），
 * 运动采用水中阻尼、泳速缩放、浮力保留与游泳升降/蹬水；
 * 结束后身处水中则回到 `swimming` / `floating`，离水则返回陆地或下落态。
 */
const segmentInputOf = (input: CharacterInput): SegmentInput => ({
    dx: input.dx,
    dz: input.dz,
    holdDuration: input.attackHoldDuration,
    attackKey: input.attackKey,
})

const segmentFinished = (c: CombatComponent): boolean => {
    const segment = c.activeSegment
    if (segment === undefined) return true
    const phases = resolvePhases(segment.phases)
    if (c.phaseIndex < phases.length) return false
    return c.attackTimer >= segmentTotalDuration(segment)
}

export const swimAttackingHandler: StateHandler = {
    enter: (entity) => {
        const c = entity.state.combat
        c.attackActive = true
        c.bufferedSegment = undefined
        c.attackedTargets.clear()
        c.pendingFlinch = false
        const segment = c.activeSegment
        if (segment === undefined) return
        spendStaminaEntry(entity.state.stamina, 'attack')
        enterAttackSegment(c, segment, entity)
    },
    update: (dt, input, entity) => {
        const c = entity.state.combat
        const segment = c.activeSegment
        if (segment === undefined) return

        if (input.attackHeld && !c.chargeCommitted && segment.chargeFullTime !== undefined && segment.chargeFullTime > 0) {
            c.attackCharge = Math.min(1, c.attackCharge + dt / segment.chargeFullTime)
        }

        const wasHolding = c.attackHolding
        const phasesDone = advanceSegmentPhases(c, dt, input.attackHeld)
        if (wasHolding && !c.attackHolding && c.attackCharge > 0 && segment.chargeCooldown !== undefined) {
            c.segmentCooldowns.set(segment.id, segment.chargeCooldown)
        }
        if (wasHolding && !c.attackHolding && c.attackCharge > 0) {
            c.chargeCommitted = true
            const releasePhases = resolvePhases(segment.phases)
            if (isWindupStrike(releasePhases)) {
                const windupDuration = phaseDurationOf(releasePhases[0], segment.duration, segment.recovery)
                const offset = c.attackCharge * windupDuration
                c.attackTimer = offset
                c.phaseTimer = offset
            }
        }
        fireSegmentImpulses(c, entity)

        if (input.attack && inRecoveryWindow(c)) {
            const next = resolveSegmentNextState(c, segment, segmentInputOf(input))
            if (next !== undefined) c.bufferedSegment = next
        }

        if (phasesDone && c.bufferedSegment !== undefined) {
            if (!canAffordStaminaEntry(entity.state.stamina, 'attack')) {
                c.bufferedSegment = undefined
            } else {
                spendStaminaEntry(entity.state.stamina, 'attack')
                enterAttackSegment(c, c.bufferedSegment, entity)
                return
            }
        }

        const phases = resolvePhases(segment.phases)
        const phase = c.phaseIndex < phases.length ? phases[c.phaseIndex] : undefined
        const chargeMul = phase?.chargeMoveSpeedMultiplier
        const moveMul = phase === undefined
            ? 0.3
            : c.attackHolding && chargeMul !== undefined ? chargeMul : phase.moveSpeedMultiplier
        const v = entity.body.linvel()
        const len = Math.hypot(input.dx, input.dz)
        let vx = v.x * SWIM_H_DAMPING
        let vz = v.z * SWIM_H_DAMPING
        if (len > 0.001) {
            const speed = moveSpeedOf(entity) * SWIM_SPEED_MULTIPLIER * moveMul
            vx = (input.dx / len) * speed
            vz = (input.dz / len) * speed
        }
        let vy = v.y
        if (input.swimLift !== 0) vy = input.swimLift * SWIM_LIFT_SPEED * Math.max(0.4, moveMul)
        else if (input.jump) vy = SWIM_KICK_IMPULSE
        entity.body.setLinvel({x: vx, y: vy, z: vz}, true)
    },
    exit: (entity) => {
        const c = entity.state.combat
        c.attackActive = false
        c.bufferedSegment = undefined
        c.attackCharge = 0
        c.attackHolding = false
        c.chargeCommitted = false
        c.activeWeapon = c.weapon
    },
    transitions: [
        {to: 'dying', guard: (_input, entity) => entity.state.combat.health <= 0},
        {to: 'flinching', guard: (_input, entity) => entity.state.combat.pendingFlinch && entity.state.combat.health > 0},
        {
            to: 'swimming',
            guard: (input, entity) =>
                segmentFinished(entity.state.combat)
                && fluidFractionOf(entity) > SWIM_EXIT_FLUID
                && (Math.hypot(input.dx, input.dz) > 0.001 || input.swimLift !== 0),
        },
        {
            to: 'floating',
            guard: (_input, entity) =>
                segmentFinished(entity.state.combat)
                && fluidFractionOf(entity) > SWIM_EXIT_FLUID,
        },
        {
            to: 'walking',
            guard: (input, entity) =>
                segmentFinished(entity.state.combat)
                && Math.hypot(input.dx, input.dz) > 0.001
                && isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD),
        },
        {
            to: 'idle',
            guard: (_input, entity) =>
                segmentFinished(entity.state.combat)
                && isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD),
        },
        {
            to: 'falling',
            guard: (_input, entity) =>
                segmentFinished(entity.state.combat)
                && shouldFall(entity),
        },
    ],
}
