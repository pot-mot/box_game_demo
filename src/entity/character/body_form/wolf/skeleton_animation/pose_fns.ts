import {drinkGesture} from '../../common/creature_runtime/drinking.ts'
import {quadrupedWaterPose} from '../../common/creature_runtime/water_pose.ts'
import type {AttackSegment} from '../../../../../character/weapon/attack_chain.ts'
import type {CharacterStateName} from '../../../../../character/state_machine/types.ts'
import {attackPhaseProgress} from '../../common/creature_runtime/timing.ts'
import {poseAt, type JointEulers, type PoseFunction} from '../../common/creature_runtime/pose.ts'
import {clamp01, cyclePhase, easeInCubic, easeInOutCubic, easeOutCubic, footSwing, loopBreath, loopSin, phaseOffset, smoothstep, TAU, type FootCycle} from '../../common/creature_runtime/gait.ts'

/**
 * 狼姿态函数（四足）：对角小跑 + 躯干起伏 + 颈头反向稳定 + 三节尾跟随。
 * 攻击按段 id 区分撕咬 / 口含剑，不再按 key 共用姿态。
 */

const BODY_Y = 0.45
const BODY_Z = 0.05

type LegKey = readonly [hip: string, knee: string, foot: string]

const LEGS: Record<'fl' | 'fr' | 'rl' | 'rr', LegKey> = {
    fl: ['flHip', 'flKnee', 'flFoot'],
    fr: ['frHip', 'frKnee', 'frFoot'],
    rl: ['rlHip', 'rlKnee', 'rlFoot'],
    rr: ['rrHip', 'rrKnee', 'rrFoot'],
}

const putLeg = (
    out: Record<string, readonly [number, number, number]>,
    leg: LegKey,
    hip: number,
    knee: number,
    foot: number,
): void => {
    out[leg[0]] = [hip, 0, 0]
    out[leg[1]] = [knee, 0, 0]
    out[leg[2]] = [foot, 0, 0]
}

/** 四腿同姿态（静立 / 收腿等） */
const allLegs = (hip: number, knee: number, foot: number): JointEulers => {
    const out: Record<string, readonly [number, number, number]> = {}
    for (const leg of Object.values(LEGS)) putLeg(out, leg, hip, knee, foot)
    return out
}

/** 腾空时前爪向前探，后腿收向腹下，足端单独回正。 */
const airborneLegs = (reach: number): JointEulers => {
    const out: Record<string, readonly [number, number, number]> = {}
    putLeg(out, LEGS.fl, -0.46 - reach * 0.54, 0.83 - reach * 0.55, -0.16 + reach * 0.34)
    putLeg(out, LEGS.fr, -0.32 - reach * 0.47, 0.75 - reach * 0.46, -0.19 + reach * 0.29)
    putLeg(out, LEGS.rl, -0.43 + reach * 0.52, 1.02 - reach * 0.28, -0.31)
    putLeg(out, LEGS.rr, -0.31 + reach * 0.54, 0.92 - reach * 0.22, -0.24)
    return out
}

/** 对角小跑步态：fl/rr 同相，fr/rl 反相；支撑相脚掌向后推、摆动相抬脚向前 */
const trotPose = (phase: number, amplitude: number, liftScale = 1): JointEulers => {
    const out: Record<string, readonly [number, number, number]> = {}
    const stride = (key: keyof typeof LEGS, offset: number): void => {
        const foot = footSwing(phaseOffset(phase, offset), 0.58)
        const hip = -foot.forward * amplitude
        const push = Math.max(0, -foot.forward)
        const knee = foot.lift * 0.9 * liftScale + push * 0.18
        const ankle = -foot.lift * 0.5 * liftScale + Math.max(0, foot.forward) * 0.1
        putLeg(out, LEGS[key], hip, knee, ankle)
    }
    stride('fl', 0)
    stride('rr', 0)
    stride('fr', 0.5)
    stride('rl', 0.5)
    return out
}

