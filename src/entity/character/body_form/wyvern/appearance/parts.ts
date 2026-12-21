import {alignYTo, type CreaturePartSpec} from '../../common/creature_runtime/model.ts'

/**
 * wyvern 配色（半写实，固定）：暗苔绿鳞、浅腹、近黑角爪、暗红翅膜。
 * 造型按飞龙解剖：宽矮胸躯 + 收腹、S 形颈、宽矮长颅 + 双角 + 利齿、四节尾 + 尾鳍、
 * 反曲后足、巨翼（三节臂 + 翼指 + 腕端三爪）。
 */
const SCALE = 0x3f5a34
const SCALE_DARK = 0x2e4227
const BELLY = 0x6d8452
const HORN = 0x241f19
const MEMBRANE = 0x4a3540

/** 由关节局部「起 → 止」向量生成锥管部件（起点在关节原点） */
const seg = (
    jointId: string,
    to: readonly [number, number, number],
    rTop: number,
    rBottom: number,
    material: CreaturePartSpec['material'],
    color?: number,
): CreaturePartSpec => ({
    jointId,
    shape: {kind: 'tube', rTop, rBottom, h: Math.hypot(to[0], to[1], to[2]), sides: 10},
    material,
    ...(color !== undefined ? {color} : {}),
    offset: [to[0] / 2, to[1] / 2, to[2] / 2],
    rot: alignYTo(to[0], to[1], to[2]),
})

/** 单侧巨翼：上臂 / 前臂 / 腕爪 + 四指 + 翅膜 */
const wing = (sign: number): CreaturePartSpec[] => {
    const S = sign < 0 ? 'L' : 'R'
    const base = `wing${S}Base`
    const elbow = `wing${S}Elbow`
    const wrist = `wing${S}Wrist`
    const claw = `wing${S}Claw`
    const toElbow: readonly [number, number, number] = [sign * 0.34, 0.55, -0.28]
    const toWrist: readonly [number, number, number] = [sign * -0.16, -1.45, 0.42]
    const fingers: readonly {joint: string; to: readonly [number, number, number]}[] = [
        {joint: `wing${S}FingerA`, to: [sign * 0.1, 1.7, -1.05]},
        {joint: `wing${S}FingerB`, to: [sign * 0.32, 1.6, -0.85]},
        {joint: `wing${S}FingerC`, to: [sign * 0.52, 1.42, -0.62]},
        {joint: `wing${S}FingerD`, to: [sign * 0.68, 1.2, -0.4]},
    ]
    return [
        // 肩胛连到胸廓，翼根关节的肌束随抬翼旋转。
        {jointId: 'withers', shape: {kind: 'sweep', paths: [[
            [sign * 0.065, -0.09, -0.05, 0.17, 0.15], [sign * 0.225, 0, -0.08, 0.18, 0.17],
            [sign * 0.34, 0.05, -0.1, 0.13, 0.12],
        ]]}, material: 'scale', color: SCALE},
        {jointId: base, shape: {kind: 'ellipsoid', rx: 0.157, ry: 0.17, rz: 0.156}, material: 'scale', color: SCALE_DARK},
        seg(base, toElbow, 0.1, 0.14, 'scale', SCALE),
        seg(elbow, toWrist, 0.065, 0.095, 'scale', SCALE),
        /* 腕端勾爪（常态撑地） */
        seg(wrist, [0, -0.18, 0.1], 0.07, 0.08, 'scale', SCALE_DARK),
        {jointId: wrist, shape: {kind: 'ellipsoid', rx: 0.093, ry: 0.092, rz: 0.094}, material: 'scale', color: SCALE},
        {jointId: claw, shape: {kind: 'ellipsoid', rx: 0.108, ry: 0.071, rz: 0.105}, material: 'scale', color: SCALE_DARK, offset: [0, 0.025, 0.028]},
        {jointId: claw, shape: {kind: 'sweep', paths: [-1, 0, 1].map(i => [
            [i * 0.049, 0.032, 0.054, 0.036, 0.037], [i * 0.069, 0.027, 0.114, 0.031, 0.033],
            [i * 0.086, 0.006, 0.17, 0.02, 0.022], [i * 0.094, -0.039, i === 0 ? 0.225 : 0.198, 0.004, 0.004],
        ])}, material: 'claw', color: HORN},
        ...fingers.map(finger => seg(finger.joint, finger.to, 0.028, 0.058, 'scale', SCALE_DARK)),
        /* 翅膜（骨骼驱动）：翼根→翼肘→翼腕→四指末端，随翼指张合实时拉伸 */
        {
            jointId: wrist,
            shape: {
                kind: 'wing_membrane',
                shoulderJointId: base,
                elbowJointId: elbow,
                wristJointId: wrist,
                fingers: fingers.map(finger => ({jointId: finger.joint, tip: finger.to})),
            },
            material: 'membrane',
            color: MEMBRANE,
        },
    ]
}

