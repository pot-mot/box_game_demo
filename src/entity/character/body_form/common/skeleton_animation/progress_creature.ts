import {impactLayer, isImpactState} from './impact.ts'
import {creatureImpact} from './creature_impact.ts'
import type {GroundGait} from '../support.ts'
import {yawDelta} from '../../../../../character/yaw.ts'
import {Euler, Quaternion, Vector3} from 'three'
import type {AppearanceSystem, AppearanceSystemOptions, AnimationContext, CreatureModel} from '../../../appearance/types.ts'
import {createCharacterSkeletonBridge} from '../../../appearance/skeleton_bridge.ts'
import {applyJointBlend, snapshotJoints, type JointSnapshot} from '../../../appearance/joint_blend.ts'
import {IMPACT_BLEND_DURATION, STATE_BLEND_DURATION} from '../../../appearance/constants.ts'
import {isAttackState, type BaseClipState, type CharacterStateName} from '../../../../../character/state_machine/types.ts'
import type {WeaponSwitchKind} from '../../../../../character/combat/types.ts'
import {segmentTotalDuration, type AttackSegment} from '../../../../../character/weapon/attack_chain.ts'
import type {BoneAnimationClip, BoneEventRecord} from '../../../../../skeleton/anim/types.ts'
import type {SkeletonDefinition} from '../../../../../skeleton/anim/serialization.ts'
import {skeletonFromDefinition} from '../../../../../skeleton/anim/serialization.ts'
import type {SkeletonPose} from '../../../../../skeleton/skeleton.ts'
import type {JointEulers, JointPose} from '../creature_runtime/pose.ts'
import {isPoseWithPosition} from '../creature_runtime/pose.ts'
import {segmentPhaseRatios} from '../creature_runtime/timing.ts'
import {
    evaluateProgressComposition,
    type ProgressAnimationComposition,
    type ProgressAnimationEvent,
    type ProgressAnimationLeaf,
    type ProgressAnimationLayer,
    type ProgressWeight,
    type ProgressAnimationParams,
} from './progress_composition.ts'
import {createLocomotionProgress, DEFAULT_WALK_STATES, locomotionScale} from './locomotion_progress.ts'
import {createProgressClipLeaf} from './progress_clip_leaf.ts'
import {createPoseWriter} from './progress_pose.ts'
import type {FormAnimation, FormPreviewRequest} from './form_animation.ts'
import {bakeProgressPreviewClip} from './preview.ts'

export interface CreatureProgressConfig {
    readonly skeleton: () => SkeletonDefinition
    readonly baseClip: (state: BaseClipState) => BoneAnimationClip
    readonly attackClip: (segment: AttackSegment) => BoneAnimationClip
    /** 转向 / 瞄准 additive 层使用的关节；缺省不生成该层 */
    readonly turnAim?: {readonly body: string; readonly neck: string; readonly head: string}
    /** falling 垂直速度收腿的关节（髋 / 膝）；缺省不生成该层 */
    readonly fallingJoints?: readonly string[]
    /** 由装备控制的挂点（如 mouthMount）：动画不得覆盖其装备旋转；碰撞节点不在此列 */
    readonly preservedJoints?: readonly string[]
    /** 受速度驱动的步态状态；缺省包含走跑、水平游泳与主动升降 */
    /** 走跑循环按实际位移推进，支持慢行和缩放。 */
    readonly gait?: GroundGait
    readonly walkStates?: readonly BaseClipState[]
    /** 攻击模组切换过渡层（纯 progress 驱动，无时间字段） */
    readonly weaponSwitch?: {
        readonly joints: readonly string[]
        readonly sample: (progress: number, kind: WeaponSwitchKind, rest: JointEulers) => JointEulers
    }
    /** 水中攻击时用于持续划水的下肢 / 尾部关节（按 floating clip 叠加） */
    readonly swimAttackLegs?: readonly string[]
}

interface CreatureRest {
    readonly skeletonPose: SkeletonPose
    readonly eulers: JointEulers
}

export interface CreatureFrame {
    readonly key: string
    readonly graph: ProgressAnimationComposition
    readonly progress: number
    readonly params: ProgressAnimationParams
    readonly restPose: JointEulers
    readonly events: readonly ProgressAnimationEvent[]
}

const restCache = new WeakMap<CreatureProgressConfig, CreatureRest>()
const graphCache = new WeakMap<CreatureProgressConfig, {
    readonly base: Map<string, ProgressAnimationComposition>
    readonly attack: Map<string, {graph: ProgressAnimationComposition; events: readonly ProgressAnimationEvent[]}>
}>()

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
    return Array.isArray(value) ? [value[0], value[1], value[2]] : fallback
}