/** 奔跑（bound）：左右腿同相，前后肢交替；避免高速时仍用对角小跑导致左右交错 */
const boundPose = (phase: number, amplitude: number, liftScale = 1): JointEulers => {
    const out: Record<string, readonly [number, number, number]> = {}
    const stride = (key: keyof typeof LEGS, foot: FootCycle): void => {
        const hip = -foot.forward * amplitude
        const push = Math.max(0, -foot.forward)
        const knee = foot.lift * 0.9 * liftScale + push * 0.18
        const ankle = -foot.lift * 0.5 * liftScale + Math.max(0, foot.forward) * 0.1
        putLeg(out, LEGS[key], hip, knee, ankle)
    }
    const front = footSwing(phase, 0.58)
    const rear = footSwing(phaseOffset(phase, 0.5), 0.58)
    stride('fl', front)
    stride('fr', front)
    stride('rl', rear)
    stride('rr', rear)
    return out
}

/** 尾部摆动：[yaw, pitch, roll] 为各轴每 clip 周期的摆动次数 */
const tailWave = (
    phase: number,
    cycles: readonly [yaw: number, pitch: number, roll: number],
    amplitude: number,
    yawBias = 0,
): JointEulers => {
    const yaw = phase * TAU * cycles[0]
    const pitch = phase * TAU * cycles[1]
    const roll = phase * TAU * cycles[2]
    return {
        tailA: [0.02 + Math.sin(pitch) * amplitude * 0.5, yawBias + Math.sin(yaw) * amplitude, Math.sin(roll) * amplitude * 0.3],
        tailB: [0.01 + Math.sin(pitch - 0.55) * amplitude * 0.7, yawBias * 1.2 + Math.sin(yaw - 0.45) * amplitude * 1.25, Math.sin(roll - 0.4) * amplitude * 0.45],
        tailC: [Math.sin(pitch - 1.0) * amplitude * 0.8, yawBias * 1.4 + Math.sin(yaw - 0.9) * amplitude * 1.5, Math.sin(roll - 0.8) * amplitude * 0.6],
    }
}

/** 循环状态尾部：各轴取整数周期，首尾严格相接 */
const loopTail = (phase: number, amplitude: number, yawBias = 0, cycles = 1): JointEulers =>
    tailWave(
        phase,
        [cycles, Math.max(1, Math.round(cycles / 2)), Math.max(1, Math.round(cycles * 0.8))],
        amplitude,
        yawBias,
    )

/** 非循环状态 / 攻击：沿用绝对时间的摆动速度 */
const freeTail = (t: number, speed: number, amplitude: number, yawBias = 0): JointEulers =>
    tailWave(t, [speed / TAU, (speed * 0.5) / TAU, (speed * 0.8) / TAU], amplitude, yawBias)

/** 耳部抖动：[phase, cycles] 形式保证循环状态首尾一致 */
const earWave = (phase: number, cycles: number, flatten = 0): JointEulers => {
    const twitch = Math.max(0, loopSin(phase, cycles) - 0.92) * 0.7
    return {
        earL: [flatten, 0, 0.12 + twitch],
        earR: [flatten * 0.9, 0, -0.12 - twitch * 0.7],
    }
}

/** 非循环状态：沿用绝对时间的耳部抖动 */
const freeEar = (t: number, flatten = 0): JointEulers => earWave(t, 2.3 / TAU, flatten)

const idle: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const breathe = loopBreath(phase, 2)
    const shift = loopSin(phase, 1)
    return {
        body: poseAt(
            [loopSin(phase, 2) * 0.012 + shift * 0.008, loopSin(phase, 1) * 0.015, loopSin(phase, 1) * 0.008],
            [shift * 0.008, BODY_Y + breathe * 0.012, BODY_Z],
        ),
        neck: [0.08 + loopSin(phase, 2) * 0.03, loopSin(phase, 1) * 0.16, 0],
        head: [-0.07 - loopSin(phase, 2, 0.4) * 0.02, loopSin(phase, 1, 0.2) * 0.2, loopSin(phase, 1) * 0.025],
        jaw: [Math.max(0, loopSin(phase, 1) - 0.85) * 0.18, 0, 0],
        ...loopTail(phase, 0.13, 0, 2),
        // 先侧耳再回正，两耳分别响应。
        earL: [-0.12 * smoothstep((shift - 0.45) / 0.55), shift * 0.16, 0.12 + loopSin(phase, 3) * 0.045],
        earR: [-0.1 * smoothstep((-shift - 0.5) / 0.5), shift * 0.1, -0.12 - loopSin(phase, 2) * 0.04],
        ...allLegs(0, 0.045, -0.02),
        flHip: [0.02 + shift * 0.02, 0, 0],
        frHip: [0.02 - shift * 0.02, 0, 0],
    }
}

