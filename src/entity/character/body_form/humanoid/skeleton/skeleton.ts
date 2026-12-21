import type {SkeletonDefinition} from '../../../../../skeleton/anim/serialization.ts'
import {translate, type StringLocaleKey} from '../../../../../i18n/index.ts'
import type {ColliderSpec} from '../../common/types.ts'
import {
    MODEL_BASE_HEIGHT,
    MODEL_BASE_WIDTH,
    HEAD_RATIO,
    BODY_RATIO,
    HIP_Y,
    HEAD_WIDTH_RATIO,
    BODY_DEPTH_RATIO,
    ARM_WIDTH_RATIO,
    LEG_WIDTH_RATIO,
    ARM_X_GAP,
    SHOULDER_HEIGHT,
    LEG_X_GAP,
} from '../../../../../render/constants.ts'

/**
 * 人形预设骨架定义：与方块人模型（entity/character/appearance）层级同构，
 * 另补 foot 末端关节使小腿骨骼段完整；rightHandPivot → rightWristPivot 作为手部段。
 * 比例常量来自 render 层共享定义，与生产模型一致。
 * 锚点约定：root = 脚底（落在地面 y=0，与生产模型 group 原点一致），
 * 髋部（spine 关节）与双腿髋关节均抬升到腿高 HIP_Y，骨骼段不再出现退化零长段。
 *
 * **武器挂点**：右腕/左腕下各挂一个零偏移关节 `rightWeaponMount` / `leftWeaponMount`——
 * 它们是「武器占用的两个骨骼位」：武器主体挂在右手挂点（跟随右手动画），
 * 左手挂点是双手武器的副握点（生产由离线烘焙的支撑手双轨驱动；bone_edit 可用 IK 工具预览）。
 * `backWeaponMount` 为背部视觉挂点（双手共持时副手武器挂背），不参与动画关键帧记录。
 * 三者均不参与动画关键帧记录（无 clip 轨道），仅作为挂载/求解目标。
 */
export const buildCharacterSkeletonDefinition = (): SkeletonDefinition => {
    const bodyW = MODEL_BASE_WIDTH
    const bodyH = MODEL_BASE_HEIGHT * BODY_RATIO
    const headH = MODEL_BASE_HEIGHT * HEAD_RATIO
    const hipH = HIP_Y / 2
    const shinH = HIP_Y / 2
    const upperArmH = bodyH / 2
    const forearmH = bodyH / 2
    const shoulderX = bodyW / 2 + ARM_X_GAP
    const hipX = LEG_X_GAP
    const identity: readonly [number, number, number, number] = [0, 0, 0, 1]

    /* 物理碰撞块拆分位置（上/下半身半胶囊中心）：与人形体形 `colliderLayout` 的胶囊拆分一致 */
    const colliderC = MODEL_BASE_HEIGHT / 2
    const colliderR = MODEL_BASE_WIDTH / 2
    const colliderN = colliderC - colliderR
    const lowerColliderY = colliderC - colliderN / 2
    const upperColliderY = colliderC + colliderN / 2

    return {
        joints: [
            {id: 'root', name: '根', position: [0, 0, 0], rotation: identity},
            {id: 'spine', name: '髋部', parentId: 'root', position: [0, HIP_Y, 0], rotation: identity},
            {id: 'headNeck', name: '颈部', parentId: 'spine', position: [0, bodyH, 0], rotation: identity},
            {id: 'headTop', name: '头顶', parentId: 'headNeck', position: [0, headH, 0], rotation: identity},
            {id: 'rightArmShoulder', name: '右肩', parentId: 'spine', position: [-shoulderX, SHOULDER_HEIGHT, 0], rotation: identity},
            {id: 'rightArmElbow', name: '右肘', parentId: 'rightArmShoulder', position: [0, -upperArmH, 0], rotation: identity},
            {id: 'rightHandPivot', name: '右手', parentId: 'rightArmElbow', position: [0, -forearmH, 0], rotation: identity},
            {id: 'rightWristPivot', name: '右腕', parentId: 'rightHandPivot', position: [0, 0, 0], rotation: identity},
            {id: 'rightWeaponMount', name: '右手武器挂点', parentId: 'rightWristPivot', position: [0, 0, 0], rotation: identity},
            {id: 'leftArmShoulder', name: '左肩', parentId: 'spine', position: [shoulderX, SHOULDER_HEIGHT, 0], rotation: identity},
            {id: 'leftArmElbow', name: '左肘', parentId: 'leftArmShoulder', position: [0, -upperArmH, 0], rotation: identity},
            {id: 'leftHandPivot', name: '左手', parentId: 'leftArmElbow', position: [0, -forearmH, 0], rotation: identity},
            {id: 'leftWristPivot', name: '左腕', parentId: 'leftHandPivot', position: [0, 0, 0], rotation: identity},
            {id: 'leftWeaponMount', name: '左手武器挂点', parentId: 'leftWristPivot', position: [0, 0, 0], rotation: identity},
            /* 背部武器挂点（视觉挂点）：双手共持时副手武器挂到背后（绕 -Z 倾斜 0.9rad 斜挂） */
            {id: 'backWeaponMount', name: '背部武器挂点', parentId: 'spine', position: [0, bodyH * 0.55, -bodyW * BODY_DEPTH_RATIO * 0.6], rotation: [0, 0, -0.43487, 0.90045]},
            {id: 'rightLegHip', name: '右髋', parentId: 'root', position: [-hipX, HIP_Y, 0], rotation: identity},
            {id: 'rightLegKnee', name: '右膝', parentId: 'rightLegHip', position: [0, -hipH, 0], rotation: identity},
            {id: 'rightFoot', name: '右脚', parentId: 'rightLegKnee', position: [0, -shinH, 0], rotation: identity},
            {id: 'leftLegHip', name: '左髋', parentId: 'root', position: [hipX, HIP_Y, 0], rotation: identity},
            {id: 'leftLegKnee', name: '左膝', parentId: 'leftLegHip', position: [0, -hipH, 0], rotation: identity},
            {id: 'leftFoot', name: '左脚', parentId: 'leftLegKnee', position: [0, -shinH, 0], rotation: identity},
            /* 物理碰撞块节点（非动画关节）：控制上/下半身半胶囊碰撞体，随脊柱 / 根运动 */
            {id: 'lowerBodyCollider', name: '下半身碰撞块', parentId: 'root', position: [0, lowerColliderY, 0], rotation: identity},
            {id: 'upperBodyCollider', name: '上半身碰撞块', parentId: 'spine', position: [0, upperColliderY - HIP_Y, 0], rotation: identity},
        ],
        bones: [
            /* 躯干段沿脊柱向上（髋部 → 肩部）；头部段 = 颈根 → 头顶，与向上挂载的头部件同轴 */
            {id: 'torso', name: '躯干', headJointId: 'spine', tailJointId: 'headNeck', length: bodyH, roll: 0},
            {id: 'head', name: '头部', headJointId: 'headNeck', tailJointId: 'headTop', length: headH, roll: 0},
            {id: 'rightUpperArm', name: '右上臂', headJointId: 'rightArmShoulder', tailJointId: 'rightArmElbow', length: upperArmH, roll: 0},
            {id: 'rightForearm', name: '右前臂', headJointId: 'rightArmElbow', tailJointId: 'rightHandPivot', length: forearmH, roll: 0},
            {id: 'rightHand', name: '右手', headJointId: 'rightHandPivot', tailJointId: 'rightWristPivot', length: 0, roll: 0},
            {id: 'leftUpperArm', name: '左上臂', headJointId: 'leftArmShoulder', tailJointId: 'leftArmElbow', length: upperArmH, roll: 0},
            {id: 'leftForearm', name: '左前臂', headJointId: 'leftArmElbow', tailJointId: 'leftHandPivot', length: forearmH, roll: 0},
            {id: 'leftHand', name: '左手', headJointId: 'leftHandPivot', tailJointId: 'leftWristPivot', length: 0, roll: 0},
            {id: 'rightThigh', name: '右大腿', headJointId: 'rightLegHip', tailJointId: 'rightLegKnee', length: hipH, roll: 0},
            {id: 'rightShin', name: '右小腿', headJointId: 'rightLegKnee', tailJointId: 'rightFoot', length: shinH, roll: 0},
            {id: 'leftThigh', name: '左大腿', headJointId: 'leftLegHip', tailJointId: 'leftLegKnee', length: hipH, roll: 0},
            {id: 'leftShin', name: '左小腿', headJointId: 'leftLegKnee', tailJointId: 'leftFoot', length: shinH, roll: 0},
        ],
    }
}

