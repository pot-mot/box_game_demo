import {groundStride} from '../../common/skeleton_animation/locomotion_progress.ts'
import {GAIT} from '../skeleton/support.ts'
import {describe, it, expect} from 'vitest'
import type {AnimationContext} from '../../../appearance/types.ts'
import {resolveHumanoidFrame} from './progress_graph.ts'
import {HUMANOID_ANIMATION} from './system.ts'
import {createHumanoidModel} from '../body_form.ts'
import {weaponAttacksOf, weaponPresetOrDefault} from '../../../../../character/weapon/catalog.ts'
import {orderedSegments} from '../../../../../character/weapon/attack_chain.ts'
import {phaseDurationOf, resolvePhases} from '../../../../../character/combat/attack_phases.ts'

/** 行走测试水平速度（m/s）：只用于触发步频与下半身叠加，不代表角色配置默认移速 */
const WALK_SPEED = 3.7

interface CtxOverrides extends Partial<AnimationContext> {
    holdMode?: 'one_handed' | 'two_handed' | 'dual_wield'
    handedness?: 'right' | 'left'
    shieldHands?: {main: boolean; off: boolean}
    weaponClassId?: string
}

const makeCtx = (overrides: CtxOverrides = {}): AnimationContext => {
    const {holdMode = 'one_handed', handedness = 'right', shieldHands = {main: false, off: false}, weaponClassId, ...rest} = overrides
    return {
        stateTime: 0,
        horizontalSpeed: 0,
        attackSegment: undefined,
        attackPhase: undefined,
        attackPhaseProgress: 0,
        attackTotalProgress: 0,
        attackPhaseIndex: 0,
        attackCharge: 0,
        attackHolding: false,
        weaponHeld: false,
        ...rest,
        humanoid: {...(weaponClassId !== undefined ? {weaponClassId} : {}), holdMode, handedness, shieldHands},
    }
}