/** 待机首帧静态姿态：交互 / 格挡 / 破防等无专属动作的状态停在此姿态，避免借用 idle 的短周期摆动 */
const IDLE_BASE: JointEulers = idle(0, 1)

const walking: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const bob = loopSin(phase, 2) * 0.02
    const roll = loopSin(phase, 1) * 0.028
    return {
        body: poseAt(
            [0.018 + loopSin(phase, 2, 0.45) * 0.014, loopSin(phase, 1) * 0.024, roll],
            [loopSin(phase, 1) * 0.008, BODY_Y + bob, BODY_Z],
        ),
        neck: [0.075 - bob * 0.65, loopSin(phase, 1, 0.3) * 0.035, -roll * 0.4],
        head: [-0.06 + bob * 0.35, -loopSin(phase, 1, 0.3) * 0.05, -roll * 0.6],
        ...trotPose(phase, 0.56),
        ...loopTail(phase, 0.14, -loopSin(phase, 1) * 0.07, 1),
        ...earWave(phase, 1),
    }
}

/** 跑步（bound）：左右腿同相、身体更低、尾巴拉平 */
const sprinting: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const bob = loopSin(phase, 2) * 0.035
    const roll = loopSin(phase, 1) * 0.04
    return {
        body: poseAt(
            [0.035 + loopSin(phase, 2, 0.45) * 0.018, loopSin(phase, 1) * 0.03, roll],
            [loopSin(phase, 1) * 0.01, BODY_Y - 0.01 + bob, BODY_Z],
        ),
        neck: [0.12 - bob * 0.8, loopSin(phase, 1, 0.3) * 0.04, -roll * 0.5],
        head: [-0.08 + bob * 0.4, -loopSin(phase, 1, 0.3) * 0.06, -roll * 0.7],
        jaw: [0.095 + loopSin(phase, 2, -0.6) * 0.04, 0, 0],
        ...boundPose(phase, 0.8, 1.25),
        ...loopTail(phase, 0.1, -loopSin(phase, 1) * 0.05, 1),
        ...earWave(phase, 1, 0.12),
    }
}

/** 飞行：四肢收拢、躯干前伸，尾巴作为平衡面 */
const flying: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const bob = loopSin(phase, 1) * 0.02
    return {
        body: poseAt([-0.16 + bob * 0.3, 0, 0], [0, BODY_Y + bob, BODY_Z]),
        neck: [0.22, 0, 0],
        head: [-0.14, 0, 0],
        ...loopTail(phase, 0.08, 0.02, 1),
        flHip: [-0.62, 0, 0], flKnee: [0.72, 0, 0], flFoot: [0.18, 0, 0],
        frHip: [-0.62, 0, 0], frKnee: [0.72, 0, 0], frFoot: [0.18, 0, 0],
        rlHip: [0.46, 0, 0], rlKnee: [0.72, 0, 0], rlFoot: [0.22, 0, 0],
        rrHip: [0.46, 0, 0], rrKnee: [0.72, 0, 0], rrFoot: [0.22, 0, 0],
    }
}

const fastFlying: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const lift = loopSin(phase, 1)
    return {
        ...flying(t, total),
        body: poseAt([-0.28 + lift * 0.055, 0, 0], [0, BODY_Y + lift * 0.045, BODY_Z]),
        flHip: [-0.92 + lift * 0.16, 0, 0], frHip: [-0.92 + lift * 0.16, 0, 0],
        rlHip: [0.76 - lift * 0.12, 0, 0], rrHip: [0.76 - lift * 0.12, 0, 0],
        ...loopTail(phase, 0.2, 0.08, 1),
    }
}

const jumping: PoseFunction = (t) => {
    const k = clamp01(t / 0.35)
    return {
        body: poseAt([-0.22 + k * 0.12, 0, 0], [0, BODY_Y + 0.02 + k * 0.02, BODY_Z]),
        neck: [0.17 - k * 0.04, 0, 0],
        head: [-0.13, 0, 0],
        ...freeTail(t, 1.4, 0.18, 0.06),
        flHip: [-0.34 - k * 0.12, 0, 0], flKnee: [0.24 + k * 0.18, 0, 0], flFoot: [0.12, 0, 0],
        frHip: [-0.34 - k * 0.12, 0, 0], frKnee: [0.24 + k * 0.18, 0, 0], frFoot: [0.12, 0, 0],
        rlHip: [0.5 + k * 0.12, 0, 0], rlKnee: [0.6 + k * 0.15, 0, 0], rlFoot: [0.16, 0, 0],
        rrHip: [0.5 + k * 0.12, 0, 0], rrKnee: [0.6 + k * 0.15, 0, 0], rrFoot: [0.16, 0, 0],
    }
}

