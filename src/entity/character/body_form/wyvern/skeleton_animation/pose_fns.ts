import {drinkGesture} from '../../common/creature_runtime/drinking.ts'
import type {AttackSegment} from '../../../../../character/weapon/attack_chain.ts'
import type {CharacterStateName} from '../../../../../character/state_machine/types.ts'
import {attackFollowThrough, attackPhaseProgress, gatherAttack} from '../../common/creature_runtime/timing.ts'
import {isPoseWithPosition, poseAt, type JointEulers, type JointPose, type PoseFunction} from '../../common/creature_runtime/pose.ts'
import {clamp01, cyclePhase, footSwing, loopBreath, loopSin, phaseOffset, smoothstep, TAU, type FootCycle} from '../../common/creature_runtime/gait.ts'

/** wyvern 姿态函数（双足 + 双翼）：翼折叠撑地 / 振翅、四足式行走（翼作前肢）、四节尾与翼指层次。 */

const BODY_Y = 1.0

type LegKey = readonly [hip: string, knee: string, hock: string]

const LEGS: Record<'l' | 'r', LegKey> = {
    l: ['lHip', 'lKnee', 'lHock'],
    r: ['rHip', 'rKnee', 'rHock'],
}

const allLegs = (hip: number, knee: number, hock: number): JointEulers => {
    const out: Record<string, readonly [number, number, number]> = {}
    for (const [h, k, f] of Object.values(LEGS)) {
        out[h] = [hip, 0, 0]
        out[k] = [knee, 0, 0]
        out[f] = [hock, 0, 0]
    }
    return out
}

const walkLeg = (side: 'l' | 'r', s: FootCycle): JointEulers => ({
    [`${side}Hip`]: [-Math.asin(s.forward * 0.49) - s.lift * 0.39, 0, 0],
    [`${side}Knee`]: [0.04 + s.lift * 0.82, 0, 0],
    [`${side}Hock`]: [Math.asin(s.forward * 0.49) - 0.04 - s.lift * 0.54, 0, 0],
})

type WingPose = {
    base: readonly [number, number, number]
    elbow: readonly [number, number, number]
    wrist: readonly [number, number, number]
    claw: readonly [number, number, number]
    finger: readonly [number, number, number]
}

const wingOf = (sign: number, pose: WingPose): JointEulers => {
    const S = sign < 0 ? 'L' : 'R'
    return {
        [`wing${S}Base`]: [pose.base[0], pose.base[1], pose.base[2] * sign],
        [`wing${S}Elbow`]: [pose.elbow[0], pose.elbow[1], pose.elbow[2] * sign],
        [`wing${S}Wrist`]: [pose.wrist[0], pose.wrist[1], pose.wrist[2] * sign],
        [`wing${S}Claw`]: [pose.claw[0], pose.claw[1], pose.claw[2] * sign],
        [`wing${S}FingerA`]: [pose.finger[0], pose.finger[1], pose.finger[2] * sign],
        [`wing${S}FingerB`]: [pose.finger[0] * 1.1, pose.finger[1] * 1.1, pose.finger[2] * 1.2 * sign],
        [`wing${S}FingerC`]: [pose.finger[0] * 1.2, pose.finger[1] * 1.2, pose.finger[2] * 1.35 * sign],
        [`wing${S}FingerD`]: [pose.finger[0] * 1.3, pose.finger[1] * 1.3, pose.finger[2] * 1.5 * sign],
    }
}

/** 翼根 / 翼肘 / 翼指 Z 展开量（正数；展开时肩、肘、翼指一起向外打开） */
const WING_SPREAD_Z = 1
const WING_ELBOW_SPREAD_Z = 1.4
const WING_FINGER_SPREAD_Z = 0.7
/** 收翼时的展开参数（行走 / 待机共用） */
const FOLDED_SPREAD = 0.08

const wings = (spread: number, flap: number): JointEulers => {
    const s = clamp01(spread)
    /*
     * 翼根 Z 取负（左翼取正）让上臂向外伸展；翼肘 Z 取正（左翼取负）让前臂继续向外展开。
     * 翼指 Z 同步扇开翅膜，避免只有翼腕外移而翼指仍折在背后。
     * 仅靠翼根 Z 会让肩外展但前臂折回胸前，故展开量需同时分配到翼根 / 翼肘 / 翼指。
     */
    const pose: WingPose = {
        base: [-0.1 + flap * 0.35, 0, -s * WING_SPREAD_Z],
        elbow: [0.05 - flap * 0.25, 0, s * WING_ELBOW_SPREAD_Z],
        wrist: [0.1 + flap * 0.2, 0, 0],
        claw: [0.1, 0, 0],
        finger: [0, 0, -s * WING_FINGER_SPREAD_Z],
    }
    return {...wingOf(-1, pose), ...wingOf(1, pose)}
}

