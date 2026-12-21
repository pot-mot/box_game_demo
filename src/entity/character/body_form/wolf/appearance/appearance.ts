import {alignYTo, type CreaturePartSpec} from '../../common/creature_runtime/model.ts'

/** 狼配色（半写实，固定不随阵营）：冷灰褐毛、浅腹、深色口鼻 / 耳 / 掌、琥珀眼。 */
const FUR = 0x5b574e
const FUR_LIGHT = 0x726c60
const FUR_DARK = 0x3a3730
const BELLY = 0x8d877a
const CLAW = 0x1c1a16
const NOSE = 0x171512

/** 掌 + 三趾 + 三爪（掌底落在地面 y=0） */
const paw = (foot: string): CreaturePartSpec[] => [
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.062, ry: 0.035, rz: 0.095, widthSegments: 10, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [0, 0.038, 0.035]},
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.022, ry: 0.026, rz: 0.045, widthSegments: 8, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [-0.038, 0.03, 0.095]},
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.022, ry: 0.026, rz: 0.045, widthSegments: 8, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [0.038, 0.03, 0.095]},
    {jointId: foot, shape: {kind: 'ellipsoid', rx: 0.022, ry: 0.026, rz: 0.045, widthSegments: 8, heightSegments: 6}, material: 'fur', color: FUR_DARK, offset: [0, 0.03, 0.11]},
    {jointId: foot, shape: {kind: 'cone', r: 0.014, h: 0.055, segments: 6}, material: 'claw', color: CLAW, offset: [-0.038, 0.03, 0.14], rot: [1.75, 0, 0]},
    {jointId: foot, shape: {kind: 'cone', r: 0.014, h: 0.055, segments: 6}, material: 'claw', color: CLAW, offset: [0.038, 0.03, 0.14], rot: [1.75, 0, 0]},
    {jointId: foot, shape: {kind: 'cone', r: 0.014, h: 0.055, segments: 6}, material: 'claw', color: CLAW, offset: [0, 0.03, 0.15], rot: [1.75, 0, 0]},
]

/** 外展肢段，跗部向后折，掌根仍落在原有支撑平面。 */
const leg = (hip: string, knee: string, foot: string, side: number, rear: boolean): CreaturePartSpec[] => {
    const x = side * 0.041
    const bend = rear ? -0.071 : -0.02
    const toes = paw(foot).map((part): CreaturePartSpec => {
        const [px, py, pz] = part.offset ?? [0, 0, 0]
        return {...part, offset: [px + x, py, pz]}
    })
    return [
        {jointId: hip, material: 'fur', color: FUR, shape: {kind: 'sweep', paths: [[
            [0, 0.105, rear ? -0.045 : 0, 0.06, 0.083],
            [x * 0.6, 0.012, rear ? -0.026 : 0, 0.078, rear ? 0.097 : 0.079],
            [x, -0.105, 0.008, 0.062, 0.069], [x, -0.211, 0, 0.044, 0.044],
        ]]}},
        {jointId: knee, material: 'fur', color: FUR_DARK, shape: {kind: 'sweep', paths: [[
            [x, 0.031, 0, 0.041, 0.041], [x, -0.003, 0, 0.046, 0.049],
            [x, -0.085, bend, 0.036, 0.036], [x, -0.109, bend, 0.037, 0.037],
            [x, -0.162, rear ? 0.02 : -0.02, 0.034, 0.039],
        ]]}},
        ...toes,
    ]
}

