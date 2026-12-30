import {Euler, Quaternion, Vector3} from 'three'
import type {JointEulers} from '../creature_runtime/pose.ts'
import {isPoseWithPosition} from '../creature_runtime/pose.ts'
import type {JointPose as SkeletonJointPose, Skeleton, SkeletonPose} from '../../../../../skeleton/skeleton.ts'

/** 动画系统独占转换工作区，结果只供同步 applyPose 消费。未采样的关节不得沿用上一帧。 */
export const createPoseWriter = () => {
    const pool = new Map<string, SkeletonJointPose>()
    const jointPoses = new Map<string, SkeletonJointPose>()
    const result: SkeletonPose = {jointPoses, boneRolls: new Map()}
    const euler = new Euler()
    const leadRotation = new Quaternion()
    const leadPosition = new Vector3()
    return (pose: JointEulers, skeleton: Skeleton, lead?: JointEulers, weight = 0): void => {
        jointPoses.clear()
        for (const id in pose) {
            if (!Object.hasOwn(pose, id)) continue
            let output = pool.get(id)
            if (!output) {
                output = {position: new Vector3(), rotation: new Quaternion()}
                pool.set(id, output)
            }
            const input = pose[id]
            if (isPoseWithPosition(input)) {
                output.position.fromArray(input.position)
                euler.set(...input.rotation)
            } else {
                const current = skeleton.findJoint(id)
                if (!current) continue
                output.position.copy(current.position)
                euler.set(...input)
            }
            output.rotation.setFromEuler(euler)
            const next = lead?.[id]
            if (next && id !== 'root' && weight > 0) {
                if (isPoseWithPosition(next)) {
                    output.position.lerp(leadPosition.fromArray(next.position), weight)
                    euler.set(...next.rotation)
                } else euler.set(...next)
                output.rotation.slerp(leadRotation.setFromEuler(euler), weight)
            }
            jointPoses.set(id, output)
        }
        skeleton.applyPose(result)
    }
}
