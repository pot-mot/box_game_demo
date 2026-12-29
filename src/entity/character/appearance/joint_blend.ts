import type {Group, Quaternion} from 'three'
import type {CreatureModel} from './types.ts'

/** 参与过渡混合的关节快照（旋转 + 位置） */
export interface JointSnapshot {
    readonly joint: Group
    readonly rotation: Quaternion
    readonly px: number
    readonly py: number
    readonly pz: number
}

/**
 * 收集参与过渡混合的关节（顺序稳定）。
 * 根关节不参与：根位移由物理 body / 展示根姿态管理，根旋转由世界朝向管理；
 * 若把根写入快照，状态切换时会把模型拉回切换前的位置（编辑模式战斗表现为原地抖动/闪回出生点）。
 */
export const snapshotJoints = (model: CreatureModel): readonly JointSnapshot[] =>
    [...model.jointGroups.entries()]
        .filter(([jointId]) => jointId !== 'root')
        .map(([, joint]) => ({
            joint,
            rotation: joint.quaternion.clone(),
            px: joint.position.x, py: joint.position.y, pz: joint.position.z,
        }))

/**
 * 状态过渡：把当前关节向切换前快照加权收敛（三次平滑插值，旋转取最短弧）。
 * 返回新的累计时间；调用方在 `>= duration` 后清空快照。
 */
export const applyJointBlend = (
    snapshots: readonly JointSnapshot[],
    elapsed: number,
    dt: number,
    duration: number,
): number => {
    const next = elapsed + dt
    const u = Math.min(next / duration, 1)
    const k = u * u * (3 - 2 * u)
    for (const snap of snapshots) {
        const joint = snap.joint
        joint.quaternion.slerp(snap.rotation, 1 - k)
        joint.position.x = snap.px + (joint.position.x - snap.px) * k
        joint.position.y = snap.py + (joint.position.y - snap.py) * k
        joint.position.z = snap.pz + (joint.position.z - snap.pz) * k
    }
    return next
}
