import {impactLayer, isImpactState} from '../../common/skeleton_animation/impact.ts'
import {humanoidImpact, IMPACT_JOINTS} from './impact.ts'
import {suspensionLayer, suspensionStyle} from './suspended_motion.ts'
import {attackMoveWeight} from '../../common/support.ts'
import {yawDelta} from '../../../../../character/yaw.ts'
import {Euler} from 'three'
import type {AnimationContext} from '../../../appearance/types.ts'
import {isAttackState, type BaseClipState, type CharacterStateName} from '../../../../../character/state_machine/types.ts'
import {DEFAULT_HANDEDNESS, type Handedness} from '../../../../../character/handedness.ts'
import type {HoldMode} from '../../../../../character/weapon/hold_mode.ts'
import type {WeaponSwitchKind} from '../../../../../character/combat/types.ts'
import {isWindupStrike, phaseDurationOf, resolvePhases} from '../../../../../character/combat/attack_phases.ts'
import type {AttackSegment} from '../../../../../character/weapon/attack_chain.ts'
import {buildCharacterSkeletonDefinition} from '../skeleton/skeleton.ts'
import {skeletonFromDefinition} from '../../../../../skeleton/anim/serialization.ts'
import {type JointEulers, type JointPose} from '../../common/creature_runtime/pose.ts'
import {
    evaluateProgressComposition,
    type ProgressAnimationComposition,
    type ProgressAnimationEvent,
    type ProgressAnimationLeaf,
    type ProgressAnimationParams,
    type ProgressWeight,
    type ProgressAnimationLayer,
} from '../../common/skeleton_animation/progress_composition.ts'
import {createProgressClipLeaf} from '../../common/skeleton_animation/progress_clip_leaf.ts'
import {variantOfAnimationContext, type FormClipVariant} from '../../common/skeleton_animation/form_animation.ts'
import {
    CHARACTER_JOINT_REST_POSITIONS,
    WALK_LEG_JOINTS,
    getCanonicalBaseClip,
    getHumanoidOverlayClip,
    getWalkLegsClip,
} from './clips/base_clips.ts'
import {getAttackBodyClipById, getAttackSupportHandClip} from './clips/attack_clips.ts'
import {BASE_CLIP_META, BASE_POSE_SAMPLERS} from './pose_fns.ts'
import {locomotionScale} from '../../common/skeleton_animation/locomotion_progress.ts'
import {GAIT} from '../skeleton/support.ts'
import {walkSpeedScale} from '../../../appearance/constants.ts'
import {BODY_MOTION as MOTION, ENGAGED_WALK_MIN_SPEED, SUSPENSION} from '../state/constants.ts'

export interface HumanoidFrame {
    readonly key: string
    readonly graph: ProgressAnimationComposition
    readonly progress: number
    readonly params: ProgressAnimationParams
    readonly restPose: JointEulers
    readonly events: readonly ProgressAnimationEvent[]
}

const CHARGE_SEEK_FRACTION = 0.5

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

const numberParam = (params: ProgressAnimationParams, key: string, fallback: number): number => {
    const value = params[key]
    return typeof value === 'number' ? value : fallback
}

const vectorParam = (
    params: ProgressAnimationParams,
    key: string,
    fallback: readonly [number, number, number],
): readonly [number, number, number] => {
    const value = params[key]
    return Array.isArray(value)
        ? [value[0], value[1], value[2]]
        : fallback
}

const restPose: JointEulers = (() => {
    const pose = skeletonFromDefinition(buildCharacterSkeletonDefinition()).readPose()
    const out: Record<string, JointPose> = {}
    for (const [jointId, jointPose] of pose.jointPoses) {
        const euler = new Euler().setFromQuaternion(jointPose.rotation, 'XYZ')
        out[jointId] = {
            rotation: [euler.x, euler.y, euler.z],
            position: [jointPose.position.x, jointPose.position.y, jointPose.position.z],
        }
    }
    return out
})()

const restRotation = (jointId: string): readonly [number, number, number] => {
    const pose = restPose[jointId]
    if (pose === undefined) return [0, 0, 0]
    return 'rotation' in pose ? pose.rotation : pose
}

