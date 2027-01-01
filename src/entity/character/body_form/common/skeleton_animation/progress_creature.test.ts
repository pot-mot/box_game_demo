import {describe, expect, it} from 'vitest'
import {Euler} from 'three'
import {WALK_BASE_SPEED} from '../../../appearance/constants.ts'
import type {AnimationContext} from '../../../appearance/types.ts'
import {findWeaponPreset, weaponAttacksOf} from '../../../../../character/weapon/catalog.ts'
import {WOLF_BODY_FORM} from '../../wolf/body_form.ts'
import {buildWolfSkeleton} from '../../wolf/skeleton/skeleton.ts'
import {wolfAttackClip, wolfBaseClip} from '../../wolf/skeleton_animation/clips.ts'
import type {JointPose} from '../creature_runtime/pose.ts'
import {sampleClip} from '../../../../../skeleton/anim/sampling.ts'
import {GAIT} from '../../wolf/skeleton/support.ts'
import {advanceClimbProgress, createLocomotionProgress, groundStride} from './locomotion_progress.ts'
import {evaluateProgressComposition} from './progress_composition.ts'
import {createCreatureProgressSystem, resolveCreatureFrame, type CreatureProgressConfig} from './progress_creature.ts'

const CONFIG: CreatureProgressConfig = {
    skeleton: buildWolfSkeleton,
    baseClip: wolfBaseClip,
    attackClip: wolfAttackClip,
    turnAim: {body: 'body', neck: 'neck', head: 'head'},
    fallingJoints: ['flHip', 'flKnee', 'frHip', 'frKnee', 'rlHip', 'rlKnee', 'rrHip', 'rrKnee'],
}

const ctx = (overrides: Partial<AnimationContext> = {}): AnimationContext => ({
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
    ...overrides,
})

const rotationOf = (pose: JointPose | undefined): readonly [number, number, number] => {
    if (pose === undefined) return [0, 0, 0]
    return 'rotation' in pose ? pose.rotation : pose
}

it('装备控制的口部挂点在动作切换和换装后保留当前局部姿态', () => {
    const model = WOLF_BODY_FORM.createModel({speed: 3, scale: 1, jumpHeight: 1}, 0)
    const animation = WOLF_BODY_FORM.animation.createSystem({})
    try {
        const sword = findWeaponPreset('wolf_long_sword')!
        const mount = model.jointGroups.get(sword.mountJointId!)!
        animation.update(1 / 60, model, 'idle', ctx({}))
        model.equipWeapon({main: sword.mesh, mainMountJointId: sword.mountJointId, mainMountRotation: sword.mountRotation})
        const held = mount.quaternion.clone()
        animation.update(1 / 60, model, 'walking', ctx({horizontalSpeed: 2}))
        expect(mount.quaternion.angleTo(held)).toBeLessThan(1e-6)
        model.removeWeapon()
        const released = mount.quaternion.clone()
        animation.update(1 / 60, model, 'walking', ctx({horizontalSpeed: 2}))
        expect(mount.quaternion.angleTo(released)).toBeLessThan(1e-6)
    } finally {
        model.dispose()
    }
})