const foldedWings = (sway: number): JointEulers => wings(FOLDED_SPREAD + sway, 0)

/** 翼根带动整翼绕前后轴拍动。下拍先伸肘、展开指骨，回拍屈肘并让翼尖滞后。 */
const flappingWings = (phase: number, fast: boolean): JointEulers => {
    const angle = phase * TAU
    const stroke = (lag: number) => {
        const t = angle - lag
        return Math.cos(t + 0.19 * Math.sin(t))
    }
    const lift = stroke(0), forearm = stroke(0.48), tip = stroke(0.94)
    const fold = (1 - Math.sin(angle - 0.32)) * 0.5
    // 下拍行程短于上举，低空回翼时给翼尖留出净空。
    const downstroke = (value: number) => value * (0.56 + 0.44 * value)
    const shoulderZ = -0.79 + downstroke(lift) * (fast ? 0.67 : 0.57)
    const armZ = 1.65 + downstroke(forearm) * (fast ? 0.78 : 0.68) - fold * 0.075
    const fingerZ = -1.31 + downstroke(tip) * 0.72 - fold * 0.11
    const out: Record<string, readonly [number, number, number]> = {}
    for (const side of [-1, 1]) {
        const prefix = side < 0 ? 'wingL' : 'wingR'
        out[prefix + 'Base'] = [-0.04 + lift * 0.09, side * (fold * 0.33 - 0.12), side * shoulderZ]
        out[prefix + 'Elbow'] = [0.05, side * fold * 0.13, side * (armZ - shoulderZ)]
        // 腕与翼指分担回折角，避免翼尖在换向时穿过身体中线。
        out[prefix + 'Wrist'] = [0.04, 0, -side * 1.37]
        out[prefix + 'Claw'] = [0.16, 0, -side * 0.22]
        for (const [i, name] of ['A', 'B', 'C', 'D'].entries()) {
            out[prefix + 'Finger' + name] = [
                -0.07 + 0.12 * tip, side * (0.08 + i * 0.14 + fold * 0.18),
                side * (fingerZ - armZ + 1.37 + i * 0.095),
            ]
        }
    }
    return out
}

/**
 * 行走 / 奔跑时的前肢（翼）摆动：翼根前后摆，摆动相抬肘让爪尖离地。
 * 前肢与对角后腿同相（左翼随右后腿、右翼随左后腿），形成四足式步态。
 */
const walkWings = (left: FootCycle, right: FootCycle, amplitude: number): JointEulers => {
    const baseZ = -FOLDED_SPREAD * WING_SPREAD_Z
    const elbowZ = FOLDED_SPREAD * WING_ELBOW_SPREAD_Z
    const fingerZ = -FOLDED_SPREAD * WING_FINGER_SPREAD_Z
    const poseOf = (foot: FootCycle): WingPose => ({
        base: [-0.1 - Math.asin(foot.forward * amplitude), 0, baseZ],
        elbow: [0.05 + foot.lift * 0.18, 0, elbowZ],
        wrist: [0.1 - foot.lift * 0.06, 0, 0],
        claw: [-0.05 + Math.asin(foot.forward * amplitude), 0, 0],
        finger: [0, 0, fingerZ],
    })
    return {...wingOf(-1, poseOf(left)), ...wingOf(1, poseOf(right))}
}

/** 非攻击侧翼的支撑姿态（避免单翼攻击时另一侧停在完全展开的静止姿态） */
const braceWing = (sign: number, crouch: number): JointEulers => {
    const pose: WingPose = {
        base: [-0.12 - crouch * 0.12, 0, 0.02],
        elbow: [0.08 + crouch * 0.1, 0, 0],
        wrist: [0.06, 0, 0],
        claw: [0.05, 0, 0],
        finger: [0, 0, 0],
    }
    return wingOf(sign, pose)
}

/** 尾部摆动：phase 为 clip 相位，[yaw, pitch] 为各轴每 clip 周期的摆动次数 */
const tailWave = (
    phase: number,
    cycles: readonly [yaw: number, pitch: number],
    amplitude: number,
    yawBias = 0,
): JointEulers => {
    const yaw = phase * TAU * cycles[0]
    const pitch = phase * TAU * cycles[1]
    return {
        tailA: [0.04 + Math.sin(pitch) * amplitude * 0.35, yawBias + Math.sin(yaw) * amplitude, 0],
        tailB: [0.02 + Math.sin(pitch - 0.5) * amplitude * 0.5, yawBias * 1.2 + Math.sin(yaw - 0.45) * amplitude * 1.15, 0],
        tailC: [Math.sin(pitch - 0.9) * amplitude * 0.65, yawBias * 1.4 + Math.sin(yaw - 0.9) * amplitude * 1.35, 0],
        tailD: [Math.sin(pitch - 1.25) * amplitude * 0.8, yawBias * 1.6 + Math.sin(yaw - 1.3) * amplitude * 1.55, 0],
    }
}

