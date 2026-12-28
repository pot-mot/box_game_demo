import {alignYTo, type CreaturePartSpec} from '../../common/creature_runtime/model.ts'

/**
 * wyvern 配色（半写实，固定）：暗苔绿鳞、浅腹、近黑角爪、暗红翅膜。
 * 造型按飞龙解剖：宽矮胸躯 + 收腹、S 形颈、宽矮长颅 + 双角 + 利齿、四节尾 + 尾鳍、
 * 反曲后足、巨翼（三节臂 + 翼指 + 腕端三爪）。
 */
const SCALE = 0x30838a
const SCALE_DARK = 0x163747
const BELLY = 0xc6a564
const HORN = 0xd6ae70
const MEMBRANE = 0xa34441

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

    const fingers: readonly {joint: string; to: readonly [number, number, number]}[] = [
        {joint: `wing${S}FingerA`, to: [sign * 0.1, 1.65, -1.48]},
        {joint: `wing${S}FingerB`, to: [sign * 0.26, 1.49, -1.74]},
        {joint: `wing${S}FingerC`, to: [sign * 0.405, 1.16, -1.82]},
        {joint: `wing${S}FingerD`, to: [sign * 0.485, 0.68, -1.97]},
    ]
    return [
        // 肩胛连到胸廓，翼根关节的肌束随抬翼旋转。
        {jointId: 'withers', shape: {kind: 'sweep', paths: [[
            [sign * 0.065, -0.09, -0.05, 0.17, 0.15], [sign * 0.225, 0, -0.08, 0.18, 0.17],
            [sign * 0.34, 0.05, -0.1, 0.13, 0.12],
        ]]}, material: 'scale', color: SCALE},
        // 肩峰到翼肘渐细，前臂骨嵴向腕部收束。
        {jointId: base, material: 'scale', color: SCALE, shape: {kind: 'sweep', paths: [[
            [-sign * 0.095, -0.094, 0.032, 0.116, 0.144], [0, 0, 0, 0.177, 0.183],
            [sign * 0.112, 0.184, -0.082, 0.136, 0.149], [sign * 0.246, 0.394, -0.204, 0.082, 0.093],
            [0, 0, 0, 0.091, 0.102, elbow],
        ]]}},
        {jointId: elbow, material: 'scale', color: SCALE_DARK, shape: {kind: 'sweep', openEnd: true, paths: [[
            [0, 0.075, -0.036, 0.043, 0.044], [0, -0.027, 0.025, 0.101, 0.112],
            [-sign * 0.049, -0.34, 0.128, 0.084, 0.109], [-sign * 0.13, -1.07, 0.349, 0.051, 0.071],
            [0, 0, 0, 0.079, 0.085, wrist],
        ]]}},
        /* 腕端勾爪（常态撑地） */
        seg(wrist, [0, -0.18, 0.1], 0.07, 0.08, 'scale', SCALE_DARK),
        {jointId: wrist, shape: {kind: 'ellipsoid', rx: 0.093, ry: 0.092, rz: 0.094}, material: 'scale', color: SCALE},
        {jointId: claw, shape: {kind: 'ellipsoid', rx: 0.108, ry: 0.071, rz: 0.105}, material: 'scale', color: SCALE_DARK, offset: [0, 0.025, 0.028]},
        {jointId: claw, shape: {kind: 'sweep', paths: [-1, 0, 1].map(i => [
            [i * 0.049, 0.032, 0.054, 0.036, 0.037], [i * 0.069, 0.027, 0.114, 0.031, 0.033],
            [i * 0.086, 0.006, 0.17, 0.02, 0.022], [i * 0.094, -0.039, i === 0 ? 0.225 : 0.198, 0.004, 0.004],
        ])}, material: 'claw', color: HORN},
        ...fingers.map(finger => seg(finger.joint, finger.to, 0.009, 0.048, 'scale', SCALE_DARK)),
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
    {jointId: hip, material: 'scale', color: SCALE, shape: {kind: 'sweep', paths: [[
        [0, 0.1, -0.052, 0.118, 0.14], [0, -0.045, 0.01, 0.187, 0.205],
        [0, -0.19, 0.085, 0.211, 0.24], [0, -0.35, 0.178, 0.151, 0.166],
        [0, 0, 0, 0.135, 0.14, knee], [0, -0.144, -0.082, 0.12, 0.133, knee],
        [0, -0.298, -0.281, 0.087, 0.095, knee],
        [0, -0.362, -0.445, 0.084, 0.072, knee], [0, -0.461, -0.417, 0.064, 0.065, knee], [0, 0, 0, 0.092, 0.084, hock],
    ]]}},
    {jointId: hock, material: 'scale', color: SCALE_DARK, shape: {kind: 'sweep', paths: [-1, 0, 1].map(i => [
        [i * 0.038, 0.043, -0.064, 0.042, 0.043], [i * 0.053, 0.009, 0.012, 0.061, 0.077],
        [i * 0.083, 0.008, 0.109, 0.049, 0.059], [i * 0.102, -0.006, i === 0 ? 0.219 : 0.17, 0.038, 0.044],
    ])}},
    {jointId: hock, material: 'claw', color: HORN, shape: {kind: 'sweep', paths: [-1, 0, 1].map(i => [
        [i * 0.102, -0.009, i === 0 ? 0.206 : 0.158, 0.032, 0.036],
        [i * 0.119, -0.012, i === 0 ? 0.281 : 0.226, 0.023, 0.024],
        [i * 0.129, -0.045, i === 0 ? 0.345 : 0.285, 0.003, 0.003],
    ])}},
]

