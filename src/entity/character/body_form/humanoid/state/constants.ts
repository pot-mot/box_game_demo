import type {CharacterMaterialId} from '../../../../../render/character_materials.ts'

/** 骷髅胸廓从上至下的肋弓中心高度、左右半径和前后半径，分别相对躯干高、宽、深。 */
export const SKELETON_RIB_SECTIONS = [
    [.81, .34, .32],
    [.70, .37, .34],
    [.59, .36, .33],
    [.48, .33, .31],
    [.37, .29, .29],
] as const

/** 手部模型高度（相对前臂）：前臂的 0.7 倍再缩短为 1/4，避免手部过长 */
export const HAND_HEIGHT_RATIO = 0.7 / 4

/** 持械戒备位：肩前举角（rad，负值 = 前摆，刃尖朝上收至体侧前方） */
export const WEAPON_READY_SHOULDER = -0.45

/** 持械戒备位：肘弯曲（rad，负值 = 前臂向前折、肘尖朝后，符合人体） */
export const WEAPON_READY_ELBOW = -0.85

/** 持械戒备位：持械臂微摆幅度（rad，武器竖持微摆） */
export const WEAPON_READY_SWAY = 0.03

/** 持械行走：持械臂摆动幅度（rad，远小于空手摆臂） */
export const WEAPON_WALK_ARM_SWING = 0.12

/** 基础状态 clip 关键帧烘焙采样率（fps） */
export const CLIP_SAMPLE_FPS = 60

/** 行走步态周期频率（用于步行 clip 时长与相位） */
export const WALK_CYCLE_FREQ = 6

/** 游泳划水周期频率（rad/s）：clip 时长与姿态采样共用，保证一个 clip 正好一个完整划水周期 */
export const SWIM_CYCLE_FREQ = 2 * Math.PI / 1.12

/** 跳跃伸展动作结束时长（秒） */
export const JUMP_EXTEND_END = 0.3

/** 死亡倒下动作结束时长（秒） */
export const FALL_END = 0.3

/** 格挡 / 蓄力期间叠加下半身行走动画的最低水平速度（m/s） */
export const ENGAGED_WALK_MIN_SPEED = 0.3

/** 护甲外扩边距（米）：包裹对应身体部件且不产生明显穿模 */
export const ARMOR_PAD = 0.03

/** 护甲材质厚度系数（宽 / 深 = 身体对应部件尺寸 × 该系数） */
export const ARMOR_MATERIAL_THICKNESS: Readonly<Partial<Record<CharacterMaterialId, number>>> = {
    cloth: 1.05,
    leather: 1.1,
    scale: 1.15,
    metal: 1.2,
    stone: 1.25,
}

/** 未知材质的护甲厚度回退值 */
export const ARMOR_DEFAULT_THICKNESS = 1.1

/** 取某材质对应的护甲厚度系数 */
export const armorThicknessOf = (material: CharacterMaterialId): number =>
    ARMOR_MATERIAL_THICKNESS[material] ?? ARMOR_DEFAULT_THICKNESS

/** 护甲顶缘相对身体部件顶面的额外上探量（米） */
export const ARMOR_TOP_OVERLAP = ARMOR_PAD

/** 受击后仰幅度（rad，spine.rotation.x 负值 = 向后仰） */
export const FLINCH_SPINE_BACK = 0.25

/** 受击双臂抬举护头（rad，肩 X 前抬） */
export const FLINCH_ARM_RAISE = 0.9

/** 受击双臂外张（rad，肩 Z） */
export const FLINCH_ARM_SPREAD = 0.5

/** 受击屈肘（rad，负值 = 前折） */
export const FLINCH_ELBOW = -1.2

/** 受击头部后仰（rad） */
export const FLINCH_HEAD_BACK = 0.15

/** 举盾臂前抬角（rad，负值 = 前举） */
export const BLOCK_SHOULDER = -0.35

/** 举盾屈肘（rad，负值 = 前臂前折收盾于身前） */
export const BLOCK_ELBOW = -1.35

/** 格挡躯干前倾（rad） */
export const BLOCK_LEAN = 0.08

/** 格挡姿态轻微起伏幅度（rad） */
export const BLOCK_SWAY = 0.02