/** 循环状态尾部：各轴取整数周期，首尾严格相接 */
const loopTail = (phase: number, amplitude: number, yawBias = 0, cycles = 1): JointEulers =>
    tailWave(phase, [cycles, Math.max(1, Math.round(cycles / 2))], amplitude, yawBias)

/** 非循环状态 / 攻击：沿用绝对时间的摆动速度 */
const freeTail = (t: number, speed: number, amplitude: number, yawBias = 0): JointEulers =>
    tailWave(t, [speed / TAU, (speed * 0.5) / TAU], amplitude, yawBias)

const idle: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const breathe = loopBreath(phase, 2)
    const shift = loopSin(phase, 1)
    return {
        body: poseAt(
            [loopSin(phase, 2) * 0.012 + shift * 0.006, loopSin(phase, 1) * 0.01, loopSin(phase, 1) * 0.008],
            [shift * 0.008, BODY_Y + breathe * 0.008, 0],
        ),
        withers: [0.02 + breathe * 0.015, loopSin(phase, 1) * 0.03, 0],
        neck: [0.3 + loopSin(phase, 2) * 0.04, loopSin(phase, 1) * 0.08, 0],
        head: [-0.25 - loopSin(phase, 2, 0.3) * 0.02, loopSin(phase, 1, 0.2) * 0.1, loopSin(phase, 1) * 0.02],
        jaw: [smoothstep((shift - 0.45) / 0.55) * 0.08, 0, 0],
        ...loopTail(phase, 0.13, 0, 2),
        ...foldedWings(loopSin(phase, 1) * 0.02),
        ...allLegs(0, 0.045, 0),
        lHip: [0.01 + shift * 0.012, 0, 0],
        rHip: [0.01 - shift * 0.012, 0, 0],
    }
}

/** 待机首帧姿态（攻击 clip 的 t=0 必须回到这里，避免起手瞬间跳成另一套站姿） */
const IDLE_BASE: JointEulers = idle(0, 1)

const lerpTriple = (
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    k: number,
): readonly [number, number, number] => [
    from[0] + (to[0] - from[0]) * k,
    from[1] + (to[1] - from[1]) * k,
    from[2] + (to[2] - from[2]) * k,
]

/**
 * 攻击姿态从待机姿态平滑进入：k = 0 时严格等于 idle 首帧，k = 1 时完全使用攻击姿态。
 * 这样前摇第一帧不会突然从 idle 跳到攻击预备姿，也不会在恢复末帧残留攻击姿态。
 */
const blendPoseFromIdle = (target: JointEulers, k: number, skip: readonly string[] = []): JointEulers => {
    if (k >= 1) return target
    const clamped = Math.max(0, k)
    const skipped = new Set(skip)
    const out: Record<string, JointPose> = {}
    for (const [jointId, pose] of Object.entries(target)) {
        const base = IDLE_BASE[jointId]
        if (base === undefined || skipped.has(jointId)) {
            out[jointId] = pose
            continue
        }
        const poseRotation = isPoseWithPosition(pose) ? pose.rotation : pose
        const baseRotation = isPoseWithPosition(base) ? base.rotation : base
        const rotation = lerpTriple(baseRotation, poseRotation, clamped)
        if (isPoseWithPosition(pose)) {
            const basePosition = isPoseWithPosition(base) ? base.position : pose.position
            out[jointId] = {rotation, position: lerpTriple(basePosition, pose.position, clamped)}
        } else {
            out[jointId] = rotation
        }
    }
    return out
}

const walking: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const bob = 0.017 * Math.cos(2 * TAU * (phase - 0.3))
    const roll = loopSin(phase, 1) * 0.022
    const left = footSwing(phase, 0.6)
    const right = footSwing(phaseOffset(phase, 0.5), 0.6)
    return {
        body: poseAt(
            [0.04 + loopSin(phase, 2, 0.35) * 0.014, loopSin(phase, 1) * 0.02, roll],
            [-loopSin(phase, 1) * 0.023, BODY_Y + bob, 0],
        ),
        withers: [0.02 - bob * 0.4, loopSin(phase, 1) * 0.03, -roll * 0.3],
        neck: [0.28 - bob * 0.55, loopSin(phase, 1, 0.2) * 0.04, -roll * 0.3],
        head: [-0.22 + bob * 0.3, -loopSin(phase, 1, 0.2) * 0.05, -roll * 0.5],
        ...loopTail(phase, 0.13, -loopSin(phase, 1) * 0.07, 1),
        ...walkWings(right, left, 0.425),
        ...walkLeg('l', left),
        ...walkLeg('r', right),
    }
}

