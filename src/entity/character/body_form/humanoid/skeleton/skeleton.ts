import type {SkeletonDefinition} from '../../../../../skeleton/anim/serialization.ts'
import {translate, type StringLocaleKey} from '../../../../../i18n/index.ts'
import type {ColliderSpec} from '../../common/types.ts'
import {
    MODEL_BASE_HEIGHT,
    MODEL_BASE_WIDTH,
    HEAD_WIDTH_RATIO,
    BODY_DEPTH_RATIO,
    ARM_WIDTH_RATIO,
    LEG_WIDTH_RATIO,
} from '../../../../../render/constants.ts'
import {LANDMARKS as L} from './v2/constants.ts'
import {buildHumanoidRig} from './v2/rig.ts'

/** 背部武器挂点默认斜挂旋转（绕 -Z 倾斜 0.9rad） */
const BACK_WEAPON_MOUNT_ROTATION: readonly [number, number, number, number] = [0, 0, -0.43487, 0.90045]

/**
 * 人形预设骨架定义：以 V2 34 节点 `buildHumanoidRig` 为唯一真源（静止姿态统一垂臂，语义骨段 ID 由 rig.ts 直接生成），
 * 追加 `lowerBodyCollider` / `upperBodyCollider` 两个物理碰撞块辅助节点（共 36 节点）。
 *
 * 锚点约定：`root` = 脚底（`y = 0`），`pelvis` 位于髋高 `L.hip`，带动双腿与脊柱；
 * 手臂链路：`Clavicle → ArmShoulder → ArmElbow → WristPivot → HandPivot → WeaponMount`。
 */
export const buildCharacterSkeletonDefinition = (): SkeletonDefinition => {
    const rig = buildHumanoidRig({height: MODEL_BASE_HEIGHT})
    const identity: readonly [number, number, number, number] = [0, 0, 0, 1]

    /* 物理碰撞块拆分位置（上/下半身半胶囊中心）：与人形体形 `colliderLayout` 的胶囊拆分一致 */
    const colliderC = MODEL_BASE_HEIGHT / 2
    const colliderR = MODEL_BASE_WIDTH / 2
    const colliderN = colliderC - colliderR
    const lowerColliderY = colliderC - colliderN / 2
    const upperColliderY = colliderC + colliderN / 2

    const joints = rig.skeleton.joints.map(joint =>
        joint.id === 'backWeaponMount'
            ? {...joint, rotation: BACK_WEAPON_MOUNT_ROTATION}
            : joint,
    )

    return {
        joints: [
            ...joints,
            /* 物理碰撞块节点（非动画关节）：控制上/下半身半胶囊碰撞体，随根 / 胸椎运动 */
            {id: 'lowerBodyCollider', name: '下半身碰撞块', parentId: 'root', position: [0, lowerColliderY, 0], rotation: identity},
            {id: 'upperBodyCollider', name: '上半身碰撞块', parentId: 'chest', position: [0, upperColliderY - L.chest * MODEL_BASE_HEIGHT, 0], rotation: identity},
        ],
        bones: rig.skeleton.bones,
    }
}