const restOf = (config: CreatureProgressConfig): CreatureRest => {
    const cached = restCache.get(config)
    if (cached !== undefined) return cached
    const skeletonPose = skeletonFromDefinition(config.skeleton()).readPose()
    const preserved = new Set(config.preservedJoints ?? [])
    const eulers: Record<string, JointPose> = {}
    for (const [jointId, jointPose] of skeletonPose.jointPoses) {
        if (preserved.has(jointId)) continue
        const euler = new Euler().setFromQuaternion(jointPose.rotation, 'XYZ')
        eulers[jointId] = {
            rotation: [euler.x, euler.y, euler.z],
            position: [jointPose.position.x, jointPose.position.y, jointPose.position.z],
        }
    }
    const rest = {skeletonPose, eulers}
    restCache.set(config, rest)
    return rest
}

const restRotation = (rest: JointEulers, jointId: string): readonly [number, number, number] => {
    const pose = rest[jointId]
    if (pose === undefined) return [0, 0, 0]
    return 'rotation' in pose ? pose.rotation : pose
}

const switchKindCodeOf = (kind: WeaponSwitchKind | undefined): number =>
    kind === 'sheath' ? 1 : kind === 'draw' ? 2 : kind === 'creature_stance' ? 3 : 0

const switchKindFromCode = (code: number): WeaponSwitchKind =>
    code === 1 ? 'sheath' : code === 2 ? 'draw' : code === 3 ? 'creature_stance' : 'regrip'

const buildParams = (ctx: AnimationContext, stateProgress: number, swimProgress = 0): ProgressAnimationParams => {
    const facingYaw = ctx.facingYaw ?? 0
    const aim = ctx.aimDirection ?? {x: Math.sin(facingYaw), y: 0, z: Math.cos(facingYaw)}
    return {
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
        swimProgress,
        holdBreath: ctx.attackHolding && ctx.attackCharge >= 0.999
            ? Math.sin(ctx.stateTime * Math.PI * 2 * 1.3) * 0.032
            : 0,
        weaponSwitchProgress: ctx.weaponSwitchProgress ?? -1,
        weaponSwitchKindCode: switchKindCodeOf(ctx.weaponSwitchKind),
    }
}

const creatureWeaponSwitchWeight = (params: ProgressAnimationParams): number => {
    const p = numberParam(params, 'weaponSwitchProgress', -1)
    if (p < 0 || p > 1) return 0
    return Math.sin(Math.PI * p)
}

const creatureWeaponSwitchLeaf = (config: CreatureProgressConfig, rest: JointEulers): ProgressAnimationLeaf | undefined => {
    const sw = config.weaponSwitch
    if (sw === undefined || sw.joints.length === 0) return undefined
    return {
        id: 'creature:weapon_switch',
        joints: sw.joints,
        sample: (progress, params) => {
            const kind = switchKindFromCode(numberParam(params, 'weaponSwitchKindCode', 3))
            return sw.sample(clamp01(progress), kind, rest)
        },
    }
}

const walkStatesOf = (config: CreatureProgressConfig): readonly BaseClipState[] =>
    config.walkStates ?? DEFAULT_WALK_STATES

const baseProgress = (
    state: BaseClipState,
    clip: BoneAnimationClip,
    ctx: AnimationContext,
    config: CreatureProgressConfig,
    locomotionProgress?: number,
    climbProgress?: number,
): number => {
    if (state === 'ladder_climb' && climbProgress !== undefined) {
        return climbProgress - Math.floor(climbProgress)
    }
    const duration = ctx.stateDuration ?? clip.duration
    const isWalk = walkStatesOf(config).includes(state)
    const raw = duration > 0
        ? (isWalk && locomotionProgress !== undefined
            ? locomotionProgress
            : (ctx.stateTime * (isWalk ? locomotionScale(state, ctx.horizontalSpeed) : 1)) / duration)
        : 0
    return clip.loop ? raw - Math.floor(raw) : clamp01(raw)
}

const attackProgress = (ctx: AnimationContext): number => {
    const segment = ctx.attackSegment
    if (segment === undefined) return 0
    if (ctx.attackHolding) return clamp01(ctx.attackCharge * segmentPhaseRatios(segment).windupEnd)
    return clamp01(ctx.attackTotalProgress)
}

