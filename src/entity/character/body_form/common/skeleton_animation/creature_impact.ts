import {isPoseWithPosition, type JointEulers, type JointPose} from '../creature_runtime/pose.ts'
import type {ImpactMotion} from './impact.ts'

/** 四足以肩胯分担冲击，双足以髋膝收折。兽形的根不参与翻倒。 */
export const creatureImpact = (rest: JointEulers) => {
    const body = rest.body
    if (!body || !isPoseWithPosition(body)) return
    const [x, height, z] = body.position
    const legs = ['fl', 'fr', 'rl', 'rr', 'l', 'r'].filter(id => rest[id + 'Hip'])
    const joints = ['body', 'neck', 'head', ...legs.flatMap(id => [id + 'Hip', id + 'Knee'])]
    if (rest.withers) joints.push('withers')
    const sample = ({side, forward, recoil, lag, fold, ground, contact}: ImpactMotion): JointEulers => {
        const sink = 0.1 * fold + 0.42 * ground + 0.055 * contact
        const roll = side * (0.28 * recoil + 0.58 * ground)
        const pitch = forward * (0.24 * recoil + 0.13 * ground)
        const pose: Record<string, JointPose> = {
            body: {
                rotation: [pitch, side * 0.12 * lag, -roll],
                position: [x + side * height * sink * 0.35, height * (1 - sink), z + forward * fold * 0.08],
            },
            neck: [forward * 0.21 * lag + 0.22 * ground, -side * 0.32 * lag, -0.31 * roll],
            head: [0.16 * lag - 0.13 * contact, -side * (0.18 * lag + 0.29 * ground), 0.3 * roll],
        }
        if (rest.withers) pose.withers = [0.42 * pitch, 0.14 * side * recoil, -0.22 * roll]
        for (const id of legs) {
            const near = id.endsWith('l') ? side : -side
            const load = id.length === 1 ? 0 : id.startsWith('f') ? forward : -forward
            const flex = (0.34 * fold + 1.14 * ground + 0.2 * contact) * (1 + 0.3 * near + 0.25 * load)
            pose[id + 'Hip'] = [-0.53 * flex - pitch, 0, 0.46 * roll]
            pose[id + 'Knee'] = [flex, 0, 0]
        }
        return pose
    }
    return {joints, sample}
}
