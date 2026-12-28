import type {CreaturePartSpec} from '../../common/creature_runtime/model.ts'

/**
 * 马配色（半写实，固定）：深栗褐毛、浅腹、近黑鬃尾、铁灰蹄。
 * 造型按马解剖：深胸长桶、拱形长颈 + 颈脊鬃毛、长口鼻、立耳、飘尾、长腿 + 铁蹄。
 */
const COAT = 0xa55e36
const COAT_DARK = 0x563627
const MANE = 0x281c21
const BELLY = 0x8a7360
const IRON = 0x3b3f42
const IRON_DARK = 0x25282b

/** 铁蹄：蹄壳 + 蹄缘 + 钉头（蹄底落在地面 y=0） */
const ironHoof = (foot: string): CreaturePartSpec[] => [
    {jointId: foot, shape: {kind: 'tube', rTop: 0.057, rBottom: 0.084, h: 0.13, sides: 8, depthRatio: 1.21}, material: 'dark_metal', color: IRON, offset: [0, 0.065, 0.025]},
    {jointId: foot, shape: {kind: 'tube', rTop: 0.081, rBottom: 0.087, h: 0.035, sides: 8, depthRatio: 1.24}, material: 'metal', color: IRON_DARK, offset: [0, 0.018, 0.025]},
    {jointId: foot, shape: {kind: 'sphere', r: 0.014, widthSegments: 6, heightSegments: 4}, material: 'metal', color: IRON_DARK, offset: [-0.065, 0.045, 0.09]},
    {jointId: foot, shape: {kind: 'sphere', r: 0.014, widthSegments: 6, heightSegments: 4}, material: 'metal', color: IRON_DARK, offset: [0.065, 0.045, 0.09]},
    {jointId: foot, shape: {kind: 'sphere', r: 0.014, widthSegments: 6, heightSegments: 4}, material: 'metal', color: IRON_DARK, offset: [0, 0.045, 0.11]},
]

/** 前肢：肩 / 上臂肌肉体块 + 前臂 + 球节 + 铁蹄 */
const foreleg = (hip: string, knee: string, fetlock: string, foot: string): CreaturePartSpec[] => [
    {jointId: hip, shape: {kind: 'sweep', openEnd: true, paths: [[
        [0, 0.36, -0.121, 0.071, 0.099], [0, 0.154, -0.043, 0.143, 0.178], [0, 0.011, 0, 0.136, 0.152],
        [0, -0.147, -0.058, 0.084, 0.092],
        [0, -0.31, -0.014, 0.061, 0.066], [0, 0, 0, 0.073, 0.072, knee],
        [0, -0.14, -0.018, 0.036, 0.038, knee], [0, 0, 0, 0.056, 0.06, fetlock],
        [0, 0.08, 0, 0.046, 0.052, foot],
    ]]}, material: 'hide', color: COAT},
    ...ironHoof(foot),
]

/** 后肢：大腿 / 后臀肌肉体块 + 胫管 + 飞节 + 铁蹄 */
const hindleg = (hip: string, knee: string, hock: string, foot: string): CreaturePartSpec[] => [
    {jointId: hip, shape: {kind: 'sweep', openEnd: true, paths: [[
        [0, 0.335, -0.083, 0.082, 0.125], [0, 0.174, -0.091, 0.158, 0.213],
        [0, 0, -0.073, 0.163, 0.204], [0, -0.14, -0.016, 0.135, 0.155],
        [0, -0.26, 0.036, 0.094, 0.102], [0, 0, 0, 0.071, 0.065, knee],
        [0, -0.09, -0.047, 0.078, 0.086, knee], [0, -0.19, -0.09, 0.057, 0.066, knee],
        [0, 0, 0, 0.06, 0.061, hock], [0, 0.08, 0, 0.045, 0.052, foot],
    ]]}, material: 'hide', color: COAT},
    ...ironHoof(foot),
]

