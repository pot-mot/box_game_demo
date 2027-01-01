import {buildCharacterSkeletonDefinition} from '../../skeleton/skeleton.ts'

/** 可动画关节 id 列表（V2 34 节点，不含两个物理碰撞块辅助节点，顺序固定） */
export const CHARACTER_JOINT_IDS = [
    'root',
    'pelvis',
    'spine',
    'chest',
    'headNeck',
    'head',
    'headTop',
    'backWeaponMount',
    'rightClavicle',
    'rightArmShoulder',
    'rightArmElbow',
    'rightWristPivot',
    'rightHandPivot',
    'rightWeaponMount',
    'rightWaistMount',
    'rightLegHip',
    'rightLegKnee',
    'rightFoot',
    'rightToe',
    'rightToeTip',
    'rightHeel',
    'leftClavicle',
    'leftArmShoulder',
    'leftArmElbow',
    'leftWristPivot',
    'leftHandPivot',
    'leftWeaponMount',
    'leftWaistMount',
    'leftLegHip',
    'leftLegKnee',
    'leftFoot',
    'leftToe',
    'leftToeTip',
    'leftHeel',
] as const

export type CharacterJointId = typeof CHARACTER_JOINT_IDS[number]

/** 下半身行走叠加层所用关节 */
export const WALK_LEG_JOINTS: readonly CharacterJointId[] = [
    'rightLegHip', 'rightLegKnee', 'leftLegHip', 'leftLegKnee',
]

const buildRestPositions = (): Readonly<Record<CharacterJointId, readonly [number, number, number]>> => {
    const def = buildCharacterSkeletonDefinition()
    const byId = new Map(def.joints.map(joint => [joint.id, joint.position] as const))
    const out = {} as Record<CharacterJointId, readonly [number, number, number]>
    for (const id of CHARACTER_JOINT_IDS) {
        const position = byId.get(id)
        if (position === undefined) throw new Error(`骨架定义缺少关节：${id}`)
        out[id] = position
    }
    return out
}

/** 关节静止局部位置（直接派生自 `buildCharacterSkeletonDefinition`，相对父关节） */
export const CHARACTER_JOINT_REST_POSITIONS: Readonly<Record<CharacterJointId, readonly [number, number, number]>> =
    buildRestPositions()