/** 反曲后足：大腿 → 小腿 → 跗 + 趾爪 */
const leg = (hip: string, knee: string, hock: string): CreaturePartSpec[] => [
    seg(hip, [0, -0.5, 0.26], 0.11, 0.17, 'scale', SCALE),
    {jointId: hip, shape: {kind: 'ellipsoid', rx: 0.21, ry: 0.25, rz: 0.27, widthSegments: 12, heightSegments: 10}, material: 'scale', color: SCALE, offset: [0, -0.18, 0.1]},
    {jointId: knee, shape: {kind: 'ellipsoid', rx: 0.145, ry: 0.14, rz: 0.143}, material: 'scale', color: SCALE},
    {jointId: hock, shape: {kind: 'ellipsoid', rx: 0.097, ry: 0.087, rz: 0.094}, material: 'scale', color: SCALE_DARK},
    seg(knee, [0, -0.5, -0.36], 0.08, 0.12, 'scale', SCALE_DARK),
    {jointId: hock, shape: {kind: 'ellipsoid', rx: 0.115, ry: 0.065, rz: 0.132, widthSegments: 10, heightSegments: 6}, material: 'scale', color: SCALE_DARK, offset: [0, 0.025, 0.088]},
    {jointId: hock, shape: {kind: 'cone', r: 0.038, h: 0.186, segments: 6}, material: 'claw', color: HORN, offset: [-0.064, 0.016, 0.235], rot: [1.75, 0, 0]},
    {jointId: hock, shape: {kind: 'cone', r: 0.038, h: 0.186, segments: 6}, material: 'claw', color: HORN, offset: [0.064, 0.016, 0.235], rot: [1.75, 0, 0]},
    {jointId: hock, shape: {kind: 'cone', r: 0.038, h: 0.186, segments: 6}, material: 'claw', color: HORN, offset: [0, 0.016, 0.268], rot: [1.75, 0, 0]},
]