/** 跑步：更快的双足步态、身体前倾、翅膀后掠 */
const sprinting: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const bob = -0.024 * Math.cos(2 * TAU * (phase - 0.21))
    const roll = loopSin(phase, 1) * 0.03
    const left = footSwing(phase, 0.44)
    const right = footSwing(phaseOffset(phase, 0.5), 0.44)
    return {
        body: poseAt(
            [0.065 + loopSin(phase, 2, 0.35) * 0.014, loopSin(phase, 1) * 0.024, roll],
            [-loopSin(phase, 1) * 0.016, BODY_Y - 0.038 + bob, 0],
        ),
        withers: [0.07 - bob * 0.5, loopSin(phase, 1) * 0.04, -roll * 0.35],
        neck: [0.34 - bob * 0.6, loopSin(phase, 1, 0.2) * 0.05, -roll * 0.35],
        head: [-0.26 + bob * 0.35, -loopSin(phase, 1, 0.2) * 0.06, -roll * 0.55],
        ...loopTail(phase, 0.14, -loopSin(phase, 1) * 0.08, 1),
        ...walkWings(right, left, 0.438),
        ...walkLeg('l', left),
        ...walkLeg('r', right),
    }
}

/** 飞行：完整上下振翅、双腿收起（悬停 / 升降共用同一轮廓） */
const flying: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const flap = loopSin(phase, 1)
    return {
        body: poseAt([-0.1 + flap * 0.02, 0, 0], [0, BODY_Y + loopSin(phase, 1, 0.4) * 0.012, 0]),
        withers: [-0.05 + flap * 0.015, 0, 0],
        neck: [0.24 - flap * 0.02, 0, 0],
        head: [-0.2 + flap * 0.015, 0, 0],
        // 翼腕、翼指先后滞后于肩部，换向时仍保留翼尖惯性。
        ...flappingWings(phase, false),
        ...loopTail(phase, 0.13, loopSin(phase, 1) * 0.04, 1),
        ...allLegs(0.55, 0.72, 0.22),
    }
}

/** 扩大翼根摆幅，保留翼腕和翼尖的相位滞后。 */
const fastFlying: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const flap = loopSin(phase, 1)
    return {
        ...flying(t, total),
        body: poseAt([-0.22 + flap * 0.06, 0, 0], [0, BODY_Y + loopSin(phase, 1, 0.4) * 0.032, 0]),
        ...flappingWings(phase, true),
        ...loopTail(phase, 0.21, flap * 0.09, 1),
        ...allLegs(0.72, 0.92, 0.26),
    }
}

const jumping: PoseFunction = (t) => {
    const k = clamp01(t / 0.4)
    return {
        body: poseAt([-0.15 - k * 0.04, 0, 0], [0, BODY_Y + 0.02 + k * 0.015, 0]), withers: [-0.04, 0, 0], neck: [0.3, 0, 0], head: [-0.24, 0, 0],
        ...wings(0.55 + k * 0.1, 0.28), ...freeTail(t, 1.6, 0.16, 0.05), ...allLegs(0.8, 0.82, 0.3),
    }
}

const falling: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    return {
        body: poseAt([0.1, 0, 0], [0, BODY_Y, 0]), withers: [0.02, 0, 0], neck: [0.2, 0, 0], head: [-0.15, 0, 0],
        ...wings(0.86, loopSin(phase, 2)), ...loopTail(phase, 0.16, 0.06, 1), ...allLegs(-0.3, 0.35, 0.12),
    }
}

const swimming: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const paddle = loopSin(phase, 1)
    return {
        body: poseAt([0.12, paddle * 0.02, 0], [0, BODY_Y + loopSin(phase, 2) * 0.008, 0]),
        withers: [0.02, 0, 0], neck: [0.15, 0, 0], head: [-0.1, 0, 0],
        ...wings(0.8, paddle), ...loopTail(phase, 0.17, paddle * 0.08, 1),
        lHip: [-paddle * 0.42, 0, 0], lKnee: [0.3 + Math.max(0, -paddle) * 0.2, 0, 0], lHock: [0, 0, 0],
        rHip: [paddle * 0.42, 0, 0], rKnee: [0.3 + Math.max(0, paddle) * 0.2, 0, 0], rHock: [0, 0, 0],
    }
}

const fastSwimming: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const paddle = loopSin(phase, 1)
    return {
        ...swimming(t, total),
        ...wings(0.55, paddle * 1.2),
        ...loopTail(phase, 0.26, paddle * 0.16, 1),
        lHip: [-paddle * 0.62, 0, 0], rHip: [paddle * 0.62, 0, 0],
    }
}

const floating: PoseFunction = flying

