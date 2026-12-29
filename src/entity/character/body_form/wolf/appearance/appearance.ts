import {alignYTo, type CreaturePartSpec} from '../../common/creature_runtime/model.ts'

/** 狼配色（半写实，固定不随阵营）：冷灰褐毛、浅腹、深色口鼻 / 耳 / 掌、琥珀眼。 */
const FUR = 0x68798d
const FUR_LIGHT = 0xcad5d9
const FUR_DARK = 0x29364a
const BELLY = 0xaab9c7
const CLAW = 0x1c1a16
const NOSE = 0x171512

/** 掌 + 三趾 + 三爪（掌底落在地面 y=0） */
const paw = (foot: string): CreaturePartSpec[] => [
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.072, ry: 0.043, rz: 0.085, widthSegments: 10, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [0, 0.043, 0.035]},
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.025, ry: 0.028, rz: 0.045, widthSegments: 8, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [-0.038, 0.03, 0.095]},
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.025, ry: 0.028, rz: 0.045, widthSegments: 8, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [0.038, 0.03, 0.095]},
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.025, ry: 0.028, rz: 0.045, widthSegments: 8, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [0, 0.03, 0.11]},
    {jointId: foot, shape: {kind: 'cone', r: 0.014, h: 0.055, segments: 6}, material: 'claw', color: CLAW, offset: [-0.038, 0.03, 0.14], rot: [1.75, 0, 0]},
    {jointId: foot, shape: {kind: 'cone', r: 0.014, h: 0.055, segments: 6}, material: 'claw', color: CLAW, offset: [0.038, 0.03, 0.14], rot: [1.75, 0, 0]},
    {jointId: foot, shape: {kind: 'cone', r: 0.014, h: 0.055, segments: 6}, material: 'claw', color: CLAW, offset: [0, 0.03, 0.15], rot: [1.75, 0, 0]},
]