const turnAimLeaf = (config: CreatureProgressConfig, rest: JointEulers): ProgressAnimationLeaf | undefined => {
    const joints = config.turnAim
    if (joints === undefined) return undefined
    return {
        id: 'creature:turn_aim',
        joints: [joints.body, joints.neck, joints.head],
        sample: (_progress, params) => {
            const turn = Math.max(-8, Math.min(8, numberParam(params, 'turnRate', 0)))
            const facing = numberParam(params, 'facingYaw', 0)
            const aim = vectorParam(params, 'aimDirection', [0, 0, 1])
            const delta = yawDelta(Math.atan2(aim[0], aim[2]), facing)
            const body = restRotation(rest, joints.body)
            const neck = restRotation(rest, joints.neck)
            const head = restRotation(rest, joints.head)
            const breath = numberParam(params, 'holdBreath', 0)
            return {
                [joints.body]: [body[0] + breath, body[1] + delta * 0.03, body[2] - turn * 0.012],
                [joints.neck]: [neck[0] - breath * 0.55, neck[1] + delta * 0.08, neck[2] + turn * 0.006],
                [joints.head]: [head[0] - breath * 0.45, head[1] + delta * 0.1, head[2] + turn * 0.004],
            }
        },
    }
}

const fallingTuckLeaf = (config: CreatureProgressConfig, rest: JointEulers): ProgressAnimationLeaf | undefined => {
    const jointIds = config.fallingJoints
    if (jointIds === undefined || jointIds.length === 0) return undefined
    return {
        id: 'creature:falling_tuck',
        joints: jointIds,
        sample: (_progress, params) => {
            const tuck = clamp01(Math.max(0, -numberParam(params, 'verticalSpeed', 0)) / 10) * 0.15
            const out: Record<string, JointPose> = {}
            for (const jointId of jointIds) {
                const rotation = restRotation(rest, jointId)
     
                const pose = rest[jointId]
                const rotationWithTuck: [number, number, number] = [rotation[0] + tuck, rotation[1], rotation[2]]
                out[jointId] = pose !== undefined && isPoseWithPosition(pose)
                    ? {rotation: rotationWithTuck, position: pose.position}
                    : rotationWithTuck
            }
            return out
        },
    }
}

const graphCachesOf = (config: CreatureProgressConfig) => {
    let caches = graphCache.get(config)
    if (caches === undefined) {
        caches = {base: new Map(), attack: new Map()}
        graphCache.set(config, caches)
    }
    return caches
}

const baseGraph = (
    state: BaseClipState,
    config: CreatureProgressConfig,
    rest: CreatureRest,
    attackModule?: string,
): {graph: ProgressAnimationComposition; key: string} => {
    const key = attackModule !== undefined && attackModule.length > 0
        ? `creature:base:${state}:${attackModule}`
        : `creature:base:${state}`
    const caches = graphCachesOf(config)
    const cached = caches.base.get(key)
    if (cached !== undefined) return {graph: cached, key}
    const weaponSwitch = creatureWeaponSwitchLeaf(config, rest.eulers)
    const bodyJointWeights: Record<string, ProgressWeight> = {}
    if (weaponSwitch !== undefined && config.weaponSwitch !== undefined) {
        const keep = (params: ProgressAnimationParams): number => 1 - creatureWeaponSwitchWeight(params)
        for (const jointId of config.weaponSwitch.joints) bodyJointWeights[jointId] = keep
    }
    const reaction = isImpactState(state) ? creatureImpact(rest.eulers) : undefined
    const impact = reaction && impactLayer(state, reaction.joints, reaction.sample, bodyJointWeights)
    const layers: ProgressAnimationLayer[] = [{
        source: createProgressClipLeaf(`creature:body:${state}`, config.baseClip(state)),
        from: 0,
        to: 1,
        weight: 1,
        ...(Object.keys(bodyJointWeights).length > 0 ? {jointWeights: bodyJointWeights} : {}),
        mode: 'normal',
    }]
    if (weaponSwitch !== undefined) {
        layers.push({
            source: weaponSwitch,
            from: 0,
            to: 1,
            weight: creatureWeaponSwitchWeight,
            progress: params => clamp01(numberParam(params, 'weaponSwitchProgress', 0)),
            mode: 'normal',
        })
    }
    const isClimbState = state === 'ladder_mount' || state === 'ladder_climb' || state === 'ladder_dismount'
    if (impact) layers.push(impact)
    const turnAim = isClimbState || impact ? undefined : turnAimLeaf(config, rest.eulers)
    if (turnAim !== undefined) layers.push({source: turnAim, from: 0, to: 1, weight: 1, mode: 'additive'})
    if (state === 'falling') {
        const tuck = fallingTuckLeaf(config, rest.eulers)
        if (tuck !== undefined) layers.push({source: tuck, from: 0, to: 1, weight: 1, mode: 'additive'})
    }
    const graph: ProgressAnimationComposition = {id: key, layers}
    caches.base.set(key, graph)
    return {graph, key}
}

