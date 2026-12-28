import type {CreatureArmorSlotBuild} from '../../common/creature_runtime/equipment.ts'
import {createCreatureEquipmentAppearance} from '../../common/creature_runtime/equipment.ts'
import {createCreatureArmorKit} from '../../common/creature_runtime/armor_kit.ts'

const kitOf = (ctx: Parameters<CreatureArmorSlotBuild>[0]) =>
    createCreatureArmorKit(ctx.builder, ctx.joint, ctx.material, ctx.color, ctx.accentColor)

/** 以额心为中线，面甲收至鼻端，护颊绕过眼眶。 */
const head: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const leather = ctx.pieceId.includes('leather')
    const trim = kit.builder.material(0xe8b45d, 0.36, 0.32)
    kit.shell(kit.main, [
        [[0, 0.177, -0.014, 0.087, 0.036], [0, 0.179, 0.102, 0.14, 0.046],
            [0, 0.13, 0.222, 0.082, 0.029], [0, 0.08, 0.344, 0.053, 0.024], [0, 0.067, 0.404, 0.019, 0.01]],
    ])
    kit.shell(trim, [
        [[0, 0.091, 0.373, 0.008, 0.007], [0, 0.146, 0.237, 0.014, 0.015],
            [0, 0.222, 0.105, 0.033, 0.024], [0, leather ? 0.239 : 0.315, 0.062, 0.004, 0.003]],
    ])
    kit.shell(kit.accent, [-1, 1].map(d => [
        [d * 0.103, 0.181, 0.053, 0.024, 0.047], [d * 0.154, 0.061, 0.035, 0.025, 0.063],
        [d * 0.143, -0.026, 0.082, 0.024, 0.065], [d * 0.09, -0.087, 0.262, 0.01, 0.013],
    ]))
}

/** 两侧胸带向胸骨汇合，侧裙分片搭接。 */
const torso: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const leather = ctx.pieceId.includes('leather')
    const trim = kit.builder.material(0xf1be6a, 0.42, 0.29)
    const skirt = kit.builder.material(leather ? 0x473548 : 0x294367, 0.7, 0.08)
    kit.shell(kit.main, [[
        [0, 0.044, -0.758, 0.229, 0.263], [0, 0.04, -0.596, 0.331, 0.338],
        [0, 0.023, -0.411, 0.326, 0.32], [0, 0, -0.232, 0.301, 0.293],
        [0, -0.016, 0.032, 0.318, 0.342], [0, 0.071, 0.273, 0.336, 0.326],
        [0, 0.093, 0.393, 0.303, 0.254],
    ]])
    for (const d of [-1, 1]) {
        kit.shell(skirt, [0, 1, 2, 3].map(i => [
            [d * 0.187, 0.241, 0.11 - i * 0.202, 0.055, 0.132],
            [d * 0.309, 0.104, 0.089 - i * 0.2, 0.051, 0.149],
            [d * 0.338, -0.111, 0.06 - i * 0.2, 0.028, 0.132],
            [d * 0.346, -0.249 - 0.032 * i, 0.016 - i * 0.2, 0.014, 0.037],
        ]))
        // 臀侧收口向后上方抬高，给后腿前摆留出空间。
        kit.shell(skirt, [[
            [d * 0.192, 0.243, -0.64, 0.061, 0.114],
            [d * 0.323, 0.109, -0.659, 0.06, 0.147],
            [d * 0.35, -0.086, -0.673, 0.043, 0.131],
            [d * 0.345, -0.269, -0.698, 0.012, 0.031],
        ]])
        kit.shell(trim, [
            [[d * 0.178, 0.265, 0.312, 0.036, 0.047], [d * 0.324, 0.135, 0.446, 0.043, 0.054],
                [d * 0.263, 0.057, 0.574, 0.04, 0.046], [d * 0.159, 0.006, 0.639, 0.037, 0.042],
                [0, -0.059, 0.646, 0.029, 0.034]],
            [[d * 0.297, 0.204, 0.195, 0.017, 0.024], [d * 0.362, 0.068, 0.018, 0.016, 0.023],
                [d * 0.377, 0.017, -0.321, 0.014, 0.023], [d * 0.384, 0.083, -0.624, 0.014, 0.024]],
        ])
        kit.shell(kit.main, [[
            [d * 0.22, 0.227, 0.302, 0.068, 0.114], [d * 0.321, 0.088, 0.342, 0.059, 0.149],
            [d * 0.333, -0.047, 0.33, 0.035, 0.134], [d * 0.306, -0.154, 0.267, 0.016, 0.043],
        ]])
    }
    kit.box(trim, 0.128, 0.128, 0.048, 0, -0.035, 0.657, 0, 0, Math.PI / 4)
    kit.box(skirt, 0.083, 0.083, 0.042, 0, -0.035, 0.683, 0, 0, Math.PI / 4)
}

/** 马腿铁甲：上 / 下两段长护板 + 束带 + 膝前尖刺 */
const legs: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const rear = ctx.jointId.startsWith('r')
    if (ctx.jointId.endsWith('Knee')) {
        const angle = rear ? 0.36 : -0.04
        // 前侧护膝随下腿转动，后侧留出折叠空间。
        kit.shell(kit.main, [[
            [0, 0.058, 0.036, 0.06, 0.027], [0, 0.004, 0.066, 0.091, 0.038],
            [0, -0.068, rear ? 0.043 : 0.059, 0.062, 0.023],
        ]])
        kit.cuff(kit.main, rear ? 0.106 : 0.084, rear ? 0.077 : 0.055, 0.162, -0.104, rear ? -0.053 : -0.009, angle)
        kit.cuff(kit.accent, rear ? 0.092 : 0.065, rear ? 0.087 : 0.061, 0.028, -0.155, rear ? -0.073 : -0.008, angle)
        return
    }
    kit.cuff(kit.main, rear ? 0.156 : 0.109, rear ? 0.098 : 0.076, 0.19, -0.22, rear ? 0.018 : -0.036, rear ? -0.38 : -0.24)
    kit.cuff(kit.accent, rear ? 0.115 : 0.09, rear ? 0.11 : 0.084, 0.034, -0.302, rear ? 0.051 : -0.016, rear ? -0.38 : -0.24)
    kit.spike(kit.accent, 0.03, 0.084, 0, -0.28, rear ? 0.157 : 0.077, Math.PI / 2, 0, 0, 5)
}

/** 马蹄铁护甲：蹄壳 + 前缘踏刃 + 蹄缘束带 */
const hooves: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    kit.cuff(kit.main, 0.074, 0.107, 0.128, 0.066, 0.027)
    kit.cuff(kit.accent, 0.106, 0.111, 0.031, 0.019, 0.027)
    kit.spike(kit.accent, 0.03, 0.11, 0, 0.05, 0.17, Math.PI / 2, 0, 0, 4)
    kit.cuff(kit.accent, 0.079, 0.086, 0.024, 0.115, 0.027)
}

/** 马护甲外观：金属面甲 / 分片式具装 / 长腿甲 / 蹄铁；皮革套偏束带与软甲 */
export const createHorseEquipmentAppearance = createCreatureEquipmentAppearance({
    armorMaterial: 'metal',
    armor: {head, torso, legs, hooves},
})