const shieldArmsOf = (hands: Readonly<{main: boolean; off: boolean}>): readonly ('right' | 'left')[] => {
    if (hands.main) return hands.off ? ['right', 'left'] : ['right']
    return hands.off ? ['left'] : []
}

export const chargeSeekScale = (segment: AttackSegment): number => {
    const phases = resolvePhases(segment.phases)
    if (!isWindupStrike(phases)) return CHARGE_SEEK_FRACTION
    const total = segment.duration + segment.recovery
    if (total <= 0) return CHARGE_SEEK_FRACTION
    return phaseDurationOf(phases[0], segment.duration, segment.recovery) / total
}

const baseProgress = (state: BaseClipState, ctx: AnimationContext, cycleProgress?: number): number => {
    if (cycleProgress !== undefined) {
        return cycleProgress - Math.floor(cycleProgress)
    }
    if ((state === 'walking' || state === 'sprinting') && ctx.strideProgress !== undefined) return ctx.strideProgress
    const meta = BASE_CLIP_META[state]
    const duration = ctx.stateDuration ?? meta.duration
    const speedScale = state === 'walking' || state === 'sprinting' || state === 'swimming' || state === 'fast_swimming'
        ? locomotionScale(state, ctx.horizontalSpeed, GAIT) : 1
    const raw = duration > 0 ? (ctx.stateTime * speedScale) / duration : 0
    return meta.loop ? raw - Math.floor(raw) : clamp01(raw)
}

const attackProgress = (ctx: AnimationContext): number => {
    const segment = ctx.attackSegment
    if (segment === undefined) return 0
    if (ctx.attackHolding) return clamp01(ctx.attackCharge * chargeSeekScale(segment))
    return clamp01(ctx.attackTotalProgress)
}

const switchKindCodeOf = (kind: WeaponSwitchKind | undefined): number =>
    kind === 'sheath' ? 1 : kind === 'draw' ? 2 : kind === 'creature_stance' ? 3 : 0

/** 关键帧负责主姿态，附加层只调整重心和头部反向补偿。 */
const bodyPitch = (state: CharacterStateName, ctx: AnimationContext, progress: number): number => {
    const pulse = Math.sin(progress * Math.PI)
    const wave = Math.sin(progress * 2 * Math.PI)
    const phase = Math.sin(clamp01(ctx.attackPhaseProgress) * Math.PI)
    switch (state) {
        case 'idle': return wave * MOTION.breath
        case 'walking':
        case 'sprinting': return 0
        case 'blocking': return MOTION.brace + wave * MOTION.breath
        case 'swimming':
        case 'floating': return wave * MOTION.stroke
        case 'flying': return wave * MOTION.breath
        case 'jumping': return -pulse * MOTION.rise
        case 'falling': return MOTION.rise * clamp01(-(ctx.verticalSpeed ?? 0) / MOTION.landingSpeed)
        case 'flinching':
        case 'guard_broken': return -wave * MOTION.recoil
        case 'rolling':
        case 'getting_up': return pulse * MOTION.brace
        case 'knockdown':
        case 'dying': return pulse * MOTION.release
        case 'interacting': return pulse * MOTION.rise
        case 'attacking':
        case 'swim_attacking':
        case 'air_attacking': {
            // 满蓄力保持时不僵住，叠加持续呼吸起伏（不改变 attackProgress，松开仍无缝接续）。
            const holdBreath = ctx.attackHolding && ctx.attackCharge >= 0.999
                ? Math.sin(ctx.stateTime * Math.PI * 2 * 1.3) * MOTION.breath * 2.2
                : 0
            if (ctx.attackPhase === 'windup') return -phase * MOTION.recoil + holdBreath
            if (ctx.attackPhase === 'strike') return phase * MOTION.force
            if (ctx.attackPhase === 'recovery') return -phase * MOTION.release
            return holdBreath
        }
        default: return 0
    }
}