/** 马半写实部件（胸 + 桶 + 后臀、拱颈 + 鬃毛、长口鼻、飘尾、长腿 + 铁蹄） */
export const HORSE_PARTS: readonly CreaturePartSpec[] = [
    /* 躯干：胸 + 桶 + 后臀 */
    {jointId: 'body', shape: {kind: 'sweep', paths: [[
        [0, 0.012, -0.823, 0.084, 0.125], [0, 0.025, -0.746, 0.219, 0.245],
        [0, 0.047, -0.592, 0.293, 0.3], [0, 0.026, -0.423, 0.286, 0.297],
        [0, 0.018, -0.276, 0.264, 0.263], [0, -0.022, -0.093, 0.293, 0.296],
        [0, -0.027, 0.093, 0.301, 0.325], [0, 0.028, 0.262, 0.284, 0.35],
        [0, 0.124, 0.393, 0.256, 0.297], [0, 0.001, -0.009, 0.201, 0.237, 'withers'],
        [0, 0.11, 0.041, 0.168, 0.216, 'withers'], [0, 0, -0.002, 0.14, 0.191, 'neck'],
        [0, 0.103, 0.065, 0.118, 0.172, 'neck'], [0, 0.038, -0.021, 0.099, 0.119, 'head'],
    ]]}, material: 'hide', color: COAT},
    // 连续鬃脊上覆盖宽窄错开的弯曲发束，根部嵌入颈背。
    ...(['withers', 'neck'] as const).map((jointId): CreaturePartSpec => ({
        jointId, material: 'mane', color: MANE,
        shape: {kind: 'sweep', paths: Array.from({length: 5}, (_, i) => {
            const t = i / 4
            const y = t * 0.215
            const z = jointId === 'neck' ? t * 0.21 - 0.08 : t * 0.18 - 0.16
            const side = 1
            const length = 0.205 + (i % 3) * 0.029
            return [
                [0, y, z, 0.06, 0.092], [side * 0.032, y + 0.064, z - 0.063, 0.066, 0.096],
                [side * 0.095, y + 0.037, z - 0.105, 0.048, 0.081],
                [side * 0.144, y - length * 0.46, z - 0.098, 0.032, 0.059],
                [side * 0.143, y - length, z - 0.179, 0.004, 0.006],
            ]
        })},
    })),
    {jointId: 'head', material: 'mane', color: MANE, shape: {kind: 'sweep', paths: [[
        [0, 0.088, -0.119, 0.071, 0.061], [0, 0.161, -0.052, 0.079, 0.07],
        [0, 0.201, 0.051, 0.07, 0.041], [0.019, 0.174, 0.139, 0.053, 0.03], [0.051, 0.111, 0.202, 0.009, 0.009],
    ]]}},
    /* 头：颅骨 + 长口鼻 + 下颚 + 立耳 + 眼 + 鼻孔 */
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.147, ry: 0.153, rz: 0.211, widthSegments: 14, heightSegments: 10}, material: 'hide', color: COAT, offset: [0, 0.03, 0.063]},
    {jointId: 'head', material: 'hide', color: COAT, shape: {kind: 'sweep', paths: [[
        [0, 0.014, 0.068, 0.131, 0.145], [0, 0.011, 0.19, 0.119, 0.126],
        [0, -0.007, 0.29, 0.083, 0.101], [0, -0.027, 0.389, 0.081, 0.087],
    ]]}},
    {jointId: 'head', material: 'hide', color: COAT_DARK, shape: {kind: 'sweep', paths: [[
        [0, -0.026, 0.346, 0.074, 0.081], [0, -0.034, 0.405, 0.102, 0.095],
        [0, -0.041, 0.458, 0.079, 0.073], [0, -0.049, 0.475, 0.059, 0.045],
    ]]}},
    // 鼻梁白斑随额骨收窄。
    {jointId: 'head', material: 'hide', color: 0xf1dab4, shape: {kind: 'sweep', paths: [[
        [0, 0.184, 0.066, 0.012, 0.009], [0, 0.164, 0.164, 0.039, 0.014],
        [0, 0.119, 0.243, 0.021, 0.012], [0, 0.089, 0.319, 0.013, 0.009],
        [0, 0.061, 0.393, 0.024, 0.006],
    ]]}},
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => {
        const jointId = side < 0 ? 'earL' : 'earR'
        return [
            {jointId, shape: {kind: 'sweep', paths: [[
                [-side * 0.042, -0.081, 0.023, 0.05, 0.043],
                [-side * 0.019, -0.01, 0.028, 0.047, 0.042],
                [side * 0.004, 0.065, 0.013, 0.042, 0.029],
                [side * 0.024, 0.134, -0.045, 0.007, 0.006],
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