/** 双足飞龙以翼面压水，双腿配合收蹬。 */
const verticalSwim = (direction: 'up' | 'down' | 'kick', fast = false): PoseFunction => (t, total) => {
    const sign = direction === 'down' ? -1 : 1
    const kick = direction === 'kick'
    const paddle = kick ? 2 * smoothstep(clamp01(t / total * 1.8)) - 1 : loopSin(cyclePhase(t, total), 1)
    const bend = (1 - paddle) * (fast || kick ? 0.45 : 0.28)
    return {
        ...swimming(t, total),
        body: poseAt([sign * 0.52, 0, 0], [0, BODY_Y, 0]),
        ...wings(fast || kick ? 0.86 : 0.65, sign * paddle),
        lHip: [-bend, 0, 0], rHip: [-bend, 0, 0],
        lKnee: [0.1 + bend, 0, 0], rKnee: [0.1 + bend, 0, 0],
    }
}

const dying: PoseFunction = () => ({
    body: poseAt([0.5, 0, 0.3], [0, BODY_Y - 0.2, 0]), withers: [0.12, 0, 0.1], neck: [0.3, 0, 0.2], head: [0.2, 0, 0],
    ...foldedWings(0), ...allLegs(0.5, 0.8, 0.2),
})

const rolling: PoseFunction = (t) => {
    const k = clamp01(t / 0.55)
    return {
        body: poseAt([0.5 + k * 0.2, 0, 0.25 * k], [0, BODY_Y - 0.15 * k, 0]), withers: [0.1, 0, 0.1], neck: [0.55, 0, 0], head: [0.28, 0, 0],
        ...foldedWings(0), ...freeTail(t, 4, 0.1), ...allLegs(0.9, 0.9, 0.35),
    }
}

const flinching: PoseFunction = (t) => ({
    body: poseAt([-0.22, 0.04, -0.05], [0, BODY_Y, 0]), withers: [-0.05, 0, 0], neck: [-0.2, 0, 0.12], head: [0.18, -0.1, 0],
    ...foldedWings(0.02), ...freeTail(t, 5, 0.07), ...allLegs(-0.2, 0.3, 0),
})

const knockdown: PoseFunction = () => ({
    body: poseAt([0.66, 0, 0.38], [0, BODY_Y - 0.25, 0]), withers: [0.14, 0, 0.12], neck: [0.42, 0, 0.2], head: [0.2, 0, 0],
    ...foldedWings(0), ...allLegs(0.45, 0.8, 0.25),
})

const gettingUp: PoseFunction = (t) => {
    const k = smoothstep(t / 0.6)
    return {
        body: poseAt([0.66 * (1 - k), 0, 0.38 * (1 - k)], [0, BODY_Y - 0.25 * (1 - k), 0]),
        withers: [0.14 * (1 - k), 0, 0.12 * (1 - k)],
        neck: [0.42 * (1 - k), 0, 0.2 * (1 - k)],
        ...foldedWings(0), ...allLegs(0.45 * (1 - k), 0.8 * (1 - k), 0.25 * (1 - k)),
    }
}

const ladderMount: PoseFunction = (t) => {
    const k = smoothstep(clamp01(t / 0.38))
    return {
        body: poseAt([-0.9 * k, 0, 0], [0, BODY_Y + 0.1 * k, 0]),
        withers: [0.22 * k, 0, 0], neck: [0.35 * k, 0, 0], head: [0.28 * k, 0, 0],
        ...wings(0.65 + 0.15 * k, 0.2 * k),
        ...freeTail(t, 1.5, 0.08 * k),
        lHip: [-0.45 * k, 0, 0], lKnee: [0.75 * k, 0, 0], lHock: [0.2 * k, 0, 0],
        rHip: [-0.15 * k, 0, 0], rKnee: [0.45 * k, 0, 0], rHock: [0.12 * k, 0, 0],
    }
}

const ladderClimb: PoseFunction = (t, total) => {
    const phase = cyclePhase(t, total)
    const w = loopSin(phase, 1)
    return {
        body: poseAt([-0.95, w * 0.03, 0], [0, BODY_Y + 0.12, 0]),
        withers: [0.25, -w * 0.04, 0], neck: [0.38, w * 0.04, 0], head: [0.3, -w * 0.05, 0],
        /* 折叠双翼爪钩与双后足交替攀爬 */
        ...wings(0.75, w * 0.55),
        ...loopTail(phase, -0.25, w * 0.07, 1),
        lHip: [-0.35 - w * 0.38, 0, 0], lKnee: [0.68 + w * 0.32, 0, 0], lHock: [0.18, 0, 0],
        rHip: [-0.35 + w * 0.38, 0, 0], rKnee: [0.68 - w * 0.32, 0, 0], rHock: [0.18, 0, 0],
    }
}