/** wyvern 半写实部件 */
export const WYVERN_PARTS: readonly CreaturePartSpec[] = [
    /* 胸躯 + 后胯 + 腹鳞 */
    {jointId: 'body', shape: {kind: 'ellipsoid', rx: 0.43, ry: 0.29, rz: 0.43, widthSegments: 14, heightSegments: 12}, material: 'scale', color: SCALE, offset: [0, 0.0, 0.15]},
    {jointId: 'body', shape: {kind: 'ellipsoid', rx: 0.38, ry: 0.24, rz: 0.38, widthSegments: 14, heightSegments: 12}, material: 'scale', color: SCALE, offset: [0, -0.03, -0.45]},
    {jointId: 'body', shape: {kind: 'ellipsoid', rx: 0.3, ry: 0.14, rz: 0.6, widthSegments: 12, heightSegments: 8}, material: 'belly', color: BELLY, offset: [0, -0.18, -0.12]},
    /* 背脊棘 */
    {jointId: 'body', shape: {kind: 'cone', r: 0.055, h: 0.18, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.27, 0.0], rot: [-0.2, 0, 0]},
    {jointId: 'body', shape: {kind: 'cone', r: 0.05, h: 0.16, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.25, -0.3], rot: [-0.15, 0, 0]},
    /* S 形长颈 */
    {jointId: 'withers', shape: {kind: 'tube', rTop: 0.17, rBottom: 0.25, h: 0.26, sides: 12}, material: 'scale', color: SCALE, offset: [0, 0.1, 0.075], rot: alignYTo(0, 0.2, 0.15)},
    // 颈背棘与颌侧短角延续头冠的后掠轮廓。
    {jointId: 'neck', shape: {kind: 'cone', r: 0.08, h: 0.26, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.24, -0.07], rot: alignYTo(0, 1, -1.2)},
    {jointId: 'neck', shape: {kind: 'cone', r: 0.065, h: 0.21, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.34, 0.07], rot: alignYTo(0, 1, -1.3)},
    {jointId: 'head', shape: {kind: 'cone', r: 0.07, h: 0.29, segments: 5}, material: 'scale', color: SCALE_DARK, offset: [-0.21, 0.06, 0.02], rot: alignYTo(-0.6, 0.2, -1)},
    {jointId: 'head', shape: {kind: 'cone', r: 0.07, h: 0.29, segments: 5}, material: 'scale', color: SCALE_DARK, offset: [0.21, 0.06, 0.02], rot: alignYTo(0.6, 0.2, -1)},
    {jointId: 'neck', shape: {kind: 'tube', rTop: 0.14, rBottom: 0.17, h: 0.43, sides: 12}, material: 'scale', color: SCALE, offset: [0, 0.15, 0.15], rot: alignYTo(0, 0.3, 0.3)},
    /* 长颅 + 吻部 + 双角 + 眉脊 + 牙 + 眼 */
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.25, ry: 0.14, rz: 0.23, widthSegments: 14, heightSegments: 10}, material: 'scale', color: SCALE, offset: [0, 0.07, 0.16]},
    {jointId: 'head', shape: {kind: 'tube', rTop: 0.1, rBottom: 0.18, h: 0.4, sides: 10, depthRatio: 0.6}, material: 'scale', color: SCALE, offset: [0, -0.02, 0.44], rot: alignYTo(0, 0, 1)},
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => [
        {jointId: 'head', shape: {kind: 'sweep', paths: [[
            [side * 0.11, 0.125, 0.16, 0.085, 0.09], [side * 0.155, 0.17, 0.05, 0.079, 0.073],
            [side * 0.21, 0.21, -0.09, 0.058, 0.052], [side * 0.24, 0.265, -0.21, 0.035, 0.032],
            [side * 0.23, 0.35, -0.34, 0.005, 0.005],
        ]]}, material: 'horn', color: HORN},
        {jointId: 'head', shape: {kind: 'sweep', paths: [[
            [side * 0.09, 0.134, 0.31, 0.032, 0.038], [side * 0.185, 0.151, 0.293, 0.047, 0.038],
            [side * 0.2, 0.134, 0.115, 0.043, 0.048], [side * 0.166, 0.16, 0.052, 0.068, 0.065],
        ]]}, material: 'scale', color: SCALE_DARK},
    ]),
    {jointId: 'head', shape: {kind: 'box', w: 0.31, h: 0.055, d: 0.18}, material: 'scale', color: SCALE_DARK, offset: [0, 0.17, 0.26]},
    {jointId: 'head', shape: {kind: 'cone', r: 0.026, h: 0.11, segments: 6}, material: 'tooth', offset: [-0.1, -0.04, 0.46], rot: [Math.PI, 0, 0]},
    {jointId: 'head', shape: {kind: 'cone', r: 0.026, h: 0.11, segments: 6}, material: 'tooth', offset: [0.1, -0.04, 0.46], rot: [Math.PI, 0, 0]},
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => [
        {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.029, ry: 0.016, rz: 0.010}, material: 'eye', color: 0xe5a53b, offset: [side * 0.104, 0.103, 0.372], rot: [0, side * 0.15, side * 0.18]},
        {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.009, ry: 0.012, rz: 0.004}, material: 'eye', color: 0x120e0c, offset: [side * 0.106, 0.103, 0.381], rot: [0, side * 0.12, 0]},
    ]),
    /* 下颚 + 下齿列 */
    {jointId: 'jaw', shape: {kind: 'tube', rTop: 0.12, rBottom: 0.14, h: 0.4, sides: 10, depthRatio: 0.55}, material: 'belly', color: BELLY, offset: [0, -0.03, 0.19], rot: alignYTo(0, 0, 1)},
    {jointId: 'jaw', shape: {kind: 'cone', r: 0.02, h: 0.08, segments: 6}, material: 'tooth', offset: [-0.08, 0.05, 0.27]},
    {jointId: 'jaw', shape: {kind: 'cone', r: 0.02, h: 0.08, segments: 6}, material: 'tooth', offset: [0.08, 0.05, 0.27]},
    /* 四节尾 + 尾鳍 */
    {jointId: 'tailA', shape: {kind: 'sweep', paths: [[
        [0, 0, 0.1, 0.2, 0.19], [0, -0.04, -0.22, 0.19, 0.18],
        [0, 0, 0, 0.154, 0.15, 'tailB'], [0, -0.024, -0.22, 0.128, 0.12, 'tailB'],
        [0, 0, 0, 0.106, 0.098, 'tailC'], [0, 0, -0.2, 0.087, 0.08, 'tailC'],
        [0, 0, 0, 0.068, 0.064, 'tailD'], [0, 0, -0.32, 0.012, 0.014, 'tailD'],
    ]]}, material: 'scale', color: SCALE_DARK},
    // 双侧尾鳍从尾轴内部连续长出，根部与末节重叠。
    {jointId: 'tailD', shape: {kind: 'sweep', paths: [[
        [0, 0, 0, 0.043, 0.029], [0, 0, -0.112, 0.124, 0.023],
        [0, 0, -0.24, 0.205, 0.018], [0, 0, -0.314, 0.107, 0.012], [0, 0, -0.39, 0.012, 0.005],
    ]]}, material: 'membrane', color: MEMBRANE},
    /* 反曲后足 */
    ...leg('lHip', 'lKnee', 'lHock'),
    ...leg('rHip', 'rKnee', 'rHock'),
    /* 双翼 */
    ...wing(-1),
    ...wing(1),
]

/** 逐槽位肢体：龙的鳞片 / 腹鳞 / 角爪按该槽位肢体颜色替换材质；翅膜保持原色 */
export const WYVERN_LIMB_TINT = {
    materials: ['scale', 'belly', 'claw', 'horn'],
} as const
