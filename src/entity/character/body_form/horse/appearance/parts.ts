import {alignYTo, type CreaturePartSpec} from '../../common/creature_runtime/model.ts'

/**
 * 马配色（半写实，固定）：深栗褐毛、浅腹、近黑鬃尾、铁灰蹄。
 * 造型按马解剖：深胸长桶、拱形长颈 + 颈脊鬃毛、长口鼻、立耳、飘尾、长腿 + 铁蹄。
 */
const COAT = 0x6b5340
const COAT_DARK = 0x4a382a
const MANE = 0x2a1f16
const BELLY = 0x8a7360
const IRON = 0x3b3f42
const IRON_DARK = 0x25282b

/** 铁蹄：蹄壳 + 蹄缘 + 钉头（蹄底落在地面 y=0） */
const ironHoof = (foot: string): CreaturePartSpec[] => [
    {jointId: foot, shape: {kind: 'frustum', wTop: 0.15, wBottom: 0.18, h: 0.13, depthRatio: 1.35}, material: 'dark_metal', color: IRON, offset: [0, 0.065, 0.025]},
    {jointId: foot, shape: {kind: 'frustum', wTop: 0.17, wBottom: 0.185, h: 0.035, depthRatio: 1.4}, material: 'metal', color: IRON_DARK, offset: [0, 0.018, 0.025]},
    {jointId: foot, shape: {kind: 'sphere', r: 0.014, widthSegments: 6, heightSegments: 4}, material: 'metal', color: IRON_DARK, offset: [-0.065, 0.045, 0.09]},
    {jointId: foot, shape: {kind: 'sphere', r: 0.014, widthSegments: 6, heightSegments: 4}, material: 'metal', color: IRON_DARK, offset: [0.065, 0.045, 0.09]},
    {jointId: foot, shape: {kind: 'sphere', r: 0.014, widthSegments: 6, heightSegments: 4}, material: 'metal', color: IRON_DARK, offset: [0, 0.045, 0.11]},
]

/** 前肢：肩 / 上臂肌肉体块 + 前臂 + 球节 + 铁蹄 */
const foreleg = (hip: string, knee: string, fetlock: string, foot: string): CreaturePartSpec[] => [
    {jointId: hip, shape: {kind: 'sweep', paths: [[
        [0, 0.16, -0.05, 0.109, 0.128], [0, 0, -0.02, 0.147, 0.155], [0, -0.16, -0.047, 0.106, 0.105],
        [0, -0.34, -0.014, 0.061, 0.066], [0, -0.43, 0, 0.055, 0.06],
    ]]}, material: 'hide', color: COAT},
    {jointId: knee, shape: {kind: 'sweep', paths: [[
        [0, 0.046, 0, 0.06, 0.063], [0, -0.018, 0, 0.073, 0.072], [0, -0.17, -0.018, 0.045, 0.046], [0, -0.274, 0.01, 0.056, 0.06],
    ]]}, material: 'hide', color: COAT_DARK},
    {jointId: fetlock, shape: {kind: 'tube', rTop: 0.057, rBottom: 0.045, h: 0.17, sides: 8}, material: 'hide', color: COAT_DARK, offset: [0, -0.063, 0.005]},
    ...ironHoof(foot),
]

/** 后肢：大腿 / 后臀肌肉体块 + 胫管 + 飞节 + 铁蹄 */
const hindleg = (hip: string, knee: string, hock: string, foot: string): CreaturePartSpec[] => [
    {jointId: hip, shape: {kind: 'sweep', paths: [[
        [0, 0.16, -0.065, 0.131, 0.161], [0, 0, -0.065, 0.165, 0.206], [0, -0.14, -0.031, 0.142, 0.157],
        [0, -0.32, 0.046, 0.082, 0.085], [0, -0.398, 0.05, 0.061, 0.066],
    ]]}, material: 'hide', color: COAT},
    {jointId: knee, shape: {kind: 'sweep', paths: [[
        [0, 0.045, 0, 0.079, 0.078], [0, -0.05, -0.031, 0.084, 0.092], [0, -0.21, -0.09, 0.057, 0.066], [0, -0.286, -0.08, 0.05, 0.049],
    ]]}, material: 'hide', color: COAT_DARK},
    {jointId: hock, shape: {kind: 'tube', rTop: 0.06, rBottom: 0.045, h: 0.18, sides: 8}, material: 'hide', color: COAT_DARK, offset: [0, -0.069, 0.011], rot: alignYTo(0, 0.18, -0.03)},
    ...ironHoof(foot),
]