const ladderDismount: PoseFunction = (t) => {
    const p = clamp01(t / 0.42)
    const stand = 1 - smoothstep(p)
    const push = Math.sin(Math.PI * p)
    return {
        body: poseAt([-0.9 * stand + 0.16 * push, 0, 0], [0, BODY_Y + 0.1 * stand, 0]),
        withers: [0.22 * stand, 0, 0], neck: [0.35 * stand, 0, 0], head: [0.28 * stand - 0.12 * push, 0, 0],
        ...wings(0.65 + 0.15 * stand, -0.2 * push),
        ...freeTail(t, 1.5, 0.08 * stand),
        lHip: [-0.35 * stand - 0.3 * push, 0, 0], lKnee: [0.65 * stand + 0.35 * push, 0, 0], lHock: [0.16 * stand, 0, 0],
        rHip: [-0.35 * stand - 0.3 * push, 0, 0], rKnee: [0.65 * stand + 0.35 * push, 0, 0], rHock: [0.16 * stand, 0, 0],
    }
}

const POSES: Partial<Record<CharacterStateName, PoseFunction>> = {
    walking, sprinting, jumping, falling, flying, swimming, floating, dying, rolling, flinching,
    fast_flying: fastFlying,
    fast_swimming: fastSwimming,
    ascending: verticalSwim('up'),
    fast_ascending: verticalSwim('up', true),
    descending: verticalSwim('down'),
    fast_descending: verticalSwim('down', true),
    swim_jumping: verticalSwim('kick'),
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

export const wyvernPose = (state: CharacterStateName): PoseFunction => POSES[state] ?? idle

const rightWingStrike = (segment: AttackSegment, t: number, sign: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const windup = gatherAttack(phase.windup)
    const strike = smoothstep(clamp01((phase.strike - 0.12) / 0.63))
    const recover = smoothstep(phase.recovery)
    const coil = windup * (1 - strike)
    const blade = segment.id.includes('wing_blade')
    const sweep = smoothstep(clamp01(phase.strike / 0.48)) * (1 - recover)
    const lag = attackFollowThrough(phase.recovery)
    const settle = strike * (1 - recover) + lag * (blade ? 0.24 : 0.13)
    const arc = Math.sin(Math.PI * strike) * (blade ? 0.44 : 0.25)
    const shake = lag
    /* 肩先提翼，躯干反向拧转后带翼扫出，避免肘部向内反折 */
    const pose: WingPose = {
        base: [-0.1 - coil * (sign > 0 ? 0.78 : 0.52) - settle * 0.33, sign * arc, 0.02 + coil * (blade ? 0.83 : 0.61) + settle * 0.09],
        elbow: [0.05 + coil * 0.05 - settle * 0.15, 0, 0],
        wrist: [0.1 + coil * 0.48 + settle * (blade ? 0.23 : 0.38), 0, 0],
        claw: [-0.08 - coil * 0.17 - settle * (blade ? 0.38 : 0.19), 0, 0],
        finger: [-settle * 0.08 - lag * 0.21, 0, 0],
    }
    return blendPoseFromIdle({
        body: poseAt(
            [0.03 - coil * 0.2 + settle * 0.091, -sign * (-coil * 0.43 + sweep * (blade ? 0.76 : 0.61)), sign * (coil * 0.1 - settle * 0.065)],
            [-sign * 0.066 * coil, BODY_Y - coil * 0.049 + settle * 0.012, -coil * 0.11 + sweep * 0.17],
        ),
        withers: [0.02 - coil * 0.06 + settle * 0.08, -sign * settle * 0.22, 0],
        neck: [0.28 + coil * 0.08 + settle * 0.14, sign * (coil * 0.3 + sweep * 0.25), 0],
        head: [-0.2 - coil * 0.06 - settle * 0.1, sign * settle * 0.35 + shake * 0.12, 0],
        jaw: [Math.max(0.08, coil * 0.35 - settle * 0.2), 0, 0],
        ...wingOf(sign, pose),
        ...braceWing(-sign, settle),
        ...freeTail(t, 3.6, 0.17, -sign * settle * 0.35),
        ...allLegs(0.02 + coil * 0.11 - settle * 0.1, 0.12 + settle * 0.08, 0.02),
    }, coil + settle)
}

const biteStrike = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const windup = gatherAttack(phase.windup)
    const strike = smoothstep(clamp01((phase.strike - 0.12) / 0.63))
    const recover = smoothstep(phase.recovery)
    const coil = windup * (1 - strike)
    const lunge = strike * (1 - recover)
    const shake = 0.32 * Math.sin(phase.recovery * TAU) * (1 - phase.recovery)
    return blendPoseFromIdle({
        body: poseAt([0.05 - coil * 0.24 + lunge * 0.19, -shake * 0.3, -shake * 0.05], [0, BODY_Y - coil * 0.03 + lunge * 0.01, -coil * 0.13 + lunge * 0.26]),
        withers: [0.02 + coil * 0.1 + lunge * 0.06, 0, 0],
        neck: [0.28 + coil * 0.2 + lunge * 0.55, shake * 0.35, 0],
        head: [-0.2 + coil * 0.12 - lunge * 0.35, shake, 0],
        jaw: [Math.max(0, windup * 0.92 * (1 - smoothstep(clamp01((phase.strike - 0.37) / 0.48)))), 0, 0],
        ...foldedWings(0.05 + coil * 0.05),
        ...freeTail(t, 3.2, 0.16, -shake * 0.7),
        ...allLegs(-0.04 - lunge * 0.23, 0.1 + lunge * 0.04, 0.02),
    }, coil + lunge)
}