const falling: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    return {
        body: poseAt([0.13, 0, 0], [0, BODY_Y - 0.005, BODY_Z]),
        neck: [0.05, 0, 0],
        head: [-0.05, 0, 0],
        ...loopTail(phase, 0.16, 0.08, 1),
        flHip: [-0.55, 0, 0], flKnee: [0.35, 0, 0], flFoot: [0.2, 0, 0],
        frHip: [-0.55, 0, 0], frKnee: [0.35, 0, 0], frFoot: [0.2, 0, 0],
        rlHip: [0.24, 0, 0], rlKnee: [0.8, 0, 0], rlFoot: [0.2, 0, 0],
        rrHip: [0.24, 0, 0], rrKnee: [0.8, 0, 0], rrFoot: [0.2, 0, 0],
    }
}

const swimming: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    return {
        body: poseAt([0.16, loopSin(phase, 1) * 0.02, 0], [0, BODY_Y + loopSin(phase, 2) * 0.008, BODY_Z]),
        neck: [0.04, loopSin(phase, 1, 0.3) * 0.04, 0],
        head: [-0.08, -loopSin(phase, 1, 0.3) * 0.05, 0],
        ...trotPose(phase, 0.6, 1.15),
        ...loopTail(phase, 0.18, loopSin(phase, 1) * 0.08, 1),
    }
}

const fastSwimming: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    return {
        ...swimming(t, total),
        ...trotPose(phase, 0.92, 1.35),
        ...loopTail(phase, 0.24, loopSin(phase, 1) * 0.14, 1),
    }
}

const floating: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const paddle = loopSin(phase, 1)
    return {
        body: poseAt([0.34, 0, 0], [0, BODY_Y, BODY_Z]),
        neck: [0.18, 0, 0],
        head: [-0.14, loopSin(phase, 1) * 0.06, 0],
        ...loopTail(phase, 0.14, 0, 1),
        flHip: [-0.35 + paddle * 0.18, 0, 0], flKnee: [0.5 - paddle * 0.15, 0, 0], flFoot: [0.12, 0, 0],
        frHip: [-0.35 - paddle * 0.18, 0, 0], frKnee: [0.5 + paddle * 0.15, 0, 0], frFoot: [0.12, 0, 0],
        rlHip: [0.42, 0, 0], rlKnee: [0.38, 0, 0], rlFoot: [0.05, 0, 0],
        rrHip: [0.42, 0, 0], rrKnee: [0.38, 0, 0], rrFoot: [0.05, 0, 0],
    }
}

const dying: PoseFunction = () => ({
    body: poseAt([0.52, 0, 0.28], [0, BODY_Y - 0.12, BODY_Z]),
    neck: [0.42, 0, 0.18],
    head: [0.24, 0, 0],
    ...freeTail(0.8, 1, 0.08),
    ...allLegs(0.35, 0.8, 0.15),
})

const rolling: PoseFunction = (t) => {
    const k = clamp01(t / 0.5)
    return {
        body: poseAt([0.35 + k * 0.3, 0, 0.25 * k], [0, BODY_Y - 0.1 * k, BODY_Z]),
        neck: [0.6, 0, 0.1],
        head: [0.25, 0, 0],
        ...freeTail(t, 4, 0.1),
        ...allLegs(0.85, 0.95, 0.3),
    }
}

const flinching: PoseFunction = (t) => ({
    body: poseAt([-0.22, 0.04, -0.05], [0, BODY_Y, BODY_Z]),
    neck: [-0.28, 0, 0.12],
    head: [0.2, -0.15, 0],
    ...freeTail(t, 5, 0.06),
    ...freeEar(t, 0.45),
    ...allLegs(-0.15, 0.28, 0),
})

const knockdown: PoseFunction = () => ({
    body: poseAt([0.66, 0, 0.36], [0, BODY_Y - 0.18, BODY_Z]),
    neck: [0.48, 0, 0.16],
    head: [0.2, 0, 0],
    ...allLegs(0.42, 0.85, 0.2),
})

