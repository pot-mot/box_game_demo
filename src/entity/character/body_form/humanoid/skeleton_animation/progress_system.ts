import {LEG_X_GAP} from '../../../../../render/constants.ts'
import {GAIT} from '../skeleton/support.ts'
import {COMBO_MOTION, ENGAGED_WALK_MIN_SPEED} from '../state/constants.ts'
import type {BoneEventRecord} from '../../../../../skeleton/anim/types.ts'
import {isAttackState} from '../../../../../character/state_machine/types.ts'
import type {AppearanceSystem, AppearanceSystemOptions, CreatureModel} from '../../../appearance/types.ts'
import {createCharacterSkeletonBridge} from '../../../appearance/skeleton_bridge.ts'
import {applyJointBlend, snapshotJoints, type JointSnapshot} from '../../../appearance/joint_blend.ts'
import {IMPACT_BLEND_DURATION, STATE_BLEND_DURATION} from '../../../appearance/constants.ts'
import type {SkeletonSceneBridge} from '../../../../skeleton/render/bridge.ts'
import {createPoseWriter} from '../../common/skeleton_animation/progress_pose.ts'
import {evaluateProgressComposition, type ProgressAnimationEvent} from '../../common/skeleton_animation/progress_composition.ts'
import {createLocomotionProgress} from '../../common/skeleton_animation/locomotion_progress.ts'
import {BASE_CLIP_META} from './pose_fns.ts'
import {createComboMotion} from './combo_motion.ts'
import {chargeSeekScale, resolveHumanoidFrame} from './progress_graph.ts'
import {buildCharacterSkeletonDefinition} from '../skeleton/skeleton.ts'

const eventRecordOf = (event: ProgressAnimationEvent): BoneEventRecord => ({
    time: event.progress,
    eventName: event.eventName,
    ...(event.params !== undefined ? {params: event.params} : {}),
})

const fireRange = (
    from: number,
    to: number,
    events: readonly ProgressAnimationEvent[],
    onEvent: ((record: BoneEventRecord) => void) | undefined,
): void => {
    if (onEvent === undefined) return
    if (to >= from) {
        for (const event of events) {
            if (event.progress > from && event.progress <= to) onEvent(eventRecordOf(event))
        }
        return
    }
    for (const event of events) {
        if (event.progress > from || event.progress <= to) onEvent(eventRecordOf(event))
    }
}