/** 人形预设关节 id → 本地化名称键（自定义关节回退原始名） */
export const HUMANOID_JOINT_NAME_KEYS: Record<string, StringLocaleKey> = {
    root: 'skeleton.joint.root',
    spine: 'skeleton.joint.spine',
    headNeck: 'skeleton.joint.headNeck',
    headTop: 'skeleton.joint.headTop',
    rightArmShoulder: 'skeleton.joint.rightArmShoulder',
    rightArmElbow: 'skeleton.joint.rightArmElbow',
    rightHandPivot: 'skeleton.joint.rightHandPivot',
    rightWristPivot: 'skeleton.joint.rightWristPivot',
    rightWeaponMount: 'skeleton.joint.rightWeaponMount',
    leftArmShoulder: 'skeleton.joint.leftArmShoulder',
    leftArmElbow: 'skeleton.joint.leftArmElbow',
    leftHandPivot: 'skeleton.joint.leftHandPivot',
    leftWristPivot: 'skeleton.joint.leftWristPivot',
    leftWeaponMount: 'skeleton.joint.leftWeaponMount',
    backWeaponMount: 'skeleton.joint.backWeaponMount',
    rightLegHip: 'skeleton.joint.rightLegHip',
    rightLegKnee: 'skeleton.joint.rightLegKnee',
    rightFoot: 'skeleton.joint.rightFoot',
    leftLegHip: 'skeleton.joint.leftLegHip',
    leftLegKnee: 'skeleton.joint.leftLegKnee',
    leftFoot: 'skeleton.joint.leftFoot',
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

/** 预设部件尺寸（与骨架定义同构，供外观装配使用） */
export const PRESET_PART_SIZES = {
    bodyW: MODEL_BASE_WIDTH,
    bodyH: MODEL_BASE_HEIGHT * BODY_RATIO,
    bodyD: MODEL_BASE_WIDTH * BODY_DEPTH_RATIO,
    headW: MODEL_BASE_WIDTH * HEAD_WIDTH_RATIO,
    headH: MODEL_BASE_HEIGHT * HEAD_RATIO,
    armW: MODEL_BASE_WIDTH * ARM_WIDTH_RATIO,
    armD: MODEL_BASE_WIDTH * ARM_WIDTH_RATIO,
    upperArmH: MODEL_BASE_HEIGHT * BODY_RATIO / 2,
    forearmH: MODEL_BASE_HEIGHT * BODY_RATIO / 2,
    legW: MODEL_BASE_WIDTH * LEG_WIDTH_RATIO,
    legD: MODEL_BASE_WIDTH * LEG_WIDTH_RATIO,
    thighH: HIP_Y / 2,
    shinH: HIP_Y / 2,
} as const