const buildParams = (state: CharacterStateName, ctx: AnimationContext, stateProgress: number, walkProgress: number): ProgressAnimationParams => {
    const facingYaw = ctx.facingYaw ?? 0
    const aim = ctx.aimDirection ?? {x: Math.sin(facingYaw), y: 0, z: Math.cos(facingYaw)}
    const water = state === 'swim_attacking' || state === 'floating'
    const cycle = state === 'swim_attacking' ? walkProgress
        : state === 'air_attacking' ? ctx.stateTime / BASE_CLIP_META.flying.duration : stateProgress
    return {
        suspensionProgress: (cycle * (water ? SUSPENSION.waterCycles : SUSPENSION.flightCycles)) % 1,
        mirror: ctx.humanoid?.handedness === 'left' ? -1 : 1,
        pitch: bodyPitch(state, ctx, stateProgress),
        horizontalSpeed: ctx.horizontalSpeed,
        verticalSpeed: ctx.verticalSpeed ?? 0,
        turnRate: ctx.turnRate ?? 0,
        facingYaw,
        aimDirection: [aim.x, aim.y, aim.z],
        attackCharge: ctx.attackCharge,
        attackTotalProgress: ctx.attackTotalProgress,
        stateProgress,
        impactSide: ctx.impact?.side ?? 0,
        impactForward: ctx.impact?.forward ?? -1,
        walkProgress,
        weaponSwitchProgress: ctx.weaponSwitchProgress ?? -1,
        weaponSwitchKindCode: switchKindCodeOf(ctx.weaponSwitchKind),
    }
}

/** 人形武器持握 / 收拔刀切换过渡控制关节 */
const WEAPON_SWITCH_JOINTS = [
    'spine',
    'chest',
    'rightArmShoulder',
    'rightArmElbow',
    'rightWeaponMount',
    'leftArmShoulder',
    'leftArmElbow',
    'leftWeaponMount',
] as const

const weaponSwitchWeight = (params: ProgressAnimationParams): number => {
    const p = numberParam(params, 'weaponSwitchProgress', -1)
    if (p < 0 || p > 1) return 0
    return Math.sin(Math.PI * p)
}

const weaponSwitchLeafCache = new Map<Handedness, ProgressAnimationLeaf>()

const getWeaponSwitchLeaf = (handedness: Handedness): ProgressAnimationLeaf => {
    const cached = weaponSwitchLeafCache.get(handedness)
    if (cached !== undefined) return cached
    const mirror = handedness === 'left' ? -1 : 1
    const leaf: ProgressAnimationLeaf = {
        id: `humanoid:weapon_switch:${handedness}`,
        joints: WEAPON_SWITCH_JOINTS,
        sample: (progress, params) => {
            const p = clamp01(progress)
            const kindCode = numberParam(params, 'weaponSwitchKindCode', 0)
            /* bell 曲线：中点 p=0.5 触及背部挂点峰值 */
            const reach = Math.sin(Math.PI * p)
            const spine = restRotation('spine')
            const chest = restRotation('chest')
            const rSh = restRotation('rightArmShoulder')
            const rEl = restRotation('rightArmElbow')
            const rWp = restRotation('rightWeaponMount')
            const lSh = restRotation('leftArmShoulder')
            const lEl = restRotation('leftArmElbow')
            const lWp = restRotation('leftWeaponMount')
            const isSheathOrDraw = kindCode === 1 || kindCode === 2
            const spineTwist = (isSheathOrDraw ? 0.14 : 0.08) * reach * mirror
            const mainArmLift = isSheathOrDraw ? -2.15 * reach : -0.85 * reach
            const mainArmAbduct = isSheathOrDraw ? 0.42 * reach * mirror : -0.35 * reach * mirror
            const mainElbow = isSheathOrDraw ? -1.45 * reach : -0.95 * reach
            const offArmLift = isSheathOrDraw ? -2.0 * reach : -1.85 * reach
            const offArmAbduct = isSheathOrDraw ? -0.38 * reach * mirror : -0.3 * reach * mirror
            const offElbow = isSheathOrDraw ? -1.35 * reach : -1.25 * reach
            return {
                spine: {
                    rotation: [spine[0] + 0.03 * reach, spine[1] + spineTwist * 0.5, spine[2]],
                    position: CHARACTER_JOINT_REST_POSITIONS.spine,
                },
                chest: {
                    rotation: [chest[0] + 0.03 * reach, chest[1] + spineTwist * 0.5, chest[2]],
                    position: CHARACTER_JOINT_REST_POSITIONS.chest,
                },
                rightArmShoulder: {
                    rotation: [rSh[0] + (handedness === 'left' ? offArmLift : mainArmLift), rSh[1], rSh[2] + (handedness === 'left' ? offArmAbduct : mainArmAbduct)],
                    position: CHARACTER_JOINT_REST_POSITIONS.rightArmShoulder,
                },
                rightArmElbow: {
                    rotation: [rEl[0] + (handedness === 'left' ? offElbow : mainElbow), rEl[1], rEl[2]],
                    position: CHARACTER_JOINT_REST_POSITIONS.rightArmElbow,
                },
                rightWeaponMount: {
                    rotation: [rWp[0] + 0.25 * reach, rWp[1], rWp[2]],
                    position: CHARACTER_JOINT_REST_POSITIONS.rightWeaponMount,
                },
                leftArmShoulder: {
                    rotation: [lSh[0] + (handedness === 'left' ? mainArmLift : offArmLift), lSh[1], lSh[2] + (handedness === 'left' ? mainArmAbduct : offArmAbduct)],
                    position: CHARACTER_JOINT_REST_POSITIONS.leftArmShoulder,
                },
                leftArmElbow: {
                    rotation: [lEl[0] + (handedness === 'left' ? mainElbow : offElbow), lEl[1], lEl[2]],
                    position: CHARACTER_JOINT_REST_POSITIONS.leftArmElbow,
                },
                leftWeaponMount: {
                    rotation: [lWp[0] + 0.25 * reach, lWp[1], lWp[2]],
                    position: CHARACTER_JOINT_REST_POSITIONS.leftWeaponMount,
                },
            }
        },
    }
    weaponSwitchLeafCache.set(handedness, leaf)
    return leaf
}