const tailSpin = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const windup = gatherAttack(phase.windup)
    const recover = smoothstep(phase.recovery)
    const coil = windup * (1 - phase.strike)
    const spin = -TAU * smoothstep(phase.strike) - attackFollowThrough(phase.recovery) * 0.32
    /* 恢复段把甩尾滞后和扭头一起收回，避免收招后尾巴仍保持 60° 侧偏 */
    const settle = 1 - recover
    const lag = (coil * 0.42 + Math.sin(phase.strike * Math.PI) * 0.7 - phase.strike * 0.26) * settle
    /* 身体 yaw 含整周旋转，不能按包络回插（会在恢复段倒转一圈）；其余关节从 idle 平滑进入 */
    const active = coil + phase.strike * settle
    return blendPoseFromIdle({
        body: poseAt([0.02 + (coil * 0.12 - phase.strike * 0.04) * settle, coil * 0.35 * settle + spin, coil * 0.08 * settle], [0, BODY_Y - phase.strike * 0.02 * settle, 0]),
        withers: [0.02, 0, 0],
        neck: [0.25, (coil * 0.2 + phase.strike * 0.35) * settle, 0],
        head: [-0.2, (coil * 0.15 + phase.strike * 0.45) * settle, 0],
        ...wings(0.4 + coil * 0.15 * settle, 0.05),
        tailA: [0.02, lag * 0.55, 0],
        tailB: [0.02, lag * 0.75, 0],
        tailC: [0.01, lag * 0.8, 0],
        tailD: [0, lag * 0.86, 0],
        ...allLegs(0.3 + coil * 0.15 * settle, 0.35 + coil * 0.1 * settle, 0.08),
    }, active, ['body'])
}

const doubleClaw = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const windup = gatherAttack(phase.windup)
    const strike = smoothstep(clamp01((phase.strike - 0.12) / 0.63))
    const recover = smoothstep(phase.recovery)
    const coil = windup * (1 - strike)
    const heavy = segment.key === 'heavy'
    const blade = segment.id.includes('wing_blade')
    const slam = strike * (1 - recover) + attackFollowThrough(phase.recovery) * 0.21
    const drive = smoothstep(clamp01(phase.strike / 0.54)) * (1 - recover)
    const shake = attackFollowThrough(phase.recovery) * 0.29
    const pose: WingPose = {
        base: [-0.1 - coil * (heavy ? 0.87 : 0.65) - slam * 0.29, 0, 0.02 + coil * (blade ? 0.9 : 0.7) + slam * 0.085],
        elbow: [0.05 + coil * 0.05 - slam * 0.09, 0, 0],
        wrist: [0.1 + coil * 0.54 + slam * 0.37, 0, 0],
        claw: [-0.08 - coil * 0.12 - slam * (blade ? 0.53 : 0.32), 0, 0],
        finger: [-slam * 0.08, 0, 0],
    }
    return blendPoseFromIdle({
        body: poseAt([-0.02 - coil * (heavy ? 0.5 : 0.33) + drive * 0.14, -shake * 0.2, 0], [0, BODY_Y + coil * 0.045 - drive * 0.06 - slam * 0.024, -coil * 0.12 + drive * 0.21]),
        withers: [-0.05 - coil * 0.12 + slam * 0.18, 0, 0],
        neck: [0.28 + coil * 0.15 - slam * 0.05, 0, 0],
        head: [-0.2 - coil * 0.12 + slam * 0.12, shake, 0],
        jaw: [Math.max(0.1, coil * 0.3 + slam * 0.55), 0, 0],
        ...wingOf(-1, pose),
        ...wingOf(1, pose),
        ...freeTail(t, 3.8, 0.18, -slam * 0.2),
        ...allLegs(-0.05 + coil * 0.15 - slam * 0.08, 0.1 + slam * 0.06, 0.02),
    }, coil + slam)
}