const attackGraph = (
    segment: AttackSegment,
    config: CreatureProgressConfig,
    rest: CreatureRest,
    inWater: boolean,
): {graph: ProgressAnimationComposition; key: string; events: readonly ProgressAnimationEvent[]} => {
    const key = `creature:attack:${segment.id}:${inWater ? 'swim' : 'land'}`
    const caches = graphCachesOf(config)
    const cached = caches.attack.get(key)
    if (cached !== undefined) return {...cached, key}
    const clip = config.attackClip(segment)
    const swimLegs = inWater ? (config.swimAttackLegs ?? []) : []
    const bodyJointWeights: Record<string, number> = {}
    for (const jointId of swimLegs) bodyJointWeights[jointId] = 0
    const layers: ProgressAnimationLayer[] = [{
        source: createProgressClipLeaf(`creature:attack_body:${segment.id}`, clip),
        from: 0,
        to: 1,
        weight: 1,
        ...(swimLegs.length > 0 ? {jointWeights: bodyJointWeights} : {}),
        mode: 'normal',
    }]
    if (swimLegs.length > 0) {
        layers.push({
            source: createProgressClipLeaf(`creature:swim_attack_legs:${segment.id}`, config.baseClip('floating'), {joints: swimLegs}),
            from: 0,
            to: 1,
            weight: 1,
            progress: params => numberParam(params, 'swimProgress', 0),
            mode: 'normal',
        })
    }
    const turnAim = turnAimLeaf(config, rest.eulers)
    if (turnAim !== undefined) layers.push({source: turnAim, from: 0, to: 1, weight: 1, mode: 'additive'})
    const events: ProgressAnimationEvent[] = clip.eventTracks
        .flatMap(track => track.records)
        .map(record => ({
            progress: clip.duration > 0 ? clamp01(record.time / clip.duration) : 0,
            eventName: record.eventName,
            ...(record.params !== undefined ? {params: record.params} : {}),
        }))
        .sort((a, b) => a.progress - b.progress)
    const entry = {graph: {id: key, layers} as ProgressAnimationComposition, events}
    caches.attack.set(key, entry)
    return {...entry, key}
}

export const resolveCreatureFrame = (
    state: CharacterStateName,
    ctx: AnimationContext,
    config: CreatureProgressConfig,
    locomotionProgress?: number,
    climbProgress?: number,
): CreatureFrame => {
    const rest = restOf(config)
    if (isAttackState(state)) {
        const segment = ctx.attackSegment
        if (segment !== undefined) {
            const inWater = state === 'swim_attacking'
            const resolved = attackGraph(segment, config, rest, inWater)
            const progress = attackProgress(ctx)
            const floatDur = inWater ? config.baseClip('floating').duration : 1
            const swimProgress = inWater && floatDur > 0 ? (ctx.stateTime / floatDur) % 1 : 0
            return {
                key: resolved.key,
                graph: resolved.graph,
                progress,
                params: buildParams(ctx, progress, swimProgress),
                restPose: rest.eulers,
                events: resolved.events,
            }
        }
    }
    const baseState = state as BaseClipState
    const clip = config.baseClip(baseState)
    const resolved = baseGraph(baseState, config, rest, ctx.attackModule)
    const progress = baseProgress(baseState, clip, ctx, config, locomotionProgress, climbProgress)
    return {
        key: resolved.key,
        graph: resolved.graph,
        progress,
        params: buildParams(ctx, progress),
        restPose: rest.eulers,
        events: [],
    }
}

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

