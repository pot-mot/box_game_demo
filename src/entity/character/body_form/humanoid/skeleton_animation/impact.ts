import {Euler, Quaternion} from 'three'
import type {JointEulers} from '../../common/creature_runtime/pose.ts'
import type {ImpactMotion} from '../../common/skeleton_animation/impact.ts'
import {CHARACTER_JOINT_REST_POSITIONS} from './clips/rest_pose.ts'

const IDENTITY_Q = new Quaternion()
const splitHalf = (rx: number, ry: number, rz: number): readonly [number, number, number] => {
    const half = new Quaternion().slerpQuaternions(
        IDENTITY_Q,
        new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'XYZ')),
        0.5,
    )
    const e = new Euler().setFromQuaternion(half, 'XYZ')
    return [e.x, e.y, e.z]
}

export const IMPACT_JOINTS = [
    'pelvis', 'spine', 'chest', 'headNeck', 'head', 'leftArmShoulder', 'rightArmShoulder', 'leftArmElbow', 'rightArmElbow',
    'leftLegHip', 'rightLegHip', 'leftLegKnee', 'rightLegKnee',
]

// 局部 +X 是左侧。仰倒收颏、屈腿，前扑伸臂撑地，侧倒由近地侧肩肘先缓冲。
export const humanoidImpact = ({
    side, forward, recoil, lag, fold, ground, contact,
}: ImpactMotion): JointEulers => {
    const front = Math.max(0, forward)
    const back = Math.max(0, -forward)
    const lateral = Math.abs(side)
    const tuck = 0.24 * ground + 0.34 * contact
    const bend = 0.42 * fold + 0.23 * recoil
    const reach = front * (0.88 * fold - 0.28 * ground)
    const arm = 0.38 * lag - 0.64 * recoil - reach - (0.28 * back + 0.63 * lateral) * ground
    const spread = 0.38 * recoil + (0.38 + 0.48 * back - 0.16 * lateral) * ground
    const brace = side * (0.44 * lag + 0.46 * ground)
    const elbow = -0.12 - 0.83 * lag - 0.46 * contact - (0.26 + 0.84 * front) * ground
    const stagger = side * (0.22 * lag + 0.19 * ground)
    const knee = bend + (0.23 + 0.4 * back + 0.17 * lateral) * ground
    const hip = -knee * 0.53 - 0.05 * back * ground + 0.12 * front * fold
    const torsoHalf = splitHalf(
        forward * (0.39 * recoil - 0.11 * contact) + (back - front) * 0.1 * ground,
        side * (0.33 * lag + 0.16 * ground),
        -side * (0.41 * recoil + 0.12 * fold - 0.09 * ground),
    )
    const headHalf = splitHalf(
        forward * (0.26 * lag - tuck),
        -0.31 * side * lag + 0.35 * front * ground,
        side * (tuck - 0.19 * lag),
    )
    return {
        pelvis: {
            rotation: [0, 0, 0],
            position: [
                side * 0.07 * fold,
                CHARACTER_JOINT_REST_POSITIONS.pelvis[1] - 0.09 * bend - 0.14 * fold,
                forward * 0.055 * lag,
            ],
        },
        spine: {rotation: torsoHalf, position: CHARACTER_JOINT_REST_POSITIONS.spine},
        chest: {rotation: torsoHalf, position: CHARACTER_JOINT_REST_POSITIONS.chest},
        headNeck: headHalf,
        head: headHalf,
        leftArmShoulder: [arm - brace, -0.23 * brace, spread - 0.68 * brace],
        rightArmShoulder: [arm + brace, -0.23 * brace, -spread - 0.68 * brace],
        leftArmElbow: [elbow + 0.36 * brace, 0, 0],
        rightArmElbow: [elbow - 0.36 * brace, 0, 0],
        leftLegHip: [hip - stagger, 0, 0.12 * ground + 0.1 * side * fold],
        rightLegHip: [hip + stagger, 0, -0.12 * ground + 0.1 * side * fold],
        leftLegKnee: [knee + stagger, 0, 0],
        rightLegKnee: [knee - stagger, 0, 0],
    }
}