/** 马半写实部件（胸 + 桶 + 后臀、拱颈 + 鬃毛、长口鼻、飘尾、长腿 + 铁蹄） */
export const HORSE_PARTS: readonly CreaturePartSpec[] = [
    /* 躯干：胸 + 桶 + 后臀 */
    {jointId: 'body', shape: {kind: 'sweep', paths: [[
        [0, 0, -0.82, 0.08, 0.13], [0, 0, -0.68, 0.265, 0.302], [0, 0.012, -0.5, 0.31, 0.339],
        [0, -0.006, -0.17, 0.292, 0.334], [0, 0.015, 0.09, 0.299, 0.319],
        // 胸、肩、颈根共享一排顶点，颈部弯曲时只移动后续截面。
        [0, 0.066, 0.24, 0.309, 0.29], [0, 0.156, 0.36, 0.293, 0.242],
        [0, -0.024, -0.012, 0.24, 0.217, 'withers'], [0, 0.142, 0.048, 0.196, 0.192, 'withers'],
        [0, 0, 0, 0.17, 0.164, 'neck'], [0, 0.135, 0.105, 0.148, 0.151, 'neck'],
        [0, 0, 0, 0.128, 0.13, 'head'],
    ]]}, material: 'hide', color: COAT},
    {jointId: 'body', shape: {kind: 'ellipsoid', rx: 0.23, ry: 0.17, rz: 0.62, widthSegments: 12, heightSegments: 8}, material: 'hide', color: BELLY, offset: [0, -0.24, -0.1]},
    // 连续鬃脊上覆盖宽窄错开的弯曲发束，根部嵌入颈背。
    ...(['withers', 'neck'] as const).map((jointId): CreaturePartSpec => ({
        jointId, material: 'mane', color: MANE,
        shape: {kind: 'sweep', paths: Array.from({length: 3}, (_, i) => {
            const t = i / 2
            const y = t * 0.28
            const z = jointId === 'neck' ? t * 0.21 - 0.08 : t * 0.18 - 0.16
            const side = 1
            const length = 0.16 + (i % 3) * 0.032
            return [
                [0, y, z, 0.06, 0.092], [side * 0.032, y + 0.064, z - 0.063, 0.066, 0.096],
                [side * 0.095, y + 0.037, z - 0.105, 0.048, 0.081],
                [side * 0.144, y - length * 0.46, z - 0.098, 0.032, 0.059],
                [side * 0.153, y - length, z - 0.085, 0.004, 0.006],
            ]
        })},
    })),
    {jointId: 'head', material: 'mane', color: MANE, shape: {kind: 'sweep', paths: [[
        [0, 0.088, -0.119, 0.071, 0.061], [0, 0.161, -0.052, 0.079, 0.07],
        [0, 0.201, 0.051, 0.07, 0.041], [0.019, 0.174, 0.139, 0.053, 0.03], [0.051, 0.111, 0.202, 0.009, 0.009],
    ]]}},
    /* 头：颅骨 + 长口鼻 + 下颚 + 立耳 + 眼 + 鼻孔 */
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.147, ry: 0.153, rz: 0.211, widthSegments: 14, heightSegments: 10}, material: 'hide', color: COAT, offset: [0, 0.03, 0.063]},
    {jointId: 'head', shape: {kind: 'tube', rTop: 0.075, rBottom: 0.13, h: 0.328, sides: 12, depthRatio: 0.85}, material: 'hide', color: COAT, offset: [0, -0.01, 0.299], rot: alignYTo(0, 0, 1)},
    {jointId: 'head', shape: {kind: 'tube', rTop: 0.08, rBottom: 0.1, h: 0.305, sides: 10, depthRatio: 0.7}, material: 'hide', color: COAT_DARK, offset: [0, -0.083, 0.286], rot: alignYTo(0, 0, 1)},
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => {
        const jointId = side < 0 ? 'earL' : 'earR'
        return [
            {jointId, shape: {kind: 'sweep', paths: [[
                [-side * 0.042, -0.081, 0.023, 0.05, 0.043],
                [-side * 0.019, -0.01, 0.028, 0.047, 0.042],
                [side * 0.004, 0.065, 0.013, 0.042, 0.029],
                [side * 0.024, 0.166, -0.012, 0.007, 0.006],
            ]]}, material: 'hide', color: COAT_DARK},
            {jointId, shape: {kind: 'sweep', paths: [[
                [-side * 0.017, 0.005, 0.064, 0.027, 0.008],
                [0, 0.052, 0.048, 0.032, 0.009],
                [side * 0.016, 0.115, 0.016, 0.004, 0.005],
            ]]}, material: 'hide', color: BELLY},
        ]
    }),
    /* 眼：眼白 + 虹膜 + 瞳孔 */
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => [
        {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.03, ry: 0.018, rz: 0.011}, material: 'eye', color: 0xe8e6df, offset: [side * 0.123, 0.068, 0.175], rot: [0, side * 1.03, side * 0.18]},
        {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.024, ry: 0.016, rz: 0.009}, material: 'eye', color: 0x33262a, offset: [side * 0.128, 0.068, 0.18], rot: [0, side * 1.03, side * 0.18]},
        {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.012, ry: 0.011, rz: 0.005}, material: 'eye', color: 0x120e0c, offset: [side * 0.135, 0.068, 0.184], rot: [0, side * 1.03, 0]},
    ]),
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.017, ry: 0.012, rz: 0.009}, material: 'nose', offset: [-0.04, -0.028, 0.458]},
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.017, ry: 0.012, rz: 0.009}, material: 'nose', offset: [0.04, -0.028, 0.458]},
    /* 飘尾（三节） */
    // 尾根抬起后自然垂下，外围毛束长短错落，随三节尾骨摆动。
    {jointId: 'tailA', material: 'mane', color: MANE, shape: {kind: 'sweep', paths: Array.from({length: 9}, (_, i) => {
        const angle = i * Math.PI / 4
        const x = i === 8 ? 0 : Math.cos(angle)
        const z = i === 8 ? 0 : Math.sin(angle)
        const length = 0.63 + (i % 4) * 0.047
        return [
            [0, 0, 0, 0.045, 0.044], [x * 0.035, 0.07 + z * 0.034, -0.2, 0.052, 0.046],
            [x * 0.053, 0.02 + z * 0.04, -0.08, 0.049, 0.042, 'tailB'],
            [x * 0.076, -0.13, 0.064 + z * 0.057, 0.048, 0.05, 'tailC'],
            [x * 0.09, -0.36, -0.025 + z * 0.08, 0.052, 0.049, 'tailC'],
            [x * 0.092, -length * 0.79, -0.062 + z * 0.083, 0.041, 0.035, 'tailC'],
            [x * 0.103 + 0.026, -length, -0.14 + z * 0.105, 0.007, 0.006, 'tailC'],
        ]
    })}},
    /* 四肢 */
    ...foreleg('flHip', 'flKnee', 'flFetlock', 'flFoot'),
    ...foreleg('frHip', 'frKnee', 'frFetlock', 'frFoot'),
    ...hindleg('rlHip', 'rlKnee', 'rlHock', 'rlFoot'),
    ...hindleg('rrHip', 'rrKnee', 'rrHock', 'rrFoot'),
]

/** 逐槽位肢体：马的皮肤 / 鬃尾按该槽位肢体颜色替换材质（不改变其它槽位） */
export const HORSE_LIMB_TINT = {
    materials: ['hide', 'mane'],
} as const