const FALLING_LEGS_LEAF: ProgressAnimationLeaf = {
    id: 'humanoid:falling_legs',
    joints: WALK_LEG_JOINTS,
    sample: (progress, params) => {
        const pose = BASE_POSE_SAMPLERS.falling(progress * BASE_CLIP_META.falling.duration, {
            weaponHeld: false,
            horizontalSpeed: numberParam(params, 'horizontalSpeed', 0),
            verticalSpeed: numberParam(params, 'verticalSpeed', 0),
        })
        const out: Record<string, JointPose> = {}
        const setLeg = (jointId: 'rightLegHip' | 'rightLegKnee' | 'leftLegHip' | 'leftLegKnee'): void => {
            const euler = pose[jointId]
            out[jointId] = {
                rotation: [euler.rx, euler.ry, euler.rz],
                position: CHARACTER_JOINT_REST_POSITIONS[jointId],
            }
        }
        setLeg('rightLegHip')
        setLeg('rightLegKnee')
        setLeg('leftLegHip')
        setLeg('leftLegKnee')
        return out
    },
}

const TURN_AIM_LEAF: ProgressAnimationLeaf = {
    id: 'humanoid:turn_aim',
    joints: ['spine', 'chest', 'headNeck', 'head'],
    sample: (_progress, params) => {
        const turn = Math.max(-8, Math.min(8, numberParam(params, 'turnRate', 0)))
        const facing = numberParam(params, 'facingYaw', 0)
        const aim = vectorParam(params, 'aimDirection', [0, 0, 1])
        const delta = yawDelta(Math.atan2(aim[0], aim[2]), facing)
        const pitch = numberParam(params, 'pitch', 0)
        const spine = restRotation('spine')
        const chest = restRotation('chest')
        const neck = restRotation('headNeck')
        const head = restRotation('head')
        return {
            spine: {
                rotation: [spine[0] + pitch * 0.5, spine[1] + delta * 0.015, spine[2] - turn * 0.0075],
                position: CHARACTER_JOINT_REST_POSITIONS.spine,
            },
            chest: {
                rotation: [chest[0] + pitch * 0.5, chest[1] + delta * 0.015, chest[2] - turn * 0.0075],
                position: CHARACTER_JOINT_REST_POSITIONS.chest,
            },
            headNeck: {
                rotation: [neck[0] - pitch * MOTION.counter * 0.5, neck[1] + delta * 0.05, neck[2] + turn * 0.005],
                position: CHARACTER_JOINT_REST_POSITIONS.headNeck,
            },
            head: {
                rotation: [head[0] - pitch * MOTION.counter * 0.5, head[1] + delta * 0.05, head[2] + turn * 0.005],
                position: CHARACTER_JOINT_REST_POSITIONS.head,
            },
        }
    },
}