/** 人形预设关节 id → 本地化名称键（自定义关节回退原始名） */
export const HUMANOID_JOINT_NAME_KEYS: Record<string, StringLocaleKey> = {
    root: 'skeleton.joint.root',
    pelvis: 'skeleton.joint.pelvis',
    spine: 'skeleton.joint.spine',
    chest: 'skeleton.joint.chest',
    headNeck: 'skeleton.joint.headNeck',
    head: 'skeleton.joint.head',
    headTop: 'skeleton.joint.headTop',
    backWeaponMount: 'skeleton.joint.backWeaponMount',
    rightClavicle: 'skeleton.joint.rightClavicle',
    rightArmShoulder: 'skeleton.joint.rightArmShoulder',
    rightArmElbow: 'skeleton.joint.rightArmElbow',
    rightWristPivot: 'skeleton.joint.rightWristPivot',
    rightHandPivot: 'skeleton.joint.rightHandPivot',
    rightWeaponMount: 'skeleton.joint.rightWeaponMount',
    rightWaistMount: 'skeleton.joint.rightWaistMount',
    rightLegHip: 'skeleton.joint.rightLegHip',
    rightLegKnee: 'skeleton.joint.rightLegKnee',
    rightFoot: 'skeleton.joint.rightFoot',
    rightToe: 'skeleton.joint.rightToe',
    rightToeTip: 'skeleton.joint.rightToeTip',
    rightHeel: 'skeleton.joint.rightHeel',
    leftClavicle: 'skeleton.joint.leftClavicle',
    leftArmShoulder: 'skeleton.joint.leftArmShoulder',
    leftArmElbow: 'skeleton.joint.leftArmElbow',
    leftWristPivot: 'skeleton.joint.leftWristPivot',
    leftHandPivot: 'skeleton.joint.leftHandPivot',
    leftWeaponMount: 'skeleton.joint.leftWeaponMount',
    leftWaistMount: 'skeleton.joint.leftWaistMount',
    leftLegHip: 'skeleton.joint.leftLegHip',
    leftLegKnee: 'skeleton.joint.leftLegKnee',
    leftFoot: 'skeleton.joint.leftFoot',
    leftToe: 'skeleton.joint.leftToe',
    leftToeTip: 'skeleton.joint.leftToeTip',
    leftHeel: 'skeleton.joint.leftHeel',
    lowerBodyCollider: 'skeleton.joint.lowerBodyCollider',
    upperBodyCollider: 'skeleton.joint.upperBodyCollider',
}

/** 人形关节本地化显示名（未知 id 回退原始名） */
export const humanoidJointDisplayName = (id: string, fallback: string): string => {
    const key = HUMANOID_JOINT_NAME_KEYS[id]
    return key === undefined ? fallback : translate(key)
}

/**
 * 人形碰撞布局（骨架唯一来源）：上下半竖直胶囊拼接等价单一胶囊。
 * 半径 = 半宽；中间圆柱半高 = (总半高 − 半径)/2。
 */
const COLLIDER_RADIUS = MODEL_BASE_WIDTH / 2
const COLLIDER_HALF_HEIGHT = MODEL_BASE_HEIGHT / 2 - COLLIDER_RADIUS
const HALF_CAPSULE_HALF_HEIGHT = COLLIDER_HALF_HEIGHT / 2

export const HUMANOID_COLLIDER_LAYOUT: readonly ColliderSpec[] = [
    {nodeId: 'lowerBodyCollider', kind: 'capsule', radius: COLLIDER_RADIUS, halfHeight: HALF_CAPSULE_HALF_HEIGHT, offsetY: -HALF_CAPSULE_HALF_HEIGHT},
    {nodeId: 'upperBodyCollider', kind: 'capsule', radius: COLLIDER_RADIUS, halfHeight: HALF_CAPSULE_HALF_HEIGHT, offsetY: HALF_CAPSULE_HALF_HEIGHT},
]

/** 预设部件尺寸（与 V2 `LANDMARKS` 唯一真源完全一致，保留踝离地高度，供受击块与外观装配使用） */
export const PRESET_PART_SIZES = {
    bodyW: MODEL_BASE_WIDTH,
    bodyH: (L.neck - L.hip) * MODEL_BASE_HEIGHT,
    bodyD: MODEL_BASE_WIDTH * BODY_DEPTH_RATIO,
    headW: MODEL_BASE_WIDTH * HEAD_WIDTH_RATIO,
    headH: (1 - L.neck) * MODEL_BASE_HEIGHT,
    crownOffset: (1 - L.head) * MODEL_BASE_HEIGHT,
    armW: MODEL_BASE_WIDTH * ARM_WIDTH_RATIO,
    armD: MODEL_BASE_WIDTH * ARM_WIDTH_RATIO,
    upperArmH: L.upperArm * MODEL_BASE_HEIGHT,
    forearmH: (L.forearm + L.palm) * MODEL_BASE_HEIGHT,
    legW: MODEL_BASE_WIDTH * LEG_WIDTH_RATIO,
    legD: MODEL_BASE_WIDTH * LEG_WIDTH_RATIO,
    thighH: (L.hip - L.knee) * MODEL_BASE_HEIGHT,
    shinH: (L.knee - L.ankle) * MODEL_BASE_HEIGHT,
} as const