/** 未持盾侧手臂自然下垂角（肩 / 肘，rad） */
export const BLOCK_IDLE_SHOULDER = -0.05
export const BLOCK_IDLE_ELBOW = -0.1

/** 盾面朝前时武器骨骼相对前臂链的净 X 转角（rad） */
export const SHIELD_FACE_NET_X = Math.PI / 2

/** 副手盾挂背时的额外倾角（rad，绕武器本地 X） */
export const SHIELD_STOW_TILT_X = -Math.PI / 2

/** 人形饮用时挂到副手腕的药瓶。 */
export const DRINK_FLASK = {glass: 0x438568, radius: 0.055, neckRadius: 0.022, neckHeight: 0.035, gripOffset: 0.035} as const
/** 交替屈膝、肩带反扭与手臂滞后，角度单位为弧度。 */
export const STRIDE = {
    walk: {
        swing: 0.49, knee: 0.67, foldLead: 0.32, load: 0.16, loadPhase: 0.16, hipFlex: 0.43,
        twist: 0.1, sway: 0.029, lean: 0.055, nod: 0.014, head: -0.035,
        arm: 0.3, armLag: 0.14, elbow: 0.25, flex: 0.12, spread: 0.067, carry: 1, haft: 0.045,
        lateral: 0.03, depth: 0.006, drop: 0.02, compression: 0.065, sinkPhase: Math.PI / 2,
    },
    run: {
        swing: 0.72, knee: 1.27, foldLead: 0.63, load: 0.44, loadPhase: 0.035, hipFlex: 0.36,
        twist: 0.155, sway: 0.043, lean: 0.227, nod: 0.035, head: -0.161,
        arm: 0.74, armLag: 0.19, elbow: 1.15, flex: 0.29, spread: 0.126, carry: 1.5, haft: 0.072,
        lateral: 0.015, depth: 0.008, drop: 0.018, compression: 0.063, sinkPhase: 0.09,
    },
    supportBend: 0.075, elbowLag: 0.26, shoulderLead: 0.12, headDamping: 0.8,
} as const

/** 固定步惯性响应与组合层姿态幅度。 */
export const BODY_MOTION = {
    driveDecay: 10, landingDecay: 13, landingSpeed: 8, driveSpeed: 5,
    lean: 0.17, compress: 0.23, counter: 0.64, force: 0.11, recoil: 0.055,
    breath: 0.022, stroke: 0.07, rise: 0.06, brace: 0.085, release: 0.04,
    footBlendSpeed: 1.6,
} as const

/** 浮水与悬空动作。接触前后窗口用段进度，旋转用弧度，位移用米。 */
export const SUSPENSION = {
    waterCycles: 4, flightCycles: 2, kneeLag: 0.95,
    preload: 0.6, followLead: 0.14, followSpan: 0.48,
    force: {aim: 0.18, heavy: 1.15, thrust: 1, swing: 0.74},
    windTwist: 0.09, followTwist: 0.12, spread: 0.085, windSpread: 0.07,
    water: {kick: 0.34, fold: 0.21, windSplit: 0.18, followSplit: 0.13,
        hip: -0.39, windHip: 0.14, followHip: 0.09, knee: 0.09, windKnee: 0.23, followKnee: 0.14, lift: 0.014},
    flight: {split: 0.13, sway: 0.04, hip: -0.09, windHip: 0.05, followHip: 0.09,
        knee: 0.26, windKnee: 0.08, fold: 0.55},
    spine: {windPitch: 0.04, roll: 0.026, lift: 0.035,
        thrust: {pitch: 0.008, counter: 0.12, reach: 0.055},
        swing: {pitch: 0.035, counter: 0.48, reach: 0.026}},
} as const

/** 预输入后的随挥保留与下一招起势进度。 */
export const COMBO_MOTION = {
    long_sword: {start: 0.68, lead: 0.15},
    dual_axe: {start: 0.72, lead: 0.13},
    war_hammer: {start: 0.74, lead: 0.105},
    hammerLight: {start: 0.68, lead: 0.14},
    suspendedSweep: {start: 0.63, lead: 0.155},
    suspendedThrust: {start: 0.69, lead: 0.115},
    seamless: 0.92, blendDuration: 0.065, catchUp: 0.35, decay: 1.25,
    queueWindow: 0.14, maxPreview: 1.15, maxCarry: 0.18,
} as const