/** 狼低多面体部件（深胸 / 收腹、流线颈、楔形头 / 立耳 / 牙 / 蓬松三节尾 / 四足） */
export const WOLF_PARTS: readonly CreaturePartSpec[] = [
    /* 胸腔 + 收腹 + 腰腹 */
    {jointId: 'body', shape: {kind: 'ellipsoid', rx: 0.178, ry: 0.203, rz: 0.3, widthSegments: 16, heightSegments: 12}, material: 'fur', color: FUR, offset: [0, -0.01, 0.16]},
    {jointId: 'body', shape: {kind: 'ellipsoid', rx: 0.156, ry: 0.168, rz: 0.32, widthSegments: 16, heightSegments: 12}, material: 'fur', color: FUR, offset: [0, 0.0, -0.14]},
    {jointId: 'body', shape: {kind: 'ellipsoid', rx: 0.119, ry: 0.075, rz: 0.263, widthSegments: 12, heightSegments: 8}, material: 'fur', color: BELLY, offset: [0, -0.095, 0.023]},
    /* 颈（流线锥管）+ 颈周毛领 */
    {jointId: 'neck', shape: {kind: 'tube', rTop: 0.115, rBottom: 0.165, h: 0.36, sides: 12}, material: 'fur', color: FUR_LIGHT, offset: [0, 0.05, 0.15], rot: alignYTo(0, 0.1, 0.3)},
    {jointId: 'neck', shape: {kind: 'ellipsoid', rx: 0.18, ry: 0.17, rz: 0.16, widthSegments: 12, heightSegments: 8}, material: 'mane', color: FUR_DARK, offset: [0, -0.02, 0.02], rot: alignYTo(0, 0.1, 0.3)},
    /* 颅骨 + 颊毛 + 楔形口鼻 + 下颚 */
    // 颊毛向后下方分叉，衔接颈鬃和窄吻。
    {jointId: 'head', shape: {kind: 'cone', r: 0.042, h: 0.137, segments: 5}, material: 'mane', color: FUR_LIGHT, offset: [-0.104, 0, 0.1], rot: alignYTo(-0.5, -0.46, -1)},
    {jointId: 'head', shape: {kind: 'cone', r: 0.042, h: 0.137, segments: 5}, material: 'mane', color: FUR_LIGHT, offset: [0.104, 0, 0.1], rot: alignYTo(0.5, -0.46, -1)},
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.12, ry: 0.12, rz: 0.14, widthSegments: 14, heightSegments: 10}, material: 'fur', color: FUR_LIGHT, offset: [0, 0.06, 0.12]},
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.045, ry: 0.061, rz: 0.079, widthSegments: 10, heightSegments: 8}, material: 'fur', color: FUR_LIGHT, offset: [-0.09, 0.01, 0.15]},
    {jointId: 'head', shape: {kind: 'ellipsoid', rx: 0.045, ry: 0.061, rz: 0.079, widthSegments: 10, heightSegments: 8}, material: 'fur', color: FUR_LIGHT, offset: [0.09, 0.01, 0.15]},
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
                [side * 0.024, 0.145, -0.012, 0.007, 0.006],
            ]]}, material: 'fur', color: FUR_DARK},
            {jointId, shape: {kind: 'sweep', paths: [[
                [-side * 0.017, 0.005, 0.064, 0.027, 0.008],
                [0, 0.052, 0.048, 0.032, 0.009],
                [side * 0.016, 0.115, 0.016, 0.004, 0.005],
            ]]}, material: 'fur', color: BELLY},
        ]
    }),
    /* 眼：眼白 + 琥珀虹膜 + 瞳孔；鼻头 */
    {jointId: 'head', shape: {kind: 'sphere', r: 0.03, widthSegments: 12, heightSegments: 10}, material: 'eye', color: 0xd8d2c4, offset: [-0.072, 0.075, 0.198]},
    {jointId: 'head', shape: {kind: 'sphere', r: 0.03, widthSegments: 12, heightSegments: 10}, material: 'eye', color: 0xd8d2c4, offset: [0.072, 0.075, 0.198]},
    {jointId: 'head', shape: {kind: 'sphere', r: 0.018, widthSegments: 10, heightSegments: 8}, material: 'eye', color: 0xbe8a2e, offset: [-0.074, 0.076, 0.212]},
    {jointId: 'head', shape: {kind: 'sphere', r: 0.018, widthSegments: 10, heightSegments: 8}, material: 'eye', color: 0xbe8a2e, offset: [0.074, 0.076, 0.212]},
    {jointId: 'head', shape: {kind: 'sphere', r: 0.008, widthSegments: 8, heightSegments: 6}, material: 'eye', color: 0x0a0a0a, offset: [-0.076, 0.076, 0.224]},
    {jointId: 'head', shape: {kind: 'sphere', r: 0.008, widthSegments: 8, heightSegments: 6}, material: 'eye', color: 0x0a0a0a, offset: [0.076, 0.076, 0.224]},
    {jointId: 'head', shape: {kind: 'sphere', r: 0.03, widthSegments: 8, heightSegments: 6}, material: 'nose', color: NOSE, offset: [0, 0.02, 0.4]},
    /* 三节尾（尾根管 + 中段 + 蓬松尾尖） */
    {jointId: 'tailA', shape: {kind: 'sweep', paths: [[
        [0, 0, 0.065, 0.064, 0.06], [0, 0.016, -0.1, 0.072, 0.075],
        [0, 0, 0, 0.089, 0.095, 'tailB'], [0, -0.008, -0.12, 0.1, 0.11, 'tailB'],
        [0, -0.032, 0, 0.09, 0.096, 'tailC'], [0, -0.078, -0.13, 0.06, 0.071, 'tailC'],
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
