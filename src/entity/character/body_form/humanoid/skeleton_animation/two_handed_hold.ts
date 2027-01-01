import type {CharacterJointId} from './clips/rest_pose.ts'

/** 双手共持默认持握覆盖层控制的 10 个双臂关节（随 chest 整体运动，不因基础状态拉散） */
export const TWO_HANDED_HOLD_JOINTS = [
    'rightArmShoulder',
    'rightArmElbow',
    'rightWristPivot',
    'rightHandPivot',
    'rightWeaponMount',
    'leftArmShoulder',
    'leftArmElbow',
    'leftWristPivot',
    'leftHandPivot',
    'leftWeaponMount',
] as const satisfies readonly CharacterJointId[]

export type TwoHandedHoldJointId = typeof TWO_HANDED_HOLD_JOINTS[number]

/** 武器默认双手共持姿态（canonical 右撇子，关节局部 XYZ 欧拉角，弧度） */
export type TwoHandedHoldPose = Readonly<Record<TwoHandedHoldJointId, readonly [number, number, number]>>

const ZERO: readonly [number, number, number] = [0, 0, 0]

const makePose = (
    rSh: readonly [number, number, number],
    rEl: readonly [number, number, number],
    rWm: readonly [number, number, number],
    lSh: readonly [number, number, number],
    lEl: readonly [number, number, number],
): TwoHandedHoldPose => ({
    rightArmShoulder: rSh,
    rightArmElbow: rEl,
    rightWristPivot: ZERO,
    rightHandPivot: ZERO,
    rightWeaponMount: rWm,
    leftArmShoulder: lSh,
    leftArmElbow: lEl,
    leftWristPivot: ZERO,
    leftHandPivot: ZERO,
    leftWeaponMount: ZERO,
})

const HAFT_RIGHT_SH: readonly [number, number, number] = [0.17, 0.54, 0.1]
const HAFT_RIGHT_EL: readonly [number, number, number] = [-2.04, 0, 0]
const HAFT_RIGHT_WM: readonly [number, number, number] = [2.41, 0, 0.2]

const GUN_RIGHT_SH: readonly [number, number, number] = [-0.45, 0.35, 0.08]
const GUN_RIGHT_EL: readonly [number, number, number] = [-1.25, 0, 0]
const GUN_RIGHT_WM: readonly [number, number, number] = [1.75, 0, 0.22]

/**
 * 各武器类默认双手共持姿态表（左臂经正式 34 节点骨架解析二骨 IK 求解至副握点，误差 <= 0.0001m）。
 * 左撇子由 `mirrorClip` 运行时派生，禁止在此写入左撇子专有数据。
 */
export const TWO_HANDED_HOLD_POSES: Readonly<Record<string, TwoHandedHoldPose>> = {
    short_sword: makePose(HAFT_RIGHT_SH, HAFT_RIGHT_EL, HAFT_RIGHT_WM, [-0.046, -0.7941, -0.4705], [-1.3603, 0, 0]),
    long_sword:  makePose(HAFT_RIGHT_SH, HAFT_RIGHT_EL, HAFT_RIGHT_WM, [-0.046, -0.7941, -0.4705], [-1.3603, 0, 0]),
    heavy_sword: makePose(HAFT_RIGHT_SH, HAFT_RIGHT_EL, HAFT_RIGHT_WM, [-0.0366, -0.7941, -0.4562], [-1.3467, 0, 0]),
    spear:       makePose([0.17, 0.05, -0.08], [-2.04, 0, 0], [2.95, 0, -0.61], [-0.9161, -0.3502, -0.6061], [-0.9592, 0, 0]),
    dual_axe:    makePose(HAFT_RIGHT_SH, HAFT_RIGHT_EL, HAFT_RIGHT_WM, [-0.7188, -0.3038, -0.8944], [-1.3331, 0, 0]),
    war_hammer:  makePose(HAFT_RIGHT_SH, HAFT_RIGHT_EL, HAFT_RIGHT_WM, [-0.9382, -0.0033, -0.9424], [-1.0168, 0, 0]),
    longbow:     makePose([0.15, 0.45, 0], [-2.1, 0, 0], [-2.747647, -0.065046, 0.445593], [-0.7941, -0.3395, -0.7324], [-0.9404, 0, 0]),
    crossbow:    makePose(GUN_RIGHT_SH, GUN_RIGHT_EL, GUN_RIGHT_WM, [-0.5844, -0.2626, -1.2056], [-1.1132, 0, 0]),
    shotgun:     makePose(GUN_RIGHT_SH, GUN_RIGHT_EL, GUN_RIGHT_WM, [-0.5847, -0.2786, -1.1886], [-1.1174, 0, 0]),
    staff:       makePose([0.17, 0.25, -0.05], [-2.04, 0, 0], [2.65, 0, -0.35], [-1.503, -0.5754, -0.3245], [-0.8032, 0, 0]),
}

export const DEFAULT_TWO_HANDED_HOLD_POSE: TwoHandedHoldPose = TWO_HANDED_HOLD_POSES.heavy_sword!

/** 取武器类对应的默认双手共持姿态（未单独声明者回退巨剑胸前持握） */
export const getTwoHandedHoldPose = (weaponClassId?: string): TwoHandedHoldPose =>
    (weaponClassId !== undefined ? TWO_HANDED_HOLD_POSES[weaponClassId] : undefined) ?? DEFAULT_TWO_HANDED_HOLD_POSE