/** wyvern 半写实部件 */
export const WYVERN_PARTS: readonly CreaturePartSpec[] = [
    /* 长胸骨、腰窝与骨盆，腹鳞沿龙骨向尾根收束。 */
    {jointId: 'body', material: 'scale', color: SCALE, shape: {kind: 'sweep', paths: [[
        [0, -0.04, -0.801, 0.167, 0.148], [0, 0.003, -0.61, 0.308, 0.231],
        [0, 0.021, -0.436, 0.361, 0.251], [0, 0.041, -0.217, 0.279, 0.208],
        [0, 0.003, 0.015, 0.359, 0.272], [0, 0.018, 0.184, 0.403, 0.322],
        [0, 0.062, 0.369, 0.338, 0.291], [0, 0.13, 0.516, 0.204, 0.177],
    ]]}},
    {jointId: 'body', material: 'belly', color: BELLY, shape: {kind: 'sweep', paths: [[
        [0, -0.158, -0.423, 0.115, 0.044], [0, -0.121, -0.214, 0.151, 0.071],
        [0, -0.184, 0.019, 0.21, 0.112], [0, -0.212, 0.211, 0.236, 0.119],
        [0, -0.139, 0.382, 0.191, 0.106], [0, 0.074, 0.502, 0.132, 0.053],
    ]]}},
    /* 背脊棘 */
    {jointId: 'body', shape: {kind: 'cone', r: 0.055, h: 0.18, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.27, 0.0], rot: [-0.2, 0, 0]},
    {jointId: 'body', shape: {kind: 'cone', r: 0.05, h: 0.16, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.25, -0.3], rot: [-0.15, 0, 0]},
    /* S 形长颈 */
    {jointId: 'withers', material: 'scale', color: SCALE, shape: {kind: 'sweep', paths: [[
        [0, -0.105, -0.09, 0.253, 0.242], [0, 0.06, 0.035, 0.226, 0.204],
        [0, 0, 0, 0.182, 0.172, 'neck'], [0, 0.16, 0.124, 0.159, 0.167, 'neck'],
        [0, 0, 0.056, 0.143, 0.138, 'head'],
    ]]}},
    // 颈背棘与颌侧短角延续头冠的后掠轮廓。
    {jointId: 'neck', shape: {kind: 'cone', r: 0.08, h: 0.26, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.24, -0.07], rot: alignYTo(0, 1, -1.2)},
    {jointId: 'neck', shape: {kind: 'cone', r: 0.065, h: 0.21, segments: 5}, material: 'horn', color: HORN, offset: [0, 0.34, 0.07], rot: alignYTo(0, 1, -1.3)},
    {jointId: 'head', shape: {kind: 'cone', r: 0.07, h: 0.29, segments: 5}, material: 'scale', color: SCALE_DARK, offset: [-0.21, 0.06, 0.02], rot: alignYTo(-0.6, 0.2, -1)},
    {jointId: 'head', shape: {kind: 'cone', r: 0.07, h: 0.29, segments: 5}, material: 'scale', color: SCALE_DARK, offset: [0.21, 0.06, 0.02], rot: alignYTo(0.6, 0.2, -1)},
    /* 长颅 + 吻部 + 双角 + 眉脊 + 牙 + 眼 */
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.25, ry: 0.14, rz: 0.23, widthSegments: 14, heightSegments: 10}, material: 'scale', color: SCALE, offset: [0, 0.07, 0.16]},
    {jointId: 'head', shape: {kind: 'sweep', paths: [[
        [0, 0.026, -0.065, 0.127, 0.111], [0, 0.005, 0.147, 0.194, 0.118],
        [0, -0.01, 0.323, 0.166, 0.094], [0, -0.018, 0.485, 0.125, 0.069],
        [0, -0.015, 0.598, 0.107, 0.06], [0, -0.024, 0.641, 0.084, 0.041],
    ]]}, material: 'scale', color: SCALE},
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => [
        {jointId: 'head', shape: {kind: 'sweep', paths: [[
            [side * 0.11, 0.125, 0.16, 0.085, 0.09], [side * 0.155, 0.17, 0.05, 0.079, 0.073],
            [side * 0.21, 0.21, -0.09, 0.058, 0.052], [side * 0.24, 0.265, -0.21, 0.035, 0.032],
            [side * 0.285, 0.368, -0.449, 0.005, 0.005],
        ]]}, material: 'horn', color: HORN},
        {jointId: 'head', shape: {kind: 'sweep', paths: [[
            [side * 0.09, 0.134, 0.31, 0.032, 0.038], [side * 0.185, 0.151, 0.293, 0.047, 0.038],
            [side * 0.2, 0.134, 0.115, 0.043, 0.048], [side * 0.166, 0.16, 0.052, 0.068, 0.065],
        ]]}, material: 'scale', color: SCALE_DARK},
    ]),
    {jointId: 'head', material: 'scale', color: SCALE_DARK, shape: {kind: 'sweep', paths: [[
        [0, 0.192, -0.123, 0.009, 0.012], [0, 0.18, 0.116, 0.095, 0.065],
        [0, 0.164, 0.261, 0.107, 0.061], [0, 0.071, 0.453, 0.063, 0.047],
        [0, 0.042, 0.602, 0.049, 0.01],
    ]]}},
    {jointId: 'head', shape: {kind: 'cone', r: 0.026, h: 0.11, segments: 6}, material: 'tooth', offset: [-0.11, -0.078, 0.439], rot: [Math.PI, 0, 0]},
    {jointId: 'head', shape: {kind: 'cone', r: 0.026, h: 0.11, segments: 6}, material: 'tooth', offset: [0.11, -0.078, 0.439], rot: [Math.PI, 0, 0]},
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => [
        {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.029, ry: 0.016, rz: 0.010}, material: 'eye', color: 0xe5a53b, offset: [side * 0.104, 0.103, 0.372], rot: [0, side * 0.15, side * 0.18]},
        {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.009, ry: 0.012, rz: 0.004}, material: 'eye', color: 0x120e0c, offset: [side * 0.106, 0.103, 0.381], rot: [0, side * 0.12, 0]},
    ]),
    /* 下颚 + 下齿列 */
    {jointId: 'jaw', shape: {kind: 'sweep', paths: [[
        [0, 0.03, -0.109, 0.127, 0.041], [0, -0.001, 0.027, 0.14, 0.057],
        [0, -0.021, 0.133, 0.113, 0.051], [0, -0.019, 0.26, 0.091, 0.034],
        [0, -0.009, 0.338, 0.076, 0.022], [0, -0.002, 0.358, 0.052, 0.011],
    ]]}, material: 'scale', color: SCALE_DARK},
    {jointId: 'jaw', shape: {kind: 'cone', r: 0.014, h: 0.045, segments: 6}, material: 'tooth', offset: [-0.048, 0.011, 0.259]},
    {jointId: 'jaw', shape: {kind: 'cone', r: 0.014, h: 0.045, segments: 6}, material: 'tooth', offset: [0.048, 0.011, 0.259]},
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
