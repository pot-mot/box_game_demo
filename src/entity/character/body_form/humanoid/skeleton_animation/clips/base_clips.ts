import {GAIT_SAMPLES} from '../../../common/support.ts'
import {Euler, Quaternion, Vector3} from 'three'
import type {BoneAnimationClip, BoneJointKeyframeRecord} from '../../../../../../skeleton/anim/types.ts'
import {buildCharacterSkeletonDefinition} from '../../skeleton/skeleton.ts'
import type {HoldMode} from '../../../../../../character/weapon/hold_mode.ts'
import {DEFAULT_HANDEDNESS, type Handedness} from '../../../../../../character/handedness.ts'
import {mirrorClip} from '../../../../../../skeleton/anim/mirror.ts'
import {CLIP_SAMPLE_FPS} from '../../state/constants.ts'
import {BASE_CLIP_META, BASE_POSE_SAMPLERS, HOLD_PERSISTENT_STATES, adjustArmsForHoldMode, orientShieldArms, type PoseState} from '../pose_fns.ts'
import {TWO_HANDED_HOLD_JOINTS, getTwoHandedHoldPose} from '../two_handed_hold.ts'
import {CHARACTER_JOINT_IDS, CHARACTER_JOINT_REST_POSITIONS, WALK_LEG_JOINTS, type CharacterJointId} from './rest_pose.ts'
export {CHARACTER_JOINT_IDS, CHARACTER_JOINT_REST_POSITIONS, WALK_LEG_JOINTS, type CharacterJointId} from './rest_pose.ts'

const restRotations = new Map(buildCharacterSkeletonDefinition().joints.map(joint =>
    [joint.id, new Quaternion().fromArray(joint.rotation)] as const))

/** 每个采样点只生成所需关节。挂点保留静止旋转，局部位移由骨盆轨道提供。 */
const jointRecord = (pose: PoseState, id: CharacterJointId, time: number): BoneJointKeyframeRecord => {
    const channels: Partial<Record<CharacterJointId, PoseState[keyof PoseState]>> = pose
    const channel = channels[id]
    const angles = channel && ('rotation' in channel ? channel.rotation : channel)
    const rotation = angles
        ? new Quaternion().setFromEuler(new Euler(angles.rx, angles.ry, angles.rz))
        : restRotations.get(id)!.clone()
    const position = new Vector3().fromArray(id === 'pelvis' ? pose.pelvis.position : CHARACTER_JOINT_REST_POSITIONS[id])
    return {time, position, rotation}
}

/**
 * 基础状态 clip 生成器：按固定采样率烘焙姿态公式为关键帧（运行时纯 clip 播放）。
 * horizontalSpeed 仅影响 falling（腿张开随速度，离散档）；行走步频由播放器 setSpeed 变速。
 * 循环动画采样 [0, duration]（含末帧，wrap 无缝由采样器处理）；非循环采样全程。
 */
/** 用指定关节子集烘焙基础状态 clip（分层：下半身/体态 与 上半身手臂分别生成） */
const buildBaseClipWithJoints = (
    state: keyof typeof BASE_POSE_SAMPLERS,
    jointIds: readonly CharacterJointId[],
    weaponHeld: boolean,
    horizontalSpeed: number,
    holdMode: HoldMode | undefined,
    shieldArms: readonly ('right' | 'left')[] = [],
    handedness: Handedness = DEFAULT_HANDEDNESS,
    blockArmOverride?: 'right' | 'left',
): BoneAnimationClip => {
    const meta = BASE_CLIP_META[state]
    const sampler = BASE_POSE_SAMPLERS[state]
    /* 格挡举盾手：主手盾优先（与 `updateShieldBlock` 的盾来源一致） */
    const blockArm: 'right' | 'left' | undefined = state !== 'blocking'
        ? undefined
        : blockArmOverride ?? (shieldArms.includes('right') ? 'right' : shieldArms.includes('left') ? 'left' : undefined)
    const frameCount = state === 'walking' || state === 'sprinting' ? GAIT_SAMPLES + 1 : Math.max(2, Math.round(meta.duration * CLIP_SAMPLE_FPS) + 1)
    const tracks = jointIds.map(jointId => {
        const records: BoneJointKeyframeRecord[] = []
        for (let i = 0; i < frameCount; i++) {
            const t = meta.duration * i / (frameCount - 1)
            const sampled = sampler(t, {
                weaponHeld,
                horizontalSpeed,
                ...(blockArm !== undefined ? {blockArm} : {}),
            })
            const pose = orientShieldArms(adjustArmsForHoldMode(sampled, holdMode, weaponHeld, state), shieldArms)
            records.push(jointRecord(pose, jointId, t))
        }
        return {
            targetId: jointId,
            /* 关键帧间插值：bezier_quad + none（线性） */
            interpolation: {type: 'bezier_quad', strategy: 'none'} as const,
            records,
        }
    })

    const clip: BoneAnimationClip = {
        name: `${state}${weaponHeld ? '_held' : ''}`,
        duration: meta.duration,
        loop: meta.loop,
        jointTracks: tracks,
        boneTracks: [],
        eventTracks: [],
    }
    /* 左撇子：对 canonical 姿态施加矢状面反射（左右关节互换 + 旋转共轭），离线烘焙零运行时开销 */
    return handedness === DEFAULT_HANDEDNESS ? clip : mirrorClip(clip)
}