describe('resolveCreatureFrame', () => {
    it('爬过一档换手，停止保持相位，按不同速度退回原位时恢复原相位', () => {
        const rungSpacing = 0.36
        const up = advanceClimbProgress(0.7, ctx({verticalSpeed: rungSpacing * 2, rungSpacing}), 0.5)
        expect(up).toBeCloseTo(0.2)
        expect(advanceClimbProgress(up, ctx({verticalSpeed: 0, rungSpacing}), 1)).toBe(up)
        expect(advanceClimbProgress(up, ctx({verticalSpeed: -rungSpacing, rungSpacing}), 1)).toBeCloseTo(0.7)
    })

    it.each([
        ['flying', 'fast_flying'],
        ['swimming', 'fast_swimming'],
        ['ascending', 'fast_ascending'],
        ['descending', 'fast_descending'],
    ] as const)('%s 与 %s 切换跨周期仍连续，飞行与升降不受水平惯性影响', (normal, fast) => {
        const advance = createLocomotionProgress(wolfBaseClip)
        const duration = wolfBaseClip(normal).duration
        const accelerated = wolfBaseClip(fast).duration
        expect(advance(normal, ctx({horizontalSpeed: WALK_BASE_SPEED}), duration * 0.8)).toBeCloseTo(0.8)
        expect(advance(fast, ctx({horizontalSpeed: WALK_BASE_SPEED * 1.5}), accelerated * 0.3))
            .toBeCloseTo(normal === 'swimming' ? 0.25 : 0.1)
        expect(advance(normal, ctx({horizontalSpeed: WALK_BASE_SPEED}), duration * 0.15))
            .toBeCloseTo(normal === 'swimming' ? 0.4 : 0.25)
    })

    it('慢行缩步，提速时步幅和步频同增，等比例缩放保留步相', () => {
        const advance = createLocomotionProgress(wolfBaseClip, undefined, GAIT)
        expect(advance('walking', ctx({horizontalSpeed: 0}), 1, 1)).toBe(0)
        for (const sprint of [false, true]) {
            const slow = groundStride(GAIT, sprint, 1, 1)
            const fast = groundStride(GAIT, sprint, 3, 1)
            expect(fast).toBeGreaterThan(slow)
            expect(3 / fast).toBeGreaterThan(1 / slow)
            expect(groundStride(GAIT, sprint, 6, 2)).toBeCloseTo(2 * fast)
        }
        const step = 0.1 / groundStride(GAIT, false, 1, 1)
        expect(advance('walking', ctx({horizontalSpeed: 1}), 0.1, 1)).toBeCloseTo(step)
        expect(advance('walking', ctx({horizontalSpeed: 2}), 0.1, 2)).toBeCloseTo(step * 2)
    })

    it('狼在不同时长的走跑动作之间来回切换时保留步态相位', () => {
        const model = WOLF_BODY_FORM.createModel({speed: 3, jumpHeight: 2, scale: 1}, 0)
        const sys = createCreatureProgressSystem(CONFIG)
        const walk = ctx({horizontalSpeed: WALK_BASE_SPEED, stateDuration: 1})
        const run = ctx({horizontalSpeed: WALK_BASE_SPEED, stateDuration: 0.5})
        sys.update(0.3, model, 'walking', walk)
        sys.update(0.1, model, 'sprinting', run)
        expect(sys.supportProgress).toBeCloseTo(0.5)
        sys.update(0.1, model, 'walking', walk)
        expect(sys.supportProgress).toBeCloseTo(0.6)
        model.dispose()
    })

    it('walking 进度随水平速度改变步态速度', () => {
        const slow = resolveCreatureFrame('walking', ctx({stateTime: 0.4, horizontalSpeed: 0}), CONFIG)
        const fast = resolveCreatureFrame('walking', ctx({stateTime: 0.4, horizontalSpeed: WALK_BASE_SPEED}), CONFIG)
        expect(fast.progress).toBeGreaterThan(slow.progress)
    })

    it('身体朝向累积整圈后，头颈瞄准与等价朝向一致', () => {
        const sample = (facingYaw: number) => {
            const frame = resolveCreatureFrame('walking', ctx({facingYaw}), CONFIG)
            return evaluateProgressComposition(frame.graph, frame.progress, {
                restPose: frame.restPose, params: frame.params,
            })
        }
        const reference = sample(-Math.PI / 2)
        const rotated = sample(3 * Math.PI / 2)
        for (const joint of ['neck', 'head']) {
            expect(reference[joint]).toBeDefined()
            expect(rotated[joint]).toBeDefined()
            expect(rotationOf(rotated[joint])[1]).toBeCloseTo(rotationOf(reference[joint])[1])
        }
    })

    it('组合求值与直接采样 base clip 一致', () => {
        const frame = resolveCreatureFrame('walking', ctx({stateTime: 0.2, horizontalSpeed: WALK_BASE_SPEED}), CONFIG)
        const graphPose = evaluateProgressComposition(frame.graph, frame.progress, {
            restPose: frame.restPose,
            params: frame.params,
        })
        const clip = wolfBaseClip('walking')
        const clipPose = sampleClip(clip, frame.progress * clip.duration)
        for (const [jointId, jointPose] of clipPose.jointPoses) {
            const graph = graphPose[jointId]
            expect(graph, jointId).toBeDefined()
            const rotation = rotationOf(graph)
            const euler = new Euler().setFromQuaternion(jointPose.rotation, 'XYZ')
            expect(rotation[0], `${jointId}.x`).toBeCloseTo(euler.x, 4)
            expect(rotation[1], `${jointId}.y`).toBeCloseTo(euler.y, 4)
            expect(rotation[2], `${jointId}.z`).toBeCloseTo(euler.z, 4)
            if ('position' in graph) {
                expect(graph.position[0], `${jointId}.px`).toBeCloseTo(jointPose.position.x, 5)
                expect(graph.position[1], `${jointId}.py`).toBeCloseTo(jointPose.position.y, 5)
                expect(graph.position[2], `${jointId}.pz`).toBeCloseTo(jointPose.position.z, 5)
            }
        }
    })

    it('攻击帧携带 hitbox 事件', () => {
        const preset = findWeaponPreset('wolf_bite')
        if (preset === undefined) throw new Error('wolf_bite 未注册')
        const attacks = weaponAttacksOf(preset)
        const segment = attacks.segments[attacks.chains.light.entries[0].segmentId]
        const frame = resolveCreatureFrame('attacking', ctx({
            attackSegment: segment,
            attackTotalProgress: 0.5,
        }), CONFIG)
        expect(frame.events.map(event => event.eventName)).toEqual(['hitbox_on', 'hitbox_off'])
    })
})