const breathPose = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const windup = gatherAttack(phase.windup)
    // release 全程从龙口发出吐息，颈部须在蓄力末尾对准目标。
    const beam = segment.id.includes('laser')
    const lightning = segment.id.includes('lightning')
    const recoil = beam ? 0.018 : lightning ? 0.065 : segment.id.includes('fireball') ? 0.115 : 0.084
    const recover = smoothstep(phase.recovery)
    const inhale = Math.sin(Math.PI * windup)
    const blast = smoothstep(clamp01((phase.windup - 0.56) / 0.44)) * (1 - recover)
    // 火焰和雷电先后坐再回正，持续光束保持瞄准。
    const pulse = Math.sin(Math.PI * (beam ? phase.strike : gatherAttack(phase.strike))) * recoil
    /* 吐息结束后收翼、合颚，回到可自然衔接待机的姿态 */
    const settle = 1 - recover
    return blendPoseFromIdle({
        body: poseAt(
            [-0.1 * settle - inhale * 0.18 + blast * 0.18 - pulse, 0, 0],
            [0, BODY_Y - inhale * 0.025 + blast * 0.01, -pulse + blast * 0.027],
        ),
        withers: [-0.05 * settle - inhale * 0.12 + blast * 0.1, 0, 0],
        neck: [0.3 * settle + inhale * 0.15 + blast * 0.08, 0, 0],
        head: [-0.2 * settle - inhale * 0.12 + blast * 0.25 + pulse, 0, 0],
        jaw: [Math.max(0.2 * settle, inhale * 0.64 + blast * (beam ? 0.6 : 0.9)), 0, 0],
        ...wings((0.8 + inhale * 0.12 - blast * 0.08) * settle, blast * (lightning ? 0.38 : 0.2)),
        ...freeTail(t, 2.6, 0.14, -blast * 0.12),
        ...allLegs(0.2 + inhale * 0.15 + blast * 0.05, 0.3 + inhale * 0.1, 0.05),
    }, Math.max(inhale, blast))
}

/** 腾空时按段交替左右翼出招，另一侧翼保持平衡；双爪段同时向前下方探出。 */
const airClaw = (segment: AttackSegment, t: number): JointEulers => {
    const phase = attackPhaseProgress(t, segment)
    const sweep = smoothstep(clamp01(phase.strike / 0.69)) * (1 - smoothstep(phase.recovery))
    const gather = gatherAttack(phase.windup) * (1 - phase.strike)
    const both = segment.step === 2
    const side: 1 | -1 = segment.step % 2 === 1 ? 1 : -1
    const other: 1 | -1 = side === 1 ? -1 : 1
    const strike: WingPose = {
        base: [-0.17 - gather * 0.59, 0, -0.56 + sweep * (both ? 0.5 : 0.36)],
        elbow: [-0.08 - sweep * 0.42, 0, 0.95 - sweep * 1.24],
        wrist: [0.34 + sweep * 0.42, 0, 0],
        claw: [-0.15 + sweep * (segment.id.includes('wing_blade') ? -0.23 : 0.14), 0, 0],
        finger: [0, 0, -0.18],
    }
    const guard: WingPose = {
        base: [-0.12, 0, -0.96], elbow: [0.08, 0, 1.52], wrist: [0.1, 0, 0],
        claw: [-0.1, 0, 0], finger: [0.1, 0, -0.23],
    }
    return {
        body: poseAt([
            0.06 - gather * 0.19 + sweep * (both ? 0.32 : 0.19),
            both ? 0 : side * 0.24 * (gather - sweep),
            both ? 0 : -side * 0.16 * sweep,
        ], [0, BODY_Y, 0]),
        withers: [-0.04, 0, 0], neck: [0.23, 0, 0], head: [-0.22, 0, 0],
        jaw: [0.12 + sweep * 0.26, 0, 0],
        ...wingOf(side, strike),
        ...wingOf(other, both ? strike : guard),
        ...allLegs(0.33, 0.64, -0.28),
        ...freeTail(t, 2.8, 0.1, 0),
    }
}

/** 攻击姿态：吐息（远程模组）与爪击（五段）分离；按段 id / attackWeaponId 判别。 */
export const wyvernAttackPose = (segment: AttackSegment): PoseFunction => {
    const isBreath = segment.attackWeaponId !== undefined || segment.id.startsWith('breath_')
    if (isBreath) return (t) => breathPose(segment, t)
    /* 重爪：双翼高举后双爪下砸（与轻击第 5 段同源但占用重击节奏与蓄力） */
    if (segment.key === 'heavy') return (t) => doubleClaw(segment, t)
    if (segment.key === 'air') {
        return (t) => airClaw(segment, t)
    }
    switch (segment.step) {
        case 1: return (t) => rightWingStrike(segment, t, 1)
        case 2: return (t) => rightWingStrike(segment, t, -1)
        case 3: return (t) => biteStrike(segment, t)
        case 4: return (t) => tailSpin(segment, t)
        default: return (t) => doubleClaw(segment, t)
    }
}