/** 外展由骨架承担。膝圈、跗部和掌根分别在对应骨段的局部空间中定位。 */
const leg = (hip: string, knee: string, foot: string, side: number, rear: boolean): CreaturePartSpec[] => {
    const bend = rear ? -0.114 : -0.018
    return [
        {jointId: hip, material: 'fur', color: FUR, shape: {kind: 'sweep', openEnd: true, paths: [[
            [-side * 0.047, 0.16, rear ? -0.052 : -0.076, 0.064, 0.088],
            [-side * 0.022, 0.065, rear ? -0.036 : -0.021, 0.098, rear ? 0.148 : 0.119],
            [0, -0.036, rear ? 0.02 : 0.011, 0.089, rear ? 0.132 : 0.097],
            [0, -0.127, rear ? 0.059 : -0.018, 0.062, rear ? 0.09 : 0.066],
            [0, 0, 0, 0.053, rear ? 0.065 : 0.052, knee],
            [0, -0.069, bend * 0.65, 0.043, 0.046, knee],
            [0, -0.116, bend, 0.038, 0.041, knee],
            [0, -0.139, bend, 0.039, 0.039, knee],
            [0, 0.065, -0.015, 0.033, 0.037, foot],
            [0, 0.029, 0.008, 0.046, 0.05, foot],
        ]]}},
        ...paw(foot),
    ]
}
/** 狼低多面体部件（深胸 / 收腹、流线颈、楔形头 / 立耳 / 牙 / 蓬松三节尾 / 四足） */
export const WOLF_PARTS: readonly CreaturePartSpec[] = [
    /* 腰窝、胸底与颈背用一条轮廓连接，肩胛和后臀由活动腿根补足。 */
    {jointId: 'body', material: 'fur', color: FUR, shape: {kind: 'sweep', paths: [[
        [0, 0.04, -0.424, 0.057, 0.075], [0, 0.03, -0.342, 0.155, 0.166],
        [0, 0.038, -0.233, 0.173, 0.176], [0, 0.05, -0.096, 0.147, 0.145],
        [0, 0.017, 0.04, 0.169, 0.177], [0, -0.006, 0.19, 0.192, 0.218],
        [0, 0.014, 0.295, 0.178, 0.21], [0, -0.019, 0.042, 0.163, 0.179, 'neck'],
        [0, 0.036, 0.11, 0.131, 0.142, 'neck'], [0, 0.034, 0.064, 0.098, 0.096, 'head'],
    ]]}},
    {jointId: 'neck', material: 'mane', color: FUR_LIGHT, shape: {kind: 'sweep', paths: [[
        [0, 0.066, 0.112, 0.098, 0.064], [0, -0.048, 0.089, 0.128, 0.088],
        [0, -0.168, 0.043, 0.1, 0.066], [0, -0.244, -0.004, 0.035, 0.026],
    ]]}},
    /* 颅骨 + 颊毛 + 楔形口鼻 + 下颚 */
    // 颊毛向后下方分叉，衔接颈鬃和窄吻。
    {jointId: 'head', shape: {kind: 'cone', r: 0.042, h: 0.137, segments: 5}, material: 'mane', color: FUR_LIGHT, offset: [-0.104, 0, 0.1], rot: alignYTo(-0.5, -0.46, -1)},
    {jointId: 'head', shape: {kind: 'cone', r: 0.042, h: 0.137, segments: 5}, material: 'mane', color: FUR_LIGHT, offset: [0.104, 0, 0.1], rot: alignYTo(0.5, -0.46, -1)},
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.121, ry: 0.108, rz: 0.146, widthSegments: 14, heightSegments: 10}, material: 'fur', color: FUR, offset: [0, 0.057, 0.115]},
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.037, ry: 0.043, rz: 0.081, widthSegments: 10, heightSegments: 8}, material: 'fur', color: FUR_LIGHT, offset: [-0.09, 0.014, 0.14]},
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.037, ry: 0.043, rz: 0.081, widthSegments: 10, heightSegments: 8}, material: 'fur', color: FUR_LIGHT, offset: [0.09, 0.014, 0.14]},
    {jointId: 'head', shape: {kind: 'tube', rTop: 0.042, rBottom: 0.09, h: 0.192, sides: 10, depthRatio: 0.95}, material: 'fur', color: FUR_DARK, offset: [0, 0.02, 0.3], rot: alignYTo(0, 0.02, 1)},
    {jointId: 'jaw', shape: {kind: 'tube', rTop: 0.06, rBottom: 0.072, h: 0.2, sides: 8, depthRatio: 0.8}, material: 'fur', color: FUR_DARK, offset: [0, -0.015, 0.1], rot: alignYTo(0, 0, 1)},
    /* 上颌犬齿 + 下颌齿列 */
    {jointId: 'head', shape: {kind: 'cone', r: 0.015, h: 0.07, segments: 6}, material: 'tooth', offset: [-0.055, -0.035, 0.33], rot: [Math.PI, 0, 0]},
    {jointId: 'head', shape: {kind: 'cone', r: 0.015, h: 0.07, segments: 6}, material: 'tooth', offset: [0.055, -0.035, 0.33], rot: [Math.PI, 0, 0]},
    {jointId: 'jaw', shape: {kind: 'cone', r: 0.013, h: 0.05, segments: 6}, material: 'tooth', offset: [-0.045, 0.03, 0.11]},
    {jointId: 'jaw', shape: {kind: 'cone', r: 0.013, h: 0.05, segments: 6}, material: 'tooth', offset: [0.045, 0.03, 0.11]},
    /* 立耳（耳骨 + 内耳） */
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => {
        const jointId = side < 0 ? 'earL' : 'earR'
        return [
            {jointId, shape: {kind: 'sweep', paths: [[
                [-side * 0.042, -0.081, 0.082, 0.05, 0.043],
                [-side * 0.019, -0.01, 0.028, 0.069, 0.042],
                [side * 0.004, 0.065, 0.013, 0.05, 0.029],
                [side * 0.024, 0.122, -0.012, 0.007, 0.006],
            ]]}, material: 'fur', color: FUR_DARK},
            {jointId, shape: {kind: 'sweep', paths: [[
                [-side * 0.017, 0.005, 0.064, 0.027, 0.008],
                [0, 0.052, 0.048, 0.032, 0.009],
                [side * 0.016, 0.096, 0.016, 0.004, 0.005],
            ]]}, material: 'fur', color: BELLY},
        ]
    }),
    // 深眉压向鼻梁，颊毛沿下颌向后分层。
    ...[-1, 1].flatMap((side): CreaturePartSpec[] => [
        {jointId: 'head', material: 'fur', color: FUR_DARK, shape: {kind: 'sweep', paths: [[
            [side * 0.019, 0.078, 0.248, 0.009, 0.012], [side * 0.079, 0.112, 0.209, 0.027, 0.023],
            [side * 0.11, 0.116, 0.14, 0.018, 0.02], [side * 0.089, 0.148, 0.019, 0.004, 0.005],
        ]]}},
        {jointId: 'head', material: 'eye', color: 0xffbd37, shape: {kind: 'ellipsoid', rx: 0.029, ry: 0.013, rz: 0.012},
            offset: [side * 0.077, 0.077, 0.224], rot: [0, side * 0.62, side * 0.28]},
        {jointId: 'head', material: 'eye', color: NOSE, shape: {kind: 'sphere', r: 0.008},
            offset: [side * 0.082, 0.078, 0.233]},
        {jointId: 'neck', material: 'mane', color: FUR_DARK, shape: {kind: 'sweep', paths: [0, 1, 2].map(i => [
            [side * 0.05, 0.099 - i * 0.05, 0.129, 0.041, 0.036],
            [side * 0.105, 0.072 - i * 0.045, 0.007, 0.066, 0.069],
            [side * (0.12 + i * 0.023), 0.119 - i * 0.083, -0.153 + i * 0.021, 0.003, 0.003],
        ])}},
    ]),
    {jointId: 'head', shape: {kind: 'sphere', r: 0.03, widthSegments: 8, heightSegments: 6}, material: 'nose', color: NOSE, offset: [0, 0.02, 0.4]},
    /* 三节尾（尾根管 + 中段 + 蓬松尾尖） */
    {jointId: 'tailA', shape: {kind: 'sweep', paths: [[
        [0, 0, 0.065, 0.064, 0.06], [0, -0.004, -0.1, 0.072, 0.075],
        [0, 0, 0, 0.089, 0.095, 'tailB'], [0, -0.043, -0.11, 0.099, 0.108, 'tailB'],
        [0, -0.008, 0, 0.09, 0.096, 'tailC'], [0, -0.066, -0.13, 0.06, 0.071, 'tailC'],
        [0, -0.14, -0.25, 0.009, 0.01, 'tailC'],
    ]]}, material: 'fur', color: FUR},
    {jointId: 'tailC', shape: {kind: 'sweep', paths: [[
        [0, -0.08, -0.13, 0.063, 0.073], [0, -0.114, -0.21, 0.048, 0.047], [0, -0.149, -0.295, 0.005, 0.005],
    ]]}, material: 'fur', color: FUR_DARK},
    /* 前后肢 */
    ...leg('flHip', 'flKnee', 'flFoot', -1, false),
    ...leg('frHip', 'frKnee', 'frFoot', 1, false),
    ...leg('rlHip', 'rlKnee', 'rlFoot', -1, true),
    ...leg('rrHip', 'rrKnee', 'rrFoot', 1, true),
]

/** 逐槽位肢体：狼的皮毛 / 鬃毛 / 腹部按该槽位肢体颜色替换材质（不改变其它槽位） */
export const WOLF_LIMB_TINT = {
    materials: ['fur', 'mane', 'belly'],
} as const