/** 人形进度式动画系统：每物理步求值单一组合树，不再使用 clip player */
export const createHumanoidProgressSystem = (options?: AppearanceSystemOptions): AppearanceSystem => {
    const writePose = createPoseWriter()
    let combo = createComboMotion()
    let blendDuration = STATE_BLEND_DURATION
    let bridge: SkeletonSceneBridge | undefined
    let currentModel: CreatureModel | undefined
    let currentKey: string | undefined
    let blendFrom: readonly JointSnapshot[] | null = null
    let blendT = 0
    let lastProgress = 0
    let lastHolding = false
    let attackPoseProgress: number | undefined
    let supportProgress: number | undefined
    let climbProgress = 0
    let tread: number | undefined
    const advanceLocomotion = createLocomotionProgress(state => BASE_CLIP_META[state], undefined, GAIT)

    return {
        get attackPoseProgress() { return attackPoseProgress },
        get supportProgress() { return supportProgress },
        update: (dt, model, state, ctx): void => {
            if (state === 'ladder_climb') {
                const vSpeed = ctx.verticalSpeed ?? 0
                climbProgress += vSpeed * dt * 0.45
                climbProgress = climbProgress - Math.floor(climbProgress)
            } else {
                climbProgress = 0
            }
            if (bridge === undefined || currentModel !== model) {
                bridge = createCharacterSkeletonBridge(model, buildCharacterSkeletonDefinition())
                currentModel = model
                tread = undefined
                currentKey = undefined
                combo = createComboMotion()
                blendFrom = null
            }
            // 浮水、出招、收招共用相位，切换状态不会重新开始蹬水。
            if (state === 'floating' || state === 'swim_attacking') {
                const duration = BASE_CLIP_META.floating.duration
                tread = (tread === undefined ? ctx.stateTime / duration : tread + dt / duration) % 1
            } else tread = undefined
            const movement = (state === 'walking' || state === 'sprinting') && ctx.strideProgress !== undefined
                ? ctx.strideProgress : advanceLocomotion(state, ctx, dt, model.group.scale.x)
            const locomotion = tread ?? movement
            const frame = resolveHumanoidFrame(state, ctx, state === 'ladder_climb' ? climbProgress : locomotion)
            const movingLegs = state === 'blocking'
                ? ctx.horizontalSpeed >= ENGAGED_WALK_MIN_SPEED
                : isAttackState(state) && state !== 'swim_attacking' && Number(frame.params.attackMove) > 0
            supportProgress = state === 'walking' || state === 'sprinting' ? frame.progress
                : movingLegs && typeof frame.params.walkProgress === 'number' ? frame.params.walkProgress : undefined
            const changed = frame.key !== currentKey
            const motion = combo(ctx, frame.progress, changed, dt, state === 'swim_attacking')
            attackPoseProgress = isAttackState(state) ? motion.sample : undefined
            if (changed) {
                blendDuration = state === 'flinching' ? IMPACT_BLEND_DURATION : motion.continuation ? COMBO_MOTION.blendDuration : STATE_BLEND_DURATION
                blendFrom = currentKey === undefined || motion.seamless ? null : snapshotJoints(model)
                blendT = 0
                currentKey = frame.key
                lastProgress = frame.progress
                lastHolding = ctx.attackHolding
                if (isAttackState(state)) options?.onAttackEvent?.({time: 0, eventName: 'hitbox_off'})
            } else {
                if (ctx.attackHolding !== lastHolding) {
                    lastProgress = frame.progress
                } else {
                    fireRange(lastProgress, frame.progress, frame.events, options?.onAttackEvent)
                }
                lastProgress = frame.progress
                lastHolding = ctx.attackHolding
            }
            // 下一击的重心附加层与主轨同相，避免切段时胸口先弹回静止位。
            const visual = motion.sample > frame.progress && ctx.attackSegment
                ? resolveHumanoidFrame(state, {
                    ...ctx, attackPhase: 'windup', attackTotalProgress: motion.sample,
                    attackPhaseProgress: motion.sample / chargeSeekScale(ctx.attackSegment),
                }, locomotion) : frame
            const pose = evaluateProgressComposition(visual.graph, motion.sample, {
                restPose: visual.restPose,
                params: visual.params,
            })
            const upcoming = motion.blend > 0 && ctx.queuedAttack
                ? resolveHumanoidFrame(state, {
                    ...ctx, attackSegment: ctx.queuedAttack, attackPhase: 'windup', attackPhaseIndex: 0,
                    attackTotalProgress: motion.preview, attackPhaseProgress: motion.preview / chargeSeekScale(ctx.queuedAttack),
                    attackCharge: 0, queuedAttack: undefined,
                }, locomotion) : undefined
            const lead = upcoming && evaluateProgressComposition(upcoming.graph, upcoming.progress, {
                restPose: upcoming.restPose, params: upcoming.params,
            })
            writePose(pose, bridge, lead, motion.blend)
            if (blendFrom !== null) {
                blendT = applyJointBlend(blendFrom, blendT, dt, blendDuration)
                if (blendT >= blendDuration) blendFrom = null
            }
            // 脊柱和左右髋同属 root。连段和状态混合后共享骨盆平移，不把躯干俯仰传给腿。
            const pelvis = model.jointGroups.get('spine')!.position
            model.jointGroups.get('rightLegHip')!.position.copy(pelvis).x -= LEG_X_GAP
            model.jointGroups.get('leftLegHip')!.position.copy(pelvis).x += LEG_X_GAP
            model.updateDeform?.()
        },
    }
}