/** 完整基础状态 clip（测试 / 工具用；生产走 canonical + 持握覆盖组合） */
export const buildBaseClip = (
    state: keyof typeof BASE_POSE_SAMPLERS,
    weaponHeld: boolean,
    horizontalSpeed = 0,
    handedness: Handedness = DEFAULT_HANDEDNESS,
): BoneAnimationClip =>
    buildBaseClipWithJoints(state, CHARACTER_JOINT_IDS, weaponHeld, horizontalSpeed, undefined, [], handedness)

/** falling 腿张开速度档（legSpread = min(speed,4)×0.04，取整档避免频繁切 clip） */
export const fallingSpeedTier = (horizontalSpeed: number): number =>
    Math.min(Math.max(Math.round(Math.min(horizontalSpeed, 4)), 0), 4)

/* ── 底盘行走叠加 clip 缓存（格挡 / 蓄力攻击时用行走步态覆盖双腿；仅依赖惯用手） ── */
const walkLegsClipCache = new Map<Handedness, BoneAnimationClip>()

/**
 * 腿部行走步态 clip（仅含 `WALK_LEG_JOINTS`）：格挡 / 蓄力攻击时与上半身姿态叠加，
 * 使下半身按水平速度摆腿。进度的步频由调用方按 `walkSpeedScale` 累加，故此处按基准速度 0 烘焙。
 */
export const getWalkLegsClip = (handedness: Handedness = DEFAULT_HANDEDNESS): BoneAnimationClip => {
    const cached = walkLegsClipCache.get(handedness)
    if (cached !== undefined) return cached
    const clip = buildBaseClipWithJoints('walking', WALK_LEG_JOINTS, false, 0, undefined, [], handedness)
    walkLegsClipCache.set(handedness, clip)
    return clip
}


/* ── 进度式组合用：规范基础 clip（不含持握/盾臂）与持握/盾臂覆盖 clip ── */

const HOLD_ARM_JOINTS: readonly CharacterJointId[] = [
    'leftArmShoulder', 'leftArmElbow', 'leftHandPivot', 'leftWristPivot', 'leftWeaponMount',
]

const canonicalClipCache = new Map<string, BoneAnimationClip>()

/** 规范基础 clip：只含基础姿态；持握/盾臂由覆盖组合提供 */
export const getCanonicalBaseClip = (
    state: keyof typeof BASE_POSE_SAMPLERS,
    weaponHeld: boolean,
    horizontalSpeed = 0,
    handedness: Handedness = DEFAULT_HANDEDNESS,
    blockArm?: 'right' | 'left',
): BoneAnimationClip => {
    const speedKey = state === 'falling' ? `:${fallingSpeedTier(horizontalSpeed)}` : ''
    const key = `${handedness}:${state}:${weaponHeld ? 'w' : 'n'}${speedKey}:${blockArm ?? ''}`
    const cached = canonicalClipCache.get(key)
    if (cached !== undefined) return cached
    const canonical = buildBaseClipWithJoints(
        state,
        CHARACTER_JOINT_IDS,
        weaponHeld,
        horizontalSpeed,
        undefined,
        [],
        DEFAULT_HANDEDNESS,
        blockArm,
    )
    const clip = handedness === DEFAULT_HANDEDNESS ? canonical : mirrorClip(canonical)
    canonicalClipCache.set(key, clip)
    return clip
}

const holdShieldClipCache = new Map<string, BoneAnimationClip>()

/**
 * 基础状态覆盖 clip（只含需要覆盖的关节）：
 * - 攀爬与收起武器状态不叠加；
 * - 双手共持（且无左手盾、处于 `HOLD_PERSISTENT_STATES`）：按武器默认持握姿态覆盖整套 10 个双臂关节，
 *   随 `chest` 整体运动，不因基础状态切换或混合而脱手；
 * - 双持：左臂戒备位；
 * - 盾臂：对应 weaponMount，大盾待机和移动时同步覆盖持盾肩。
 */
