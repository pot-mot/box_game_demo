import type {CreatureArmorSlotBuild} from '../../common/creature_runtime/equipment.ts'
import {createCreatureEquipmentAppearance} from '../../common/creature_runtime/equipment.ts'
import {createCreatureArmorKit} from '../../common/creature_runtime/armor_kit.ts'

const kitOf = (ctx: Parameters<CreatureArmorSlotBuild>[0]) =>
    createCreatureArmorKit(ctx.builder, ctx.joint, ctx.material, ctx.color, ctx.accentColor)

/** 马首面甲：沿口鼻纵轴的分片面甲 + 眉脊 + 颊甲；铁甲套附加额前尖冠 */
const head: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const leather = ctx.pieceId.includes('leather')
    kit.plate(kit.main, 0.18, 0.38, 0.05, 0, 0.112, 0.254, Math.PI / 2 + 0.325, 0, 0, 0.55)
    kit.box(kit.accent, 0.34, 0.06, 0.12, 0, 0.15, 0.10, 0.15, 0, 0)
    kit.box(kit.accent, 0.038, 0.088, 0.18, -0.139, -0.028, 0.103, 0, 0, 0.08)
    kit.box(kit.accent, 0.038, 0.088, 0.18, 0.139, -0.028, 0.103, 0, 0, -0.08)
    if (leather) {
        kit.box(kit.accent, 0.24, 0.035, 0.26, 0, 0.01, 0.22, 0.08, 0, 0)
        kit.box(kit.accent, 0.19, 0.032, 0.24, 0, -0.02, 0.40, 0.06, 0, 0)
    } else {
        kit.spike(kit.accent, 0.04, 0.18, 0, 0.20, 0.06, 0.50, 0, 0, 5)
        kit.box(kit.accent, 0.045, 0.18, 0.06, 0, 0.17, 0.13, 0.25, 0, 0)
    }
}

/** 马身具装：前胸 / 中段 / 后臀三片具装 + 背脊 + 侧裙甲；铁甲套附加肩甲尖刺 */
const torso: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const leather = ctx.pieceId.includes('leather')
    // 胸、腰、臀依躯干截面搭接，脊板嵌入背甲。
    for (const [z, front, back, length] of [[0.219, 0.36, 0.328, 0.342], [-0.115, 0.326, 0.324, 0.35], [-0.475, 0.335, 0.316, 0.389]]) {
        kit.builder.add(kit.builder.tube(front, back, length, 12, 1.12), kit.main, 0, 0, z, Math.PI / 2, 0, 0, kit.joint)
    }
    kit.box(kit.accent, 0.095, 0.046, 0.79, 0, 0.36, -0.206)
    for (const side of [-1, 1]) {
        kit.plate(kit.accent, 0.056, 0.215, 0.43, side * 0.322, -0.046, -0.12, 0, 0, 0, 1.08)
    }
    // 以独立胸带包住颈根下沿，给前腿前摆留出空间。
    kit.builder.add(kit.builder.tube(0.265, 0.342, 0.14, 12, 0.86), kit.main, 0, 0.124, 0.419, Math.PI / 2, 0, 0, kit.joint)
    kit.box(kit.accent, 0.076, 0.18, 0.055, 0, 0.085, 0.487)
    if (!leather) {
        kit.spike(kit.accent, 0.045, 0.20, -0.313, 0.19, 0.33, 0, 0, 0.65, 4)
        kit.spike(kit.accent, 0.045, 0.20, 0.313, 0.19, 0.33, 0, 0, -0.65, 4)
    } else {
        kit.box(kit.accent, 0.60, 0.035, 0.05, 0, -0.06, 0.30)
        kit.box(kit.accent, 0.56, 0.035, 0.05, 0, -0.08, -0.28)
    }
}

/** 马腿铁甲：上 / 下两段长护板 + 束带 + 膝前尖刺 */
const legs: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    const rear = ctx.jointId.startsWith('r')
    if (ctx.jointId.endsWith('Knee')) {
        const angle = rear ? 0.36 : -0.04
        kit.cuff(kit.main, 0.094, 0.066, 0.19, -0.087, rear ? -0.037 : 0, angle)
        kit.cuff(kit.accent, 0.078, 0.075, 0.028, -0.155, rear ? -0.064 : 0, angle)
        return
    }
    kit.cuff(kit.main, 0.15, 0.096, 0.19, -0.22, rear ? 0.008 : -0.032, rear ? -0.38 : 0.19)
    kit.cuff(kit.accent, 0.11, 0.105, 0.034, -0.302, rear ? 0.04 : -0.016)
    kit.spike(kit.accent, 0.035, 0.11, 0, -0.3, rear ? 0.17 : 0.112, Math.PI / 2, 0, 0, 5)
}

/** 马蹄铁护甲：蹄壳 + 前缘踏刃 + 蹄缘束带 */
const hooves: CreatureArmorSlotBuild = ctx => {
    const kit = kitOf(ctx)
    kit.plate(kit.main, 0.22, 0.12, 0.26, 0, 0.06, 0.02, 0, 0, 0, 0.86)
    kit.box(kit.accent, 0.19, 0.04, 0.20, 0, 0.025, 0.10)
    kit.spike(kit.accent, 0.03, 0.11, 0, 0.05, 0.17, Math.PI / 2, 0, 0, 4)
    kit.box(kit.accent, 0.21, 0.028, 0.24, 0, 0.115, 0.02)
}

/** 马护甲外观：金属面甲 / 三片式具装 / 长腿甲 / 蹄铁；皮革套偏束带与软甲 */
export const createHorseEquipmentAppearance = createCreatureEquipmentAppearance({
    armorMaterial: 'metal',
    armor: {head, torso, legs, hooves},
})