const TURN_AIM_LAYER = {source: TURN_AIM_LEAF, from: 0, to: 1, weight: 1, mode: 'additive' as const}

const moveWeight = (params: ProgressAnimationParams): number =>
    clamp01((numberParam(params, 'horizontalSpeed', 0) - ENGAGED_WALK_MIN_SPEED) / MOTION.footBlendSpeed)

const baseGraphCache = new Map<string, ProgressAnimationComposition>()

const baseGraph = (
    state: BaseClipState,
    variant: FormClipVariant,
): {graph: ProgressAnimationComposition; key: string} => {
    const weaponHeld = variant.weaponHeld
    const holdMode: HoldMode = variant.holdMode ?? 'one_handed'
    const handedness: Handedness = variant.handedness ?? DEFAULT_HANDEDNESS
    const shieldArms = shieldArmsOf(variant.shieldHands ?? {main: false, off: false})
    const overlayClip = isImpactState(state) || state === 'drinking' ? undefined
        : getHumanoidOverlayClip(state, weaponHeld, holdMode, shieldArms, handedness, variant.weaponClassId)
    const overlayJoints = overlayClip?.jointTracks.map(track => track.targetId) ?? []
    const fallingJoints = state === 'falling' ? WALK_LEG_JOINTS : []
    const blockedJoints = new Set([...overlayJoints, ...fallingJoints])
    const bodyJointWeights: Record<string, ProgressWeight> = Object.fromEntries(
        [...blockedJoints].map(jointId => [jointId, 0]),
    )
    if (state === 'blocking') {
        for (const jointId of WALK_LEG_JOINTS) bodyJointWeights[jointId] = params => 1 - moveWeight(params)
    }
    /* 武器切换过渡期间，将切换层涉及关节的常规权重乘以 (1 - w)，确保中点 p=0.5 时切换层达 100% */
    const baseSwitchWeight: ProgressWeight = state === 'drinking' ? 0 : weaponSwitchWeight
    const switchKeepWeight: ProgressWeight = params => 1 - (typeof baseSwitchWeight === 'number' ? baseSwitchWeight : baseSwitchWeight(params))
    for (const jointId of WEAPON_SWITCH_JOINTS) {
        if (blockedJoints.has(jointId)) continue
        bodyJointWeights[jointId] = switchKeepWeight
    }
    const overlayJointWeights: Record<string, ProgressWeight> = {}
    for (const jointId of WEAPON_SWITCH_JOINTS) {
        if (overlayJoints.includes(jointId)) overlayJointWeights[jointId] = switchKeepWeight
    }
    const key = `base:${state}:${weaponHeld ? 'w' : 'n'}:${holdMode}:${shieldArms.map(arm => arm[0]).join('')}:${handedness}:${variant.weaponClassId ?? ''}`
    const cached = baseGraphCache.get(key)
    if (cached !== undefined) return {graph: cached, key}
    const blockArm = state === 'blocking'
        ? (shieldArms.includes('right') ? 'right' : shieldArms.includes('left') ? 'left' : undefined)
        : undefined
    const bodyClip = getCanonicalBaseClip(state, weaponHeld, 0, handedness, variant.weaponClassId, false, blockArm, holdMode === 'two_handed')
    const impact = impactLayer(state, IMPACT_JOINTS, humanoidImpact, bodyJointWeights)
    const layers: ProgressAnimationLayer[] = [{
        source: createProgressClipLeaf(`humanoid:body:${key}`, bodyClip),
        from: 0,
        to: 1,
        weight: 1,
        ...(Object.keys(bodyJointWeights).length > 0 ? {jointWeights: bodyJointWeights} : {}),
        mode: 'normal',
    }]
    if (overlayClip !== undefined) {
        layers.push({
            source: createProgressClipLeaf(`humanoid:overlay:${key}`, overlayClip),
            from: 0,
            to: 1,
            weight: 1,
            ...(Object.keys(overlayJointWeights).length > 0 ? {jointWeights: overlayJointWeights} : {}),
            mode: 'normal',
        })
    }
    if (state === 'floating' || state === 'flying') layers.push(suspensionLayer(state === 'floating'))
    if (state === 'falling') {
        layers.push({source: FALLING_LEGS_LEAF, from: 0, to: 1, weight: 1, mode: 'normal'})
    }
    if (state === 'blocking') {
        const legsClip = getWalkLegsClip(handedness)
        layers.push({
            source: createProgressClipLeaf(`humanoid:blocking_legs:${handedness}`, legsClip, {joints: WALK_LEG_JOINTS}),
            from: 0,
            to: 1,
            weight: moveWeight,
            progress: params => numberParam(params, 'walkProgress', 0),
            mode: 'normal',
        })
    }
    /* 武器持握 / 收拔刀切换过渡层（仅在 weaponSwitchProgress ∈ [0,1] 时按 sin(πp) 权重介入上半身，不影响脚步） */
    layers.push({
        source: getWeaponSwitchLeaf(handedness),
        from: 0,
        to: 1,
        weight: baseSwitchWeight,
        progress: params => clamp01(numberParam(params, 'weaponSwitchProgress', 0)),
        mode: 'normal',
    })
    const isClimbState = state === 'ladder_mount' || state === 'ladder_climb' || state === 'ladder_dismount'
    if (impact) layers.push(impact)
    else if (!isClimbState) layers.push(TURN_AIM_LAYER)
    const graph: ProgressAnimationComposition = {id: `humanoid:${key}`, layers}
    baseGraphCache.set(key, graph)
    return {graph, key}
}

