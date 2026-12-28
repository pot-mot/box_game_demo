import type {SweepPath} from '../../common/creature_runtime/sweep.ts'
import type {CreatureArmorSlotBuild} from '../../common/creature_runtime/equipment.ts'
import {createCreatureEquipmentAppearance} from '../../common/creature_runtime/equipment.ts'
import {createCreatureArmorKit} from '../../common/creature_runtime/armor_kit.ts'

const kitOf = (ctx: Parameters<CreatureArmorSlotBuild>[0]) =>
    createCreatureArmorKit(ctx.builder, ctx.joint, ctx.material, ctx.color, ctx.accentColor)

/** 窄鼻梁护片与分叉眉甲，避开耳根、眼眶和下颌。 */
const head: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const bone = ctx.pieceId.includes('bone')
    const trim = kit.builder.material(bone ? 0x80533b : 0xe1ab52, 0.45, 0.24)
    kit.shell(kit.main, [
        [[0, 0.122, -0.025, 0.062, 0.034], [0, 0.151, 0.084, 0.124, 0.043],
            [0, 0.137, 0.165, 0.104, 0.037], [0, 0.075, 0.263, 0.037, 0.022], [0, 0.067, 0.35, 0.02, 0.01]],
        ...[-1, 1].map((d): SweepPath => [
            [d * 0.108, 0.125, 0.129, 0.024, 0.041], [d * 0.132, 0.044, 0.133, 0.022, 0.068],
            [d * 0.143, -0.047, 0.035, 0.005, 0.014],
        ]),
    ])
    kit.shell(trim, [-1, 1].map(d => [
        [d * 0.017, 0.099, 0.246, 0.009, 0.009], [d * 0.085, 0.131, 0.201, 0.014, 0.012],
        [d * 0.138, 0.152, 0.119, 0.017, 0.021], [d * 0.169, bone ? 0.257 : 0.187, bone ? -0.105 : 0.015, 0.002, 0.002],
    ]))
}

/** 两层后掠肩片包住肩胛，背部中线留给收纳武器。 */
const torso: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const bone = ctx.pieceId.includes('bone')
    const trim = kit.builder.material(bone ? 0x925e41 : 0xe1ab52, 0.41, 0.25)
    for (const side of [-1, 1]) {
        kit.shell(kit.main, [0, 1, 2].map(i => [
            [side * 0.052, 0.167, 0.297 - i * 0.125, 0.029, 0.074],
            [side * 0.152, 0.136, 0.263 - i * 0.123, 0.051, 0.102],
            [side * (0.204 - i * 0.012), 0.053, 0.244 - i * 0.122, 0.04, 0.104],
            [side * (0.198 - i * 0.015), -0.053, 0.145 - i * 0.128, 0.008, 0.019],
        ]))
        kit.shell(trim, [
            [[side * 0.174, 0.123, 0.344, 0.022, 0.023], [side * 0.157, 0.005, 0.401, 0.023, 0.025],
                [side * 0.087, -0.11, 0.389, 0.019, 0.02], [0, -0.153, 0.359, 0.022, 0.023]],
            [[side * 0.171, 0.084, 0.281, 0.029, 0.03], [side * 0.201, 0.123, 0.187, 0.036, 0.031],
                [side * 0.224, bone ? 0.252 : 0.16, 0.029, 0.003, 0.003]],
        ])
    }
}

/** 狼腿护甲：髋 / 胫两段护板 + 膝前尖刺 + 束带；骨甲套附加侧刃 */
const legs: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const rear = ctx.jointId.startsWith('r')
    if (ctx.jointId.endsWith('Knee')) {
        const angle = rear ? 0.73 : 0.14
        kit.cuff(kit.main, 0.062, 0.049, 0.113, -0.043, rear ? -0.042 : -0.01, angle)
        kit.cuff(kit.accent, 0.055, 0.053, 0.02, -0.083, rear ? -0.081 : -0.016, angle)
        return
    }
    kit.cuff(kit.main, 0.095, 0.063, 0.13, -0.096, rear ? 0.043 : -0.008, rear ? -0.34 : 0.19)
    kit.cuff(kit.accent, 0.074, 0.069, 0.022, -0.148, rear ? 0.062 : -0.019, rear ? -0.34 : 0.19)
    if (ctx.pieceId.includes('bone')) kit.spike(kit.accent, 0.026, 0.095, 0, -0.14, 0.102, Math.PI / 2, 0, 0, 5)
}

/** 狼爪护甲：掌背甲 + 束带 + 三根前伸爪刃 */
const claw: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const bone = ctx.pieceId.includes('bone')
    kit.shell(kit.main, [[[0, 0.05, -0.032, 0.044, 0.033], [0, 0.048, 0.032, 0.079, 0.048],
        [0, 0.035, 0.106, 0.078, 0.038], [0, 0.032, 0.154, 0.06, 0.026]]])
    kit.cuff(kit.accent, 0.052, 0.072, 0.043, 0.087, 0.007)
    const length = bone ? 0.13 : 0.10
    for (const x of [-0.045, 0, 0.045]) {
        kit.spike(kit.accent, 0.024, length, x, 0.033, 0.163, Math.PI / 2, 0, 0, 4)
    }
    if (bone) {
        kit.box(kit.accent, 0.026, 0.071, 0.103, -0.072, 0.05, 0.05, 0, 0, 0.15)
        kit.box(kit.accent, 0.026, 0.071, 0.103, 0.072, 0.05, 0.05, 0, 0, -0.15)
    }
}

/** 狼尾护甲：两节尾甲 + 脊刺；骨甲套追加更长尾刃 */
const tail: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const bone = ctx.pieceId.includes('bone')
    kit.box(kit.main, 0.16, 0.11, 0.24, 0, 0.02, -0.10)
    kit.box(kit.main, 0.135, 0.095, 0.22, 0, 0.01, -0.30)
    kit.box(kit.accent, 0.15, 0.03, 0.05, 0, 0.05, -0.06)
    kit.box(kit.accent, 0.12, 0.025, 0.04, 0, 0.04, -0.26)
    kit.spike(kit.accent, 0.028, 0.12, 0, 0.08, -0.12, -0.40, 0, 0, 4)
    if (bone) {
        kit.spike(kit.accent, 0.032, 0.16, 0, 0.07, -0.28, -0.55, 0, 0, 4)
        kit.spike(kit.accent, 0.026, 0.13, 0, 0.06, -0.42, -0.70, 0, 0, 4)
    }
}

/** 狼护甲外观：低多边形分片甲 + 锐利骨饰；肢体颜色由逐槽位材质替换承担 */
export const createWolfEquipmentAppearance = createCreatureEquipmentAppearance({
    armorMaterial: 'leather',
    armor: {head, torso, legs, claw, tail},
})