describe('人形动画运行时', () => {
    it('按下和松开加速时沿用走跑相位，停步后重新起步', () => {
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        const sys = HUMANOID_ANIMATION.createSystem()
        const dt = 1 / 60
        const walk = makeCtx({horizontalSpeed: WALK_SPEED})
        const run = makeCtx({horizontalSpeed: WALK_SPEED * 2})
        const step = WALK_SPEED * dt / groundStride(GAIT, false, WALK_SPEED, 1)
        for (let i = 0; i < 20; i++) sys.update(dt, model, 'walking', walk)
        sys.update(dt, model, 'sprinting', run)
        const phase = (20 * step + 2 * WALK_SPEED * dt / groundStride(GAIT, true, WALK_SPEED * 2, 1)) % 1
        expect(sys.supportProgress).toBeCloseTo(phase)
        sys.update(dt, model, 'walking', walk)
        expect(sys.supportProgress).toBeCloseTo((phase + step) % 1)
        sys.update(dt, model, 'idle', makeCtx())
        sys.update(dt, model, 'walking', walk)
        expect(sys.supportProgress).toBeCloseTo(step)
        model.dispose()
    })

    it('行走切入原地盾击，过渡结束后腿部与独立起手一致', () => {
        const preset = weaponPresetOrDefault('shield_small')
        const seg = orderedSegments(weaponAttacksOf(preset, 'one_handed'))
            .find(s => s.id === 'shield_small_one_handed_light_1')!
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        model.equipWeapon({main: preset.mesh})
        const sys = HUMANOID_ANIMATION.createSystem()
        for (let i = 0; i < 30; i++) {
            sys.update(1 / 60, model, 'walking', makeCtx({stateTime: i / 60, horizontalSpeed: WALK_SPEED}))
        }
        expect(sys.supportProgress).toBeDefined()
        const attack = makeCtx({attackSegment: seg, attackPhase: 'strike', attackTotalProgress: 0.5, weaponHeld: true})
        const standalone = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        standalone.equipWeapon({main: preset.mesh})
        HUMANOID_ANIMATION.createSystem().update(1 / 60, standalone, 'attacking', attack)
        for (let i = 0; i < 12; i++) sys.update(1 / 60, model, 'attacking', attack)
        expect(sys.supportProgress).toBeUndefined()
        for (const joint of ['rightLegHip', 'leftLegHip', 'rightLegKnee', 'leftLegKnee']) {
            const actual = model.jointGroups.get(joint)!
            const reference = standalone.jointGroups.get(joint)!
            expect(actual.quaternion.angleTo(reference.quaternion)).toBeCloseTo(0)
            expect(actual.position.distanceTo(reference.position)).toBeCloseTo(0)
        }
        standalone.dispose()
        model.dispose()
    })

    it('攻击、走跑叠加和腾空切换时髋部中点始终跟随躯干根部', () => {
        const preset = weaponPresetOrDefault('long_sword')
        const {segments} = weaponAttacksOf(preset, 'one_handed')
        const model = createHumanoidModel({speed: 6, jumpHeight: 2, scale: 1}, 0)
        const sys = HUMANOID_ANIMATION.createSystem()
        try {
            for (const attackGait of ['walking', 'sprinting', 'air', 'walking'] as const) {
                const airborne = attackGait === 'air'
                const segment = airborne ? segments.long_sword_one_handed_air_1 : segments.long_sword_one_handed_heavy_1
                expect(segment).toBeDefined()
                for (let i = 0; i < 16; i++) {
                    const speed = i === 0 ? 0 : WALK_SPEED
                    sys.update(1 / 60, model, airborne ? 'air_attacking' : 'attacking', makeCtx({
                        attackSegment: segment, attackGait, horizontalSpeed: speed, strideProgress: i / 16,
                        attackTotalProgress: i / 16, weaponHeld: true,
                    }))
                    model.group.updateMatrixWorld(true)
                    const center = model.leftLegHip.position.clone().lerp(model.rightLegHip.position, 0.5)
                    expect(center.length()).toBeCloseTo(0)
                    expect(model.leftLegHip.parent).toBe(model.jointGroups.get('pelvis'))
                    expect(model.rightLegHip.parent).toBe(model.jointGroups.get('pelvis'))
                    expect(sys.supportProgress).toBe(airborne || !speed ? undefined : i / 16)
                }
            }
        } finally {
            model.dispose()
        }
    })

    it('水中蓄力锁定出招进度时仍消费独立的浮水相位', () => {
        const weapon = weaponPresetOrDefault('war_hammer')
        const attackSegment = orderedSegments(weaponAttacksOf(weapon, 'two_handed')).find(s => s.key === 'heavy')!
        const ctx = makeCtx({attackSegment, attackPhase: 'windup', attackHolding: true, attackCharge: 1})
        const start = resolveHumanoidFrame('swim_attacking', ctx, 0)
        const next = resolveHumanoidFrame('swim_attacking', ctx, 0.17)
        expect(next.progress).toBe(start.progress)
        expect(next.params.walkProgress).not.toBe(start.params.walkProgress)
    })

    it('蓄力松开时从当前前摇进度接续', () => {
        const preset = weaponPresetOrDefault('long_sword')
        const segment = weaponAttacksOf(preset, 'one_handed').segments.long_sword_one_handed_heavy_1!
        const windup = phaseDurationOf(resolvePhases(segment.phases)[0]!, segment.duration, segment.recovery)
        const ctx = makeCtx({attackSegment: segment, weaponHeld: true})
        for (const charge of [0.5, 1]) {
            const held = resolveHumanoidFrame('attacking', {
                ...ctx, attackHolding: true, attackCharge: charge, attackPhase: 'windup',
            })
            const released = resolveHumanoidFrame('attacking', {
                ...ctx, attackTotalProgress: charge * windup / (segment.duration + segment.recovery),
            })
            expect(held.progress).toBeCloseTo(released.progress)
        }
    })

    it.each(['knockdown', 'getting_up'] as const)('%s 按指定时长定位进度，结束后保持末帧', state => {
        for (const stateDuration of [0.6, 1.2]) {
            const frame = resolveHumanoidFrame(state, makeCtx({stateTime: 0.6, stateDuration}))
            expect(frame.progress).toBeCloseTo(0.6 / stateDuration)
            expect(resolveHumanoidFrame(state, makeCtx({stateTime: 2, stateDuration})).progress).toBe(1)
        }
    })
})