export const createCreatureProgressSystem = (
    config: CreatureProgressConfig,
    options?: AppearanceSystemOptions,
): AppearanceSystem => {
    const writePose = createPoseWriter()
    let bridge: ReturnType<typeof createCharacterSkeletonBridge> | undefined
    // 装备挂点的局部姿态由换装系统维护，完整骨架回写和跨状态混合均不得改变它。
    const preserved = config.preservedJoints?.map(id => ({id, rotation: new Quaternion(), position: new Vector3()}))
    let currentModel: CreatureModel | undefined
    let currentKey: string | undefined
    let blendFrom: readonly JointSnapshot[] | null = null
    let blendT = 0
    let lastProgress = 0
    let lastHolding = false
    let supportProgress: number | undefined
    const advanceLocomotion = createLocomotionProgress(config.baseClip, config.walkStates, config.gait)
    let climbProgress = 0

    return {
        get supportProgress() { return supportProgress },
        update: (dt, model, state, ctx): void => {
            if (state === 'ladder_climb') {
                climbProgress += (ctx.verticalSpeed ?? 0) * dt * 0.45
                climbProgress = climbProgress - Math.floor(climbProgress)
            } else {
                climbProgress = 0
            }
            if (bridge === undefined || currentModel !== model) {
                bridge = createCharacterSkeletonBridge(model, config.skeleton())
                currentModel = model
                currentKey = undefined
                blendFrom = null
            }
            // 地面攻击保留脚步相位，攻击骨链仍由招式控制。
            const stepping = state === 'attacking' && config.gait !== undefined && ctx.horizontalSpeed > 0.08
            const locomotion = advanceLocomotion(stepping ? 'walking' : state, ctx, dt, config.gait ? model.group.scale.x : undefined)
            const frame = resolveCreatureFrame(state, ctx, config, locomotion, state === 'ladder_climb' ? climbProgress : undefined)
            supportProgress = state === 'walking' || state === 'sprinting' ? frame.progress
                : stepping ? locomotion : undefined
            if (frame.key !== currentKey) {
                blendFrom = currentKey === undefined ? null : snapshotJoints(model)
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
            const pose = evaluateProgressComposition(frame.graph, frame.progress, {
                restPose: frame.restPose,
                params: frame.params,
            })
            if (preserved) for (const mount of preserved) {
                const joint = model.jointGroups.get(mount.id)
                if (joint === undefined) continue
                mount.rotation.copy(joint.quaternion)
                mount.position.copy(joint.position)
            }
            writePose(pose, bridge)
            if (blendFrom !== null) {
                const duration = state === 'flinching' ? IMPACT_BLEND_DURATION : STATE_BLEND_DURATION
                blendT = applyJointBlend(blendFrom, blendT, dt, duration)
                if (blendT >= duration) blendFrom = null
            }
            if (preserved) for (const mount of preserved) {
                const joint = model.jointGroups.get(mount.id)
                if (joint === undefined) continue
                joint.quaternion.copy(mount.rotation)
                joint.position.copy(mount.position)
            }
            if (!ctx.deferDeform) model.updateDeform?.()
        },
    }
}

/** 骨骼编辑器预览：采样该体形的生产进度组合树（含转向瞄准 / falling 收腿） */
export const previewCreatureClip = (
    config: CreatureProgressConfig,
    request: FormPreviewRequest,
): BoneAnimationClip => {
    const isAttack = request.kind === 'attack'
    const state: CharacterStateName = isAttack ? 'attacking' : request.state
    const baseClip = isAttack ? undefined : config.baseClip(request.state)
    const duration = isAttack ? segmentTotalDuration(request.segment) : baseClip!.duration
    const loop = isAttack ? false : baseClip!.loop
    const variant = request.variant
    const baseContext: AnimationContext = {
        stateTime: 0,
        stateDuration: duration,
        horizontalSpeed: variant.horizontalSpeed,
        attackSegment: isAttack ? request.segment : undefined,
        attackPhase: undefined,
        attackPhaseProgress: 0,
        attackTotalProgress: 0,
        attackPhaseIndex: 0,
        attackCharge: 0,
        attackHolding: false,
        weaponHeld: variant.weaponHeld,
    }
    return bakeProgressPreviewClip({
        name: `preview:creature:${isAttack ? request.segment.id : state}`,
        duration,
        loop,
        skeleton: config.skeleton(),
        preserveJointIds: config.preservedJoints,
        frameAt: progress => {
            const context: AnimationContext = {
                ...baseContext,
                stateTime: progress * duration,
                attackTotalProgress: progress,
            }
            const frame = resolveCreatureFrame(state, context, config, progress)
            return {
                pose: evaluateProgressComposition(frame.graph, frame.progress, {
                    restPose: frame.restPose,
                    params: frame.params,
                }),
                events: frame.events,
            }
        },
    })
}

/** 用通用进度系统定义体形动画；previewClip 采样同一棵进度组合树供骨骼编辑器使用 */
/** 兽形体形预览工厂：各体形在 `skeleton_animation/preview.ts` 暴露自己的入口，内部共用此实现。 */
export const createCreaturePreviewClip = (config: CreatureProgressConfig): FormAnimation['previewClip'] =>
    request => previewCreatureClip(config, request)

export const defineCreatureProgressAnimation = (
    config: CreatureProgressConfig,
    previewClip: FormAnimation['previewClip'] = createCreaturePreviewClip(config),
): FormAnimation => {
    return {
        skeleton: config.skeleton,
        previewClip,
        createSystem: options => createCreatureProgressSystem(config, options),
    }
}