interface AttackGraphEntry {
    readonly graph: ProgressAnimationComposition
    readonly events: readonly ProgressAnimationEvent[]
}

const attackGraphCache = new Map<string, AttackGraphEntry>()

const attackGraph = (
    ctx: AnimationContext,
    variant: FormClipVariant,
    inWater: boolean,
): AttackGraphEntry & {key: string} => {
    const segment = ctx.attackSegment
    if (segment === undefined) {
        const base = baseGraph('idle', variant)
        return {graph: base.graph, key: base.key, events: []}
    }
    const handedness: Handedness = variant.handedness ?? DEFAULT_HANDEDNESS
    const key = `attack:${segment.poseId}:${handedness}:${inWater ? 'swim' : 'land'}`
    // 步态可在同一招内变化。切换组合图时保持段键，避免重播命中事件。
    const sprint = !inWater && ctx.attackGait === 'sprinting'
    const suspended = inWater || segment.key === 'air'
    const style = suspended ? suspensionStyle(variant.weaponClassId) : undefined
    const cacheKey = key + (sprint ? ':run' : '') + (style ? ':' + style : '')
    const cached = attackGraphCache.get(cacheKey)
    if (cached !== undefined) return {...cached, key}

    const bodyClip = getAttackBodyClipById(segment.poseId, handedness)
    const supportClip = getAttackSupportHandClip(segment.poseId, handedness)
    const legsClip = inWater
        ? getCanonicalBaseClip('floating', false, 0, handedness)
        : sprint ? getCanonicalBaseClip('sprinting', false, 0, handedness) : getWalkLegsClip(handedness)
    const supportJoints = supportClip?.jointTracks.map(track => track.targetId) ?? []
    const bodyJointWeights: Record<string, ProgressWeight> = {}
    for (const jointId of supportJoints) bodyJointWeights[jointId] = 0
    const legWeight = (params: ProgressAnimationParams) => numberParam(params, 'attackMove', 0)
    if (inWater) {
        for (const jointId of WALK_LEG_JOINTS) bodyJointWeights[jointId] = 0
    } else {
        for (const jointId of WALK_LEG_JOINTS) bodyJointWeights[jointId] = params => 1 - legWeight(params)
    }

    const layers: ProgressAnimationLayer[] = [{
        source: createProgressClipLeaf(`humanoid:attack_body:${segment.poseId}`, bodyClip),
        from: 0,
        to: 1,
        weight: 1,
        jointWeights: bodyJointWeights,
        mode: 'normal',
    }]
    if (supportClip !== undefined) {
        layers.push({
            source: createProgressClipLeaf(`humanoid:attack_support:${segment.poseId}`, supportClip),
            from: 0,
            to: 1,
            weight: 1,
            mode: 'normal',
        })
    }
    layers.push({
        source: createProgressClipLeaf(
            inWater ? `humanoid:swim_attack_legs:${segment.poseId}` : `humanoid:attack_legs:${segment.poseId}`,
            legsClip,
            {joints: WALK_LEG_JOINTS},
        ),
        from: 0,
        to: 1,
        weight: inWater ? 1 : legWeight,
        progress: params => numberParam(params, 'walkProgress', 0),
        mode: 'normal',
    })
    if (style) layers.push(suspensionLayer(inWater, segment.poseId, style))
    layers.push(TURN_AIM_LAYER)

    const events: ProgressAnimationEvent[] = bodyClip.eventTracks
        .flatMap(track => track.records)
        .map(record => ({
            progress: bodyClip.duration > 0 ? clamp01(record.time / bodyClip.duration) : 0,
            eventName: record.eventName,
            ...(record.params !== undefined ? {params: record.params} : {}),
        }))
        .sort((a, b) => a.progress - b.progress)
    const entry: AttackGraphEntry = {graph: {id: `humanoid:${cacheKey}`, layers}, events}
    attackGraphCache.set(cacheKey, entry)
    return {...entry, key}
}

