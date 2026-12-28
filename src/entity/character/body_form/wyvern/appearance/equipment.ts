import type {CreatureArmorSlotBuild} from '../../common/creature_runtime/equipment.ts'
import {createCreatureEquipmentAppearance} from '../../common/creature_runtime/equipment.ts'
import {createCreatureArmorKit} from '../../common/creature_runtime/armor_kit.ts'

const kitOf = (ctx: Parameters<CreatureArmorSlotBuild>[0]) =>
    createCreatureArmorKit(ctx.builder, ctx.joint, ctx.pieceId.includes('bone') ? 'bone' : 'metal',
        ctx.color, ctx.pieceId.includes('bone') ? 0x8f6342 : 0x17334f)

/** 冠甲沿眉弓上挑，保留角根和眼窝。 */
const head: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const bone = ctx.pieceId.includes('bone')
    const trim = kit.builder.material(bone ? 0x884838 : 0xe9b35c, 0.43, 0.25)
    kit.shell(kit.main, [-1, 1].map(d => [
        [d * 0.052, 0.126, 0.402, 0.027, 0.016], [d * 0.133, 0.178, 0.28, 0.074, 0.034],
        [d * 0.223, 0.169, 0.153, 0.064, 0.055], [d * 0.291, 0.223, -0.017, 0.037, 0.048],
        [d * 0.34, bone ? 0.311 : 0.249, -0.274, 0.004, 0.004],
    ]))
    kit.shell(trim, [[
        [0, 0.049, 0.592, 0.021, 0.008], [0, 0.122, 0.412, 0.043, 0.027],
        [0, 0.222, 0.244, 0.099, 0.035], [0, 0.277, 0.117, 0.065, 0.047],
        [0, 0.382, -0.181, 0.004, 0.006],
    ]])
    kit.shell(kit.accent, [-1, 1].map(d => [
        [d * 0.214, 0.148, 0.205, 0.041, 0.058], [d * 0.251, 0.052, 0.157, 0.036, 0.094],
        [d * 0.317, -0.01, -0.103, 0.005, 0.005],
    ]))
}

/** 层叠胸鳞，左右两列沿胸骨向翼根展开。 */
const torso: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const trim = kit.builder.material(ctx.pieceId.includes('bone') ? 0xa05b37 : 0xe3ac55, 0.39, 0.26)
    for (const d of [-1, 1]) {
        kit.shell(kit.main, [0, 1, 2].map(i => [
            [d * 0.032, 0.179 - i * 0.119, 0.571 - i * 0.014, 0.05, 0.074],
            [d * 0.239, 0.147 - i * 0.13, 0.469 - i * 0.01, 0.101, 0.105],
            [d * (0.395 - i * 0.014), 0.106 - i * 0.108, 0.243, 0.075, 0.094],
            [d * (0.371 - i * 0.027), 0.177 - i * 0.106, -0.073 - i * 0.064, 0.009, 0.018],
        ]))
        kit.shell(trim, [[
            [d * 0.011, 0.192, 0.616, 0.025, 0.031], [d * 0.223, 0.247, 0.493, 0.028, 0.031],
            [d * 0.353, 0.224, 0.362, 0.022, 0.021], [d * 0.429, 0.241, 0.204, 0.004, 0.006],
        ]])
    }
    kit.shell(trim, [[[0, 0.26, 0.527, 0.022, 0.023], [0, 0.137, 0.609, 0.09, 0.062],
        [0, -0.088, 0.576, 0.066, 0.055], [0, -0.237, 0.392, 0.017, 0.019]]])
}

/** 龙腿鳞甲：大腿 / 小腿叠甲 + 束带 + 膝前利爪尖刺 */
const legs: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    if (ctx.jointId.endsWith('Knee')) {
        kit.cuff(kit.main, 0.154, 0.107, 0.31, -0.157, -0.103, 0.61)
        kit.cuff(kit.accent, 0.123, 0.118, 0.04, -0.26, -0.175, 0.61)
        return
    }
    kit.cuff(kit.main, 0.243, 0.166, 0.285, -0.279, 0.137, -0.49)
    kit.cuff(kit.accent, 0.186, 0.175, 0.044, -0.381, 0.192, -0.49)
    kit.spike(kit.accent, 0.052, 0.19, 0, -0.38, 0.44, Math.PI / 2, 0, 0, 5)
}

/** 翼根沿上臂分片，外缘向翼肘收尖。 */
const wing: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const d = ctx.jointId.includes('L') ? -1 : 1
    const trim = kit.builder.material(0xeab968, 0.4, 0.28)
    kit.shell(kit.main, [[
        [-d * 0.031, -0.028, 0.004, 0.162, 0.178], [d * 0.053, 0.088, -0.038, 0.192, 0.195],
        [d * 0.169, 0.272, -0.134, 0.141, 0.162], [d * 0.272, 0.447, -0.229, 0.093, 0.109],
    ]])
    kit.shell(trim, [0, 1].map(i => [
        [d * (0.015 + i * 0.107), 0.048 + i * 0.175, 0.164 - i * 0.124, 0.017, 0.019],
        [d * (0.171 + i * 0.082), 0.116 + i * 0.162, 0.111 - i * 0.12, 0.034, 0.036],
        [d * (0.291 + i * 0.077), 0.171 + i * 0.157, -0.051 - i * 0.101, 0.032, 0.037],
        [d * (0.373 + i * 0.08), 0.297 + i * 0.162, -0.196 - i * 0.12, 0.003, 0.003],
    ]))
}

/** 尾根护片与后掠棘。 */
const tail: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const bone = ctx.pieceId.includes('bone')
    kit.shell(kit.main, [[[0, -0.005, -0.08, 0.212, 0.209], [0, -0.047, -0.26, 0.211, 0.193],
        [0, -0.094, -0.473, 0.166, 0.166]]])
    kit.shell(kit.accent, [0, 1, 2].map(i => [
        [0, 0.121 - i * 0.036, -0.127 - i * 0.145, 0.066, 0.056],
        [0, 0.211 - i * 0.043, -0.168 - i * 0.145, 0.034, 0.046],
        [0, (bone ? 0.339 : 0.273) - i * 0.046, -0.266 - i * 0.145, 0.004, 0.004],
    ]))
}

/** 龙护甲外观：低多边形锐角鳞甲 / 角冠 / 翼根甲 / 尾棘；骨甲套偏骨白长刃 */
export const createWyvernEquipmentAppearance = createCreatureEquipmentAppearance({
    armorMaterial: 'scale',
    armor: {head, torso, legs, wing, tail},
})