const gettingUp: PoseFunction = (t) => {
    const k = smoothstep(t / 0.5)
    return {
        body: poseAt([0.66 * (1 - k), 0, 0.36 * (1 - k)], [0, BODY_Y - 0.18 * (1 - k), BODY_Z]),
        neck: [0.48 * (1 - k), 0, 0.16 * (1 - k)],
        head: [0.2 * (1 - k), 0, 0],
        ...freeTail(t, 2, 0.08 * (1 - k)),
        ...allLegs(0.42 * (1 - k), 0.85 * (1 - k), 0.2 * (1 - k)),
    }
}

const ladderMount: PoseFunction = (t) => {
    const k = smoothstep(clamp01(t / 0.38))
    return {
        body: poseAt([-0.92 * k, 0, 0], [0, BODY_Y + 0.08 * k, BODY_Z]),
        neck: [0.45 * k, 0, 0],
        head: [0.35 * k, 0, 0],
        ...freeTail(t, 1.8, 0.08 * k),
        flHip: [-0.85 * k, 0, 0], flKnee: [0.55 * k, 0, 0], flFoot: [0.2 * k, 0, 0],
        frHip: [-0.65 * k, 0, 0], frKnee: [0.75 * k, 0, 0], frFoot: [0.15 * k, 0, 0],
        rlHip: [-0.35 * k, 0, 0], rlKnee: [0.7 * k, 0, 0], rlFoot: [0.15 * k, 0, 0],
        rrHip: [0.1 * k, 0, 0], rrKnee: [0.35 * k, 0, 0], rrFoot: [0.1 * k, 0, 0],
    }
}

const ladderClimb: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const w = loopSin(phase, 1)
    return {
        body: poseAt([-0.98, loopSin(phase, 1) * 0.04, 0], [0, BODY_Y + 0.1, BODY_Z]),
        neck: [0.5, -w * 0.05, 0],
        head: [0.38, w * 0.06, 0],
        ...loopTail(phase, -0.35, w * 0.08, 1),
        flHip: [-0.75 + w * 0.42, 0, 0], flKnee: [0.65 - w * 0.32, 0, 0], flFoot: [0.18, 0, 0],
        frHip: [-0.75 - w * 0.42, 0, 0], frKnee: [0.65 + w * 0.32, 0, 0], frFoot: [0.18, 0, 0],
        rlHip: [-0.25 - w * 0.42, 0, 0], rlKnee: [0.65 + w * 0.32, 0, 0], rlFoot: [0.16, 0, 0],
        rrHip: [-0.25 + w * 0.42, 0, 0], rrKnee: [0.65 - w * 0.32, 0, 0], rrFoot: [0.16, 0, 0],
    }
}

const ladderDismount: PoseFunction = (t) => {
    const p = clamp01(t / 0.42)
    const stand = 1 - smoothstep(p)
    const push = Math.sin(Math.PI * p)
    return {
        body: poseAt([-0.92 * stand + 0.18 * push, 0, 0], [0, BODY_Y + 0.08 * stand, BODY_Z]),
        neck: [0.45 * stand, 0, 0],
        head: [0.35 * stand - 0.12 * push, 0, 0],
        ...freeTail(t, 1.8, 0.08 * stand),
        flHip: [-0.75 * stand - 0.35 * push, 0, 0], flKnee: [0.6 * stand + 0.4 * push, 0, 0], flFoot: [0.15 * stand, 0, 0],
        frHip: [-0.75 * stand - 0.35 * push, 0, 0], frKnee: [0.6 * stand + 0.4 * push, 0, 0], frFoot: [0.15 * stand, 0, 0],
        rlHip: [-0.25 * stand, 0, 0], rlKnee: [0.5 * stand + 0.3 * push, 0, 0], rlFoot: [0.12 * stand, 0, 0],
        rrHip: [-0.25 * stand, 0, 0], rrKnee: [0.5 * stand + 0.3 * push, 0, 0], rrFoot: [0.12 * stand, 0, 0],
    }
}