export const getHumanoidOverlayClip = (
    state: keyof typeof BASE_POSE_SAMPLERS,
    weaponHeld: boolean,
    holdMode: HoldMode,
    shieldArms: readonly ('right' | 'left')[],
    handedness: Handedness = DEFAULT_HANDEDNESS,
    weaponClassId?: string,
): BoneAnimationClip | undefined => {
    if (holdMode === 'sheathed' || state === 'ladder_mount' || state === 'ladder_climb' || state === 'ladder_dismount') return undefined
    const meta = BASE_CLIP_META[state]
    if (weaponHeld && holdMode === 'two_handed' && !shieldArms.includes('left') && HOLD_PERSISTENT_STATES.has(state)) {
        const key = `${handedness}:${state}:two_handed:${weaponClassId ?? ''}`
        const cached = holdShieldClipCache.get(key)
        if (cached !== undefined) return cached
        const pose = getTwoHandedHoldPose(weaponClassId)
        const tracks = TWO_HANDED_HOLD_JOINTS.map(jointId => {
            const [rx, ry, rz] = pose[jointId]
            const rotation = new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'XYZ'))
            const position = new Vector3().fromArray(CHARACTER_JOINT_REST_POSITIONS[jointId])
            return {
                targetId: jointId,
                interpolation: {type: 'linear'} as const,
                records: [
                    {time: 0, position: position.clone(), rotation: rotation.clone()},
                    {time: meta.duration, position, rotation},
                ],
            }
        })
        const clip: BoneAnimationClip = {
            name: `${state}_two_handed_hold`,
            duration: meta.duration,
            loop: meta.loop,
            jointTracks: tracks,
            boneTracks: [],
            eventTracks: [],
        }
        const result = handedness === DEFAULT_HANDEDNESS ? clip : mirrorClip(clip)
        holdShieldClipCache.set(key, result)
        return result
    }
    const includeHold = weaponHeld && holdMode === 'dual_wield' && !shieldArms.includes('left')
    const shieldJointIds: CharacterJointId[] = shieldArms.map(arm => arm === 'right' ? 'rightWeaponMount' : 'leftWeaponMount')
    // 大盾下缘接近脚底，走跑屈膝时先抬肩，再由同一姿态反解盾面朝向。
    const liftShield = weaponClassId === 'shield_large' && shieldArms.includes('right')
        && (state === 'idle' || state === 'walking' || state === 'sprinting')
    if (liftShield) shieldJointIds.push('rightArmShoulder')
    const jointIds = [...(includeHold ? HOLD_ARM_JOINTS : []), ...shieldJointIds]
    if (jointIds.length === 0) return undefined

    const shieldKey = shieldArms.length > 0 ? `:s${shieldArms.map(arm => arm[0]).join('')}` : ''
    const weaponKey = includeHold && weaponClassId !== undefined ? `:w${weaponClassId}` : ''
    const key = `${handedness}:${state}:${weaponHeld ? holdMode : 'n'}${shieldKey}${weaponKey}${liftShield ? ':lift' : ''}`
    const cached = holdShieldClipCache.get(key)
    if (cached !== undefined) return cached

    const sampler = BASE_POSE_SAMPLERS[state]
    const blockArm: 'right' | 'left' | undefined = state !== 'blocking'
        ? undefined
        : shieldArms.includes('right') ? 'right' : shieldArms.includes('left') ? 'left' : undefined
    const frameCount = state === 'walking' || state === 'sprinting' ? GAIT_SAMPLES + 1 : Math.max(2, Math.round(meta.duration * CLIP_SAMPLE_FPS) + 1)
    const tracks = jointIds.map(jointId => {
        const records: BoneJointKeyframeRecord[] = []
        for (let i = 0; i < frameCount; i++) {
            const t = meta.duration * i / (frameCount - 1)
            const sampled = sampler(t, {
                weaponHeld,
                horizontalSpeed: 0,
                ...(blockArm !== undefined ? {blockArm} : {}),
            })
            const held = includeHold
                ? adjustArmsForHoldMode(sampled, holdMode, weaponHeld, state)
                : sampled
            const raised = liftShield ? {
                ...held,
                rightArmShoulder: {...held.rightArmShoulder, rx: held.rightArmShoulder.rx - (state === 'sprinting' ? 0.52 : 0.41)},
            } : held
            const pose = shieldArms.length > 0 ? orientShieldArms(raised, shieldArms) : raised
            records.push(jointRecord(pose, jointId, t))
        }
        return {
            targetId: jointId,
            interpolation: {type: 'bezier_quad', strategy: 'none'} as const,
            records,
        }
    }).filter(track => track.records.length > 0)

    const clip: BoneAnimationClip = {
        name: `${state}_hold_shield`,
        duration: meta.duration,
        loop: meta.loop,
        jointTracks: tracks,
        boneTracks: [],
        eventTracks: [],
    }
    const result = handedness === DEFAULT_HANDEDNESS ? clip : mirrorClip(clip)
    holdShieldClipCache.set(key, result)
    return result
}
