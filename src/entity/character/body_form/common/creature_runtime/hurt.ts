import type {HurtBlock} from '../../../../../character/hurt_blocks.ts'
import type {SkeletonDefinition} from '../../../../../skeleton/anim/serialization.ts'

type Point = readonly [number, number, number]

/** 受击柱沿父骨局部线段延伸，半径独立于外观。旋转顺序与 worldizeHurtBlock 一致。 */
export const segmentHurt = (
    id: string, jointId: string, [x, y, z]: Point, radius: number, [a, b, c]: Point = [0, 0, 0],
): HurtBlock => {
    const dx = x - a, dy = y - b, dz = z - c
    const radial = Math.hypot(dx, dy)
    const height = Math.hypot(radial, dz)
    if (height === 0) throw new Error(`受击段长度为零 ${id}`)
    return {
        id, jointId, shape: {kind: 'cylinder', radius, height},
        offsetLocal: {x: (x + a) / 2, y: (y + b) / 2, z: (z + c) / 2},
        rotationLocal: {x: Math.atan2(dz, radial), y: 0, z: Math.atan2(-dx, dy)},
    }
}

/** 从静止骨架取父子骨段，姿态更新由父关节世界矩阵驱动。 */
export const boneHurtBuilder = (skeleton: SkeletonDefinition) =>
    (id: string, child: string, radius: number): HurtBlock => {
        const end = skeleton.joints.find(joint => joint.id === child)
        if (!end?.parentId) throw new Error(`受击段缺少父关节 ${child}`)
        return segmentHurt(id, end.parentId, end.position, radius)
    }

export const boxHurt = (id: string, jointId: string, [x, y, z]: Point, [w, h, d]: Point): HurtBlock => ({
    id, jointId, offsetLocal: {x, y, z}, shape: {kind: 'box', half: {x: w, y: h, z: d}},
})