/** 状态 → 姿态函数（未列出的状态回退 idle） */
const POSES: Partial<Record<CharacterStateName, PoseFunction>> = {
    walking, sprinting, jumping, falling, flying, swimming, floating, dying, rolling, flinching,
    fast_flying: fastFlying,
    fast_swimming: fastSwimming,
    ascending: quadrupedWaterPose(floating, BODY_Y, BODY_Z, 'up'),
    fast_ascending: quadrupedWaterPose(floating, BODY_Y, BODY_Z, 'up', true),
    descending: quadrupedWaterPose(floating, BODY_Y, BODY_Z, 'down'),
    fast_descending: quadrupedWaterPose(floating, BODY_Y, BODY_Z, 'down', true),
    swim_jumping: quadrupedWaterPose(floating, BODY_Y, BODY_Z, 'kick'),
    ladder_mount: ladderMount, ladder_climb: ladderClimb, ladder_dismount: ladderDismount,
    interacting: () => IDLE_BASE,
    drinking: t => {
        const raise = drinkGesture(t)
        return {...IDLE_BASE, neck: [-0.22 * raise, 0, 0], head: [-0.38 * raise, 0, 0]}
    },
    blocking: () => IDLE_BASE,
    guard_broken: () => IDLE_BASE,
    knockdown, getting_up: gettingUp,
}

export const wolfPose = (state: CharacterStateName): PoseFunction => POSES[state] ?? idle

const bitePose = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const heavy = segment.step === 1 && segment.key === 'heavy'
    const windup = easeOutCubic(phase.windup)
    const strike = easeInCubic(phase.strike)
    const recover = smoothstep(phase.recovery)
    const open = Math.max(0, windup * (heavy ? 1.05 : 0.72) * (1 - strike * 1.35))
    if (segment.key === 'air') {
        const thrust = strike * (1 - recover)
        return {
            body: poseAt([-0.22 + windup * 0.08 + thrust * 0.45, 0, 0], [0, BODY_Y + thrust * 0.03, BODY_Z + thrust * 0.12]),
            neck: [0.16 + windup * 0.12 + thrust * 0.55, 0, 0],
            head: [0.06 - windup * 0.05 - thrust * 0.35, 0, 0],
            jaw: [Math.max(0, open), 0, 0],
            ...freeTail(t, 3.4, 0.18, 0.08),
            ...airborneLegs(thrust),
            ...freeEar(t, 0.2 + thrust * 0.15),
        }
    }
    const lunge = strike * (1 - recover)
    const crouch = windup * (1 - strike)
    const shake = Math.sin(phase.progress * TAU * 7) * phase.recovery * (1 - phase.recovery) * (heavy ? 1.5 : 1)
    return {
        body: poseAt(
            [0.04 + crouch * (heavy ? 0.28 : 0.18) + lunge * (heavy ? 0.3 : 0.2), -shake * 0.35, -shake * 0.08],
            [0, BODY_Y - crouch * (heavy ? 0.06 : 0.04) + lunge * 0.015, BODY_Z + lunge * (heavy ? 0.18 : 0.11)],
        ),
        neck: [0.07 - windup * (heavy ? 0.22 : 0.15) + lunge * (heavy ? 0.72 : 0.52), shake * 0.4, 0],
        head: [-0.06 + windup * (heavy ? 0.16 : 0.1) - lunge * (heavy ? 0.38 : 0.26), shake, 0],
        jaw: [open, 0, 0],
        ...allLegs(0.02 + lunge * 0.3, 0.08 + lunge * 0.2, -0.02 + lunge * 0.05),
        ...freeTail(t, 2.4 + segment.step * 0.4, 0.16, -shake * 0.8 - lunge * 0.12),
        ...freeEar(t, windup * (1 - strike) * 0.22 + strike * 0.24),
    }
}