/** 解析人形当前帧：组合图 + 根 progress + 参数 + 事件 */
export const resolveHumanoidFrame = (state: CharacterStateName, ctx: AnimationContext, cycleProgress?: number): HumanoidFrame => {
    const variant = variantOfAnimationContext(ctx)
    if (isAttackState(state)) {
        const inWater = state === 'swim_attacking'
        const resolved = attackGraph(ctx, variant, inWater)
        const onGround = ctx.attackGait ? ctx.attackGait !== 'air' : state === 'attacking'
        const progress = attackProgress(ctx)
        const legsDuration = inWater
            ? BASE_CLIP_META.floating.duration
            : getWalkLegsClip(variant.handedness ?? DEFAULT_HANDEDNESS).duration
        const walkProgress = legsDuration > 0
            ? (inWater
                ? cycleProgress ?? (ctx.stateTime / legsDuration) % 1
                : (ctx.stateTime * walkSpeedScale(ctx.horizontalSpeed) / legsDuration) % 1)
            : 0
        return {
            key: resolved.key,
            graph: resolved.graph,
            progress,
            params: {
                ...buildParams(state, ctx, progress, inWater ? walkProgress : ctx.strideProgress ?? walkProgress),
                airborne: onGround ? 0 : 1,
                attackMove: onGround ? attackMoveWeight(ctx.horizontalSpeed) : 0,
            },
            restPose,
            events: resolved.events,
        }
    }
    const resolved = baseGraph(state, variant)
    const progress = baseProgress(state, ctx, cycleProgress)
    const walkClip = getWalkLegsClip(variant.handedness ?? DEFAULT_HANDEDNESS)
    const walkProgress = state === 'blocking' && walkClip.duration > 0
        ? (ctx.stateTime * walkSpeedScale(ctx.horizontalSpeed) / walkClip.duration) % 1
        : 0
    return {
        key: resolved.key,
        graph: resolved.graph,
        progress,
        params: buildParams(state, ctx, progress, state === 'blocking' ? ctx.strideProgress ?? walkProgress : walkProgress),
        restPose,
        events: [],
    }
}

/** V2 骨架中 `pelvis` 已作为双腿与躯干的共同父级，直接返回组合求值结果。 */
export const sampleHumanoidPose = (frame: HumanoidFrame): JointEulers =>
    evaluateProgressComposition(frame.graph, frame.progress, {restPose: frame.restPose, params: frame.params})

/** 供测试/调试直接求值当前帧 */
export const evaluateHumanoidFrame = (state: CharacterStateName, ctx: AnimationContext): JointEulers => {
    const frame = resolveHumanoidFrame(state, ctx)
    return sampleHumanoidPose(frame)
}
