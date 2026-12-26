import {clamp01, cyclePhase, loopSin, smoothstep} from './gait.ts'
import {poseAt, type PoseFunction} from './pose.ts'

/** 四足升降时前肢划水，后肢同步收蹬。蹬水只做一次伸展。 */
export const quadrupedWaterPose = (
    floating: PoseFunction, bodyY: number, bodyZ: number, direction: 'up' | 'down' | 'kick', fast = false,
): PoseFunction => (t, total) => {
    const kick = direction === 'kick'
    const sign = direction === 'down' ? -1 : 1
    const phase = cyclePhase(t, total)
    const drive = kick ? smoothstep(clamp01(t / total * 1.8)) : (1 + loopSin(phase, 1)) * 0.5
    const power = kick ? 1.2 : fast ? 1 : 0.65
    const tuck = (1 - drive) * power
    const stroke = sign * (drive - 0.5) * power
    const tilt = sign * (0.45 + stroke * 0.12)
    return {
        ...floating(t, total),
        body: poseAt([tilt, 0, 0], [0, bodyY, bodyZ]),
        neck: [sign * 0.12, 0, 0],
        head: [-tilt * 0.45, 0, 0],
        flHip: [-0.25 + stroke, 0, 0], frHip: [-0.25 + stroke, 0, 0],
        flKnee: [0.2 + tuck, 0, 0], frKnee: [0.2 + tuck, 0, 0],
        rlHip: [0.4 - tuck * 0.65, 0, 0], rrHip: [0.4 - tuck * 0.65, 0, 0],
        rlKnee: [0.15 + tuck * 0.8, 0, 0], rrKnee: [0.15 + tuck * 0.8, 0, 0],
    }
}