const swordPose = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const heavy = segment.key === 'heavy'
    const step = segment.step
    const air = segment.key === 'air'
    const windup = easeOutCubic(phase.windup)
    const strike = easeInCubic(phase.strike)
    const recover = smoothstep(phase.recovery)
    const follow = strike * (1 - recover)
    /* 蓄势量在恢复段内归零：避免攻击结束后仍残留扭头 / 侧倾 / 抬腿姿态 */
    const coil = windup * (1 - recover)
    if (heavy) {
        const spin = TAU * easeInOutCubic(phase.strike)
        /* 身体完成整周旋转；颈 / 头只做「拧入」偏移，不能叠加整周分量（否则收招残 72° 扭头） */
        const turn = -coil * 0.55
        return {
            body: poseAt(
                [0.04 + coil * 0.064 - follow * 0.09, turn - spin, -coil * 0.06],
                [0, BODY_Y - coil * 0.024 + follow * 0.012, BODY_Z],
            ),
            neck: [0.02 + coil * 0.15 - follow * 0.1, turn * 0.15, 0],
            head: [-0.08, turn * 0.2, 0],
            jaw: [0.06 + coil * 0.1, 0, 0],
            ...allLegs(0.05 + coil * 0.08, 0.12 + coil * 0.08, 0.04),
            ...freeTail(t, 5.5, 0.22, follow * 1.1),
            ...freeEar(t, 0.2 + follow * 0.25),
        }
    }
    const side = step === 1 ? 1 : step === 2 ? -1 : 0
    const chop = step === 3
    const yaw = coil * -side * 0.5 + follow * side * 1.2
    const bodyYaw = chop ? -coil * 0.12 + follow * 0.15 : -yaw * 0.38
    const bodyPitch = chop
        ? 0.02 + coil * 0.08 + follow * 0.24
        : 0.04 + coil * 0.05 - follow * 0.04
    return {
        body: poseAt(
            [bodyPitch + (air ? -0.08 : 0), bodyYaw, chop ? 0 : -side * follow * 0.14],
            [0, BODY_Y + Math.sin(follow * Math.PI) * 0.018, BODY_Z + (air ? follow * 0.04 : 0)],
        ),
        neck: chop
            ? [0.04 - coil * 0.18 + follow * 0.5, yaw * 0.2, side * follow * 0.05]
            : [0.02 + coil * 0.08 - follow * 0.06, yaw * 0.9, -side * follow * 0.08],
        head: chop
            ? [-0.04 + coil * 0.12 + follow * 0.18, yaw * 0.3, 0]
            : [-0.03, yaw * 0.55, side * follow * 0.18],
        jaw: [chop ? 0.08 + follow * 0.12 : 0.06, 0, 0],
        ...(air ? airborneLegs(follow) : trotPose(phase.progress * 0.75, 0.18 + coil * 0.04)),
        ...freeTail(t, 4.2, 0.2, -yaw * 0.6 + (chop ? follow * 0.2 : 0)),
        ...freeEar(t, 0.15 + coil * 0.15 + strike * 0.1),
    }
}


/** 天然爪击：前 / 后爪交替挥抓，身体配合前扑；不含武器网格 */
const clawPose = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const windup = easeOutCubic(phase.windup)
    const strike = easeInCubic(phase.strike)
    const recover = smoothstep(phase.recovery)
    const thrust = strike * (1 - recover)
    const front = segment.key !== 'light' || segment.step === 1
    const legs: readonly LegKey[] = front ? [LEGS.fl, LEGS.fr] : [LEGS.rl, LEGS.rr]
    const out: Record<string, readonly [number, number, number]> = {}
    for (const [index, leg] of legs.entries()) {
        const side = index === 0 ? 1 : -1
        putLeg(
            out,
            leg,
            -windup * 0.55 + thrust * (front ? 0.9 : 0.45),
            0.1 + windup * 0.35 + thrust * 0.2,
            -0.02 + thrust * 0.25 + side * thrust * 0.12,
        )
    }
    return {
        body: poseAt(
            [0.04 + windup * 0.1 + thrust * (front ? 0.22 : 0.1), thrust * 0.12, thrust * 0.08],
            [0, BODY_Y - windup * 0.025 + thrust * 0.02, BODY_Z + thrust * 0.14],
        ),
        neck: [0.06 + windup * 0.08 - thrust * 0.16, thrust * 0.18, -thrust * 0.08],
        head: [-0.04 - windup * 0.04 + thrust * 0.1, thrust * 0.22, -thrust * 0.1],
        jaw: [0.12 + thrust * 0.18, 0, 0],
        ...out,
        ...freeTail(t, 3.2, 0.16, -thrust * 0.8),
        ...freeEar(t, 0.18 + windup * 0.2),
    }
}

/** 攻击姿态：按段 id 区分撕咬 / 天然爪 / 口含剑或爪刃 */
export const wolfAttackPose = (segment: AttackSegment): PoseFunction => (t) => {
    if (segment.id.includes('claw_blade') || segment.id.includes('sword')) return swordPose(segment, t)
    if (segment.id.includes('_claw_')) return clawPose(segment, t)
    return bitePose(segment, t)
}
