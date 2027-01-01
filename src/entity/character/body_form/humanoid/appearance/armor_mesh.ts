import {LANDMARKS as L} from '../skeleton/v2/constants.ts'
import {batchArmor} from '../../common/armor_batch.ts'
import {Group, type Object3D, TorusGeometry, type MeshStandardMaterial} from 'three'
import {createBoxMaterial, drawRaceFaceCanvas, type BoxPartPalette} from '../../../../../render/box_parts.ts'
import {BONE_IVORY_COLOR, ELF_CLOTH_COLOR, ELF_GOLDEN_HAIR_COLOR, MODEL_BASE_HEIGHT, darkenColor} from '../../../../../render/constants.ts'
import {PRESET_PART_SIZES} from '../skeleton/skeleton.ts'
import {ARMOR_PAD, ARMOR_TOP_OVERLAP, HAND_HEIGHT_RATIO, SKELETON_RIB_SECTIONS, armorThicknessOf} from '../state/constants.ts'
import {createMeshBuilder, type MeshBuilder} from '../../../../common/render/mesh_builder.ts'
import type {ArmorBodyPart, ArmorMeshConfig, ArmorMeshId, LimbMeshConfig, LimbRace} from '../../../../../character/equipment/mesh_config.ts'
import type {CharacterMaterialId} from '../../../../../render/character_materials.ts'

export type {
    ArmorBodyPart,
    ArmorMeshConfig,
    ArmorMeshId,
    LimbMeshConfig,
    LimbRace,
} from '../../../../../character/equipment/mesh_config.ts'
export {ARMOR_BODY_PARTS, ARMOR_MESH_IDS, LIMB_RACES} from '../../../../../character/equipment/mesh_config.ts'

/** 身体部位 → 承载该部位基础模型的关节 id（与 assembleCharacterAppearance 的挂载目标一致） */
export const ARMOR_BODY_PART_JOINTS: Readonly<Record<ArmorBodyPart, string>> = {
    head: 'head', torso: 'chest',
    rightUpperArm: 'rightArmShoulder', rightForearm: 'rightArmElbow', rightHand: 'rightHandPivot',
    leftUpperArm: 'leftArmShoulder', leftForearm: 'leftArmElbow', leftHand: 'leftHandPivot',
    rightThigh: 'rightLegHip', rightShin: 'rightLegKnee',
    leftThigh: 'leftLegHip', leftShin: 'leftLegKnee',
}

/** 肢体外观保留被封闭头盔遮挡的外饰引用。 */
export interface LimbMeshResult extends ArmorMeshResult {
    readonly helmetCovered?: readonly Object3D[]
}

/** 护甲部件构建结果：group 挂到目标关节，cleanup 释放几何与材质 */
export interface ArmorMeshResult {
    readonly group: Group
    readonly cleanup: () => void
}

const s = PRESET_PART_SIZES

/** 关节基准部件（与 assembleCharacterAppearance 同构）：尺寸 + 部件中心相对关节的 Y 偏移 */
interface ArmorJointBase {
    readonly w: number
    readonly h: number
    readonly d: number
    readonly centerY: number
}

const handH = s.forearmH * HAND_HEIGHT_RATIO

const ARMOR_JOINT_BASES: Readonly<Record<string, ArmorJointBase>> = {
    head: {w: s.headW, h: s.headH, d: s.headW, centerY: s.crownOffset - s.headH / 2},
    chest: {w: s.bodyW, h: s.bodyH, d: s.bodyD, centerY: s.bodyH / 2 - (L.chest - L.hip) * MODEL_BASE_HEIGHT},
    rightArmShoulder: {w: s.armW, h: s.upperArmH, d: s.armD, centerY: -s.upperArmH / 2},
    leftArmShoulder: {w: s.armW, h: s.upperArmH, d: s.armD, centerY: -s.upperArmH / 2},
    rightArmElbow: {w: s.armW * 0.8, h: s.forearmH, d: s.armD * 0.8, centerY: -s.forearmH / 2},
    leftArmElbow: {w: s.armW * 0.8, h: s.forearmH, d: s.armD * 0.8, centerY: -s.forearmH / 2},
    rightHandPivot: {w: s.armW * 0.7, h: handH, d: s.armD * 0.7, centerY: 0},
    leftHandPivot: {w: s.armW * 0.7, h: handH, d: s.armD * 0.7, centerY: 0},
    rightLegHip: {w: s.legW, h: s.thighH, d: s.legD, centerY: -s.thighH / 2},
    leftLegHip: {w: s.legW, h: s.thighH, d: s.legD, centerY: -s.thighH / 2},
    rightLegKnee: {w: s.legW * 0.85, h: s.shinH, d: s.legD * 0.85, centerY: -s.shinH / 2},
    leftLegKnee: {w: s.legW * 0.85, h: s.shinH, d: s.legD * 0.85, centerY: -s.shinH / 2},
    rightFoot: {w: s.legW * 0.85, h: s.shinH * 0.3, d: s.legD * 0.85, centerY: 0},
    leftFoot: {w: s.legW * 0.85, h: s.shinH * 0.3, d: s.legD * 0.85, centerY: 0},
}

/** 生成器参数：关节基准部件尺寸 + 已解析的调色（accentColor 缺省时回退主色暗化）+ 材质库 id */
interface ArmorGenParams {
    readonly jointId: string
    readonly base: ArmorJointBase
    readonly color: number
    readonly accentColor: number
    /** 材质库 id（已解析：配置显式声明，否则按形状推导） */
    readonly material: CharacterMaterialId
}

/** 单个护甲形状生成器：以共享 builder 拼装部件（独立实现，参照 weapon_mesh 的 gen 模式） */
type ArmorGen = (b: MeshBuilder, p: ArmorGenParams) => void

/** 关节白名单 + 生成器：白名单缺省 = 槽位声明的全部关节 */
interface ArmorShape {
    readonly joints?: readonly string[]
    readonly gen: ArmorGen
}

/** 肢体部件外扩：身体部件尺寸 × 乘数 + 2 × ARMOR_PAD（供种族肢体使用） */
const padded = (size: number): number => size + ARMOR_PAD * 2

/** 各形状缺省材质（可在配方中显式覆盖） */
const ARMOR_SHAPE_MATERIAL: Readonly<Record<ArmorMeshId, CharacterMaterialId>> = {    cap: 'cloth',
    helmet: 'metal',
    hood: 'cloth',
    vest: 'cloth',
    plate: 'metal',
    robe: 'cloth',
    bracer: 'metal',
    greaves: 'metal',
    legwrap: 'cloth',
    boots: 'leather',
}

// ── 各护甲形状生成器（方块造型 + 统一材质库；宽/深 = 身体部件尺寸 × 材质厚度系数） ──

/* 布帽：下沿落在头顶（过眼线之上、与头顶非共面）的方形帽身 + 方锥帽顶 + 帽檐 */
const genCap: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const hh = p.base.h
    const bottomY = p.base.centerY - hh / 2
    const capH = hh * 0.5
    const y = bottomY + hh * 0.85 + capH / 2
    const m = b.materialById(p.material, p.color)
    const a = b.materialById(p.material, p.accentColor)
    b.add(b.frustum(w * 0.84, w, capH, d / w), m, 0, y, 0)
    b.add(b.frustum(w * 0.6, w * 0.84, hh * 0.14, d / w), m, 0, y + capH * 0.5, 0)
    b.add(b.frustum(w * 1.02, w * 1.08, hh * 0.12, d / w), a, 0, bottomY + hh * 0.86, 0)
}

/* 前方眉檐和护颊间保留眼缝，后壳只覆盖后脑。 */
const genHelmet: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const h = p.base.h
    const bottomY = p.base.centerY - h / 2
    const shell = b.materialById(p.material, p.color)
    const trim = b.materialById(p.material, p.accentColor)
    b.add(b.facet('helmet', w, h * 0.46, d), shell, 0, bottomY + h * 0.88, 0)
    b.add(b.box(w, h * 0.08, d), trim, 0, bottomY + h * 0.698, 0)
    b.add(b.box(w * 0.95, h * 0.7, d * 0.45), shell, 0, bottomY + h * 0.45, -d * 0.29)
    for (const side of [-1, 1]) {
        b.add(b.box(w * 0.19, h * 0.72, d * 0.72), shell, side * w * 0.418, bottomY + h * 0.4, d * 0.115)
    }
    b.add(b.box(w * 0.96, h * 0.4, d * 0.23), shell, 0, bottomY + h * 0.243, d * 0.435)
    b.add(b.box(w * 0.09, h * 0.54, d * 0.13), trim, 0, bottomY + h * 0.508, d * 0.492)
}

/* 兜帽前方留出面部，帽冠向后折，侧襟落到领口。 */
const genHood: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const hh = p.base.h
    const bottomY = p.base.centerY - hh / 2
    const h = hh * 1.1
    const y = bottomY + hh + ARMOR_TOP_OVERLAP - h / 2
    const m = b.materialById(p.material, p.color)
    const a = b.materialById(p.material, p.accentColor)
    b.add(b.facet('hood', w * 1.14, h * 0.63, d * 1.12), m, 0, y + h * 0.48, 0)
    b.add(b.facet('drape', w * 1.12, h * 0.96, d * 0.52), m, 0, y, -d * 0.34)
    for (const side of [-1, 1]) {
        b.add(b.facet('drape', w * 0.26, h * 0.84, d * 0.86), m, side * w * 0.45, y - h * 0.06, 0, 0, 0, side * 0.09)
        b.add(b.facet('drape', w * 0.09, h * 0.79, d * 0.12), a, side * w * 0.42, y - h * 0.05, d * 0.42, 0, 0, side * 0.13)
    }
}

/* 布衣 / 皮甲：贴身等宽薄衣身（宽 = 体宽 × 材质厚度），顶缘高出肩部 ≥ 1 单位 */
const genVest: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const h = p.base.h * 1.1
    const bottomY = p.base.centerY - p.base.h / 2
    const y = bottomY + p.base.h + ARMOR_TOP_OVERLAP - h / 2
    const m = b.materialById(p.material, p.color)
    b.add(b.facet('cuirass', w, h, p.base.d * t), m, 0, y - h * 0.07, 0)
}

/* 铁、鳞与石胸甲共用收腰胸板，裙甲在装配时按关节补齐。 */
const genPlate: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const h = p.base.h * 1.03
    const bottomY = p.base.centerY - p.base.h / 2
    const y = bottomY + p.base.h + ARMOR_TOP_OVERLAP - h / 2
    const m = b.materialById(p.material, p.color)
    const a = b.materialById(p.material, p.accentColor)
    b.add(b.facet('cuirass', w, h, d), m, 0, y - h * 0.07, 0)
    b.add(b.box(w * 0.16, h * 0.68, d * 0.16), a, 0, y + h * 0.02, d * 0.44)
    b.add(b.box(w * 1.02, h * 0.12, d * 1.02), a, 0, y - h * 0.46, 0)
}

/* 法袍：收腰上衣与短披肩独立，双襟向两侧分开，后摆留出迈步空间。 */
const genRobe: ArmorGen = (b, p) => {
    const w = p.base.w * armorThicknessOf(p.material)
    const d = p.base.d * armorThicknessOf(p.material)
    const bottomY = p.base.centerY - p.base.h / 2
    const h = p.base.h + ARMOR_TOP_OVERLAP
    const cloth = b.materialById(p.material, p.color)
    const trim = b.materialById(p.material, p.accentColor)
    const gold = b.materialById('gold')
    b.add(b.facet('robe', w, h, d), cloth, 0, bottomY + h / 2, 0)
    b.add(b.facet('drape', w * 1.22, h * 0.28, d * 1.21), trim, 0, bottomY + h * 0.89, 0)
    b.add(b.facet('plate', w * 0.9, h * 0.12, d * 0.98), trim, 0, bottomY + h * 0.25, 0)
    b.add(b.facet('gem', w * 0.19, h * 0.12, d * 0.14), gold, 0, bottomY + h * 0.25, d * 0.49)
    b.add(b.facet('drape', w * 1.1, h * 0.94, d * 0.23), trim, 0, bottomY - h * 0.24, -d * 0.45, 0.13)
    for (const side of [-1, 1]) {
        b.add(b.facet('drape', w * 0.54, h * 0.87, d * 0.31), cloth, side * w * 0.31, bottomY - h * 0.21, d * 0.43, -0.14, 0, side * 0.2)
        b.add(b.box(w * 0.04, h * 0.85, d * 0.06), gold, side * w * 0.12, bottomY - h * 0.21, d * 0.58, -0.14, 0, side * 0.2)
        b.add(b.box(w * 0.065, h * 0.36, d * 0.06), gold, side * w * 0.13, bottomY + h * 0.89, d * 0.56, 0, 0, -side * 0.59)
    }
    b.add(b.facet('gem', w * 0.14, h * 0.16, d * 0.2), b.materialById('gem'), 0, bottomY + h * 0.74, d * 0.61)
}

/** 肩甲、前臂、手背分别挂载，腕口收紧后留出握柄空间。 */
const genBracer: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const h = p.base.h
    const shell = b.materialById(p.material, p.color)
    const trim = b.materialById(p.material, p.accentColor)
    if (p.jointId.endsWith('Shoulder')) {
        b.add(b.facet('pauldron', w * 1.32, h * 0.59, d * 1.32), shell, 0, -h * 0.145, 0)
        b.add(b.facet('plate', w * 1.35, h * 0.095, d * 1.35), trim, 0, -h * 0.34, 0)
        b.add(b.facet('upper', w, h * 0.62, d), shell, 0, -h * 0.63, 0)
    } else if (p.jointId.endsWith('HandPivot')) {
        b.add(b.facet('hand', w, h, d), shell, 0, -h / 2, 0)
        b.add(b.facet('plate', w * 0.8, h * 0.46, d * 0.23), trim, 0, -h * 0.44, d * 0.46)
    } else {
        b.add(b.facet('forearm', w, h, d), shell, 0, -h / 2, 0)
        b.add(b.facet('muscle', w * 1.07, h * 0.39, d * 1.08), trim, 0, 0, 0)
        b.add(b.facet('plate', w * 0.92, h * 0.15, d * 0.98), trim, 0, -h * 0.91, 0)
    }
}

/** 护腿由大腿甲、膝盖与胫甲组成，膝甲随小腿转动。 */
const genGreaves: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const h = p.base.h
    const shell = b.materialById(p.material, p.color)
    const trim = b.materialById(p.material, p.accentColor)
    if (p.jointId.endsWith('Hip')) {
        b.add(b.facet('upper', w * 0.97, h * 0.94, d * 1.1), shell, 0, -h * 0.49, 0)
        b.add(b.facet('plate', w * 0.83, h * 0.09, d * 0.94), trim, 0, -h * 0.83, 0)
    } else {
        b.add(b.facet('shin', w, h, d), shell, 0, -h / 2, 0)
        b.add(b.facet('muscle', w * 1.02, h * 0.37, d * 0.62), trim, 0, -h * 0.03, d * 0.32)
        b.add(b.facet('plate', w * 0.38, h * 0.59, d * 0.24), trim, 0, -h * 0.45, d * 0.42)
    }
}

const genLegwrap: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const h = p.base.h
    const thigh = p.jointId.endsWith('Hip')
    b.add(b.facet(thigh ? 'thigh' : 'shin', w, h, d), b.materialById(p.material, p.color), 0, -h / 2, 0)
    b.add(b.facet('plate', w * 0.94, h * 0.11, d * 1.04), b.materialById(p.material, p.accentColor), 0, -h * 0.67, 0)
}

/** 靴筒跟随小腿，靴底与包头跟随脚掌。踝部留出转动重叠。 */
const genBoots: ArmorGen = (b, p) => {
    const t = armorThicknessOf(p.material)
    const w = p.base.w * t
    const d = p.base.d * t
    const m = b.materialById(p.material, p.color)
    const a = b.materialById(p.material, p.accentColor)
    if (p.jointId.endsWith('Foot')) {
        const h = p.base.h * 0.78
        b.add(b.frustum(w, w, h, d / w), m, 0, h / 2, 0)
        b.add(b.frustum(w * 0.68, w * 0.9, h * 0.72, 0.6), a, 0, h * 0.36, p.base.d * 0.5)
        return
    }
    const h = p.base.h * 0.86
    b.add(b.frustum(w, w, h, d / w), m, 0, -h / 2, 0)
    b.add(b.box(w * 0.9, h * 0.14, d * 0.5), a, 0, -h * 0.43, d * 0.34)
}

const legJoints = ['leftLegHip', 'leftLegKnee', 'rightLegHip', 'rightLegKnee']

// ── 形状注册表 ──

const ARMOR_SHAPES: Readonly<Record<ArmorMeshId, ArmorShape>> = {
    cap: {gen: genCap},
    helmet: {gen: genHelmet},
    hood: {gen: genHood},
    vest: {gen: genVest},
    plate: {gen: genPlate},
    robe: {gen: genRobe},
    bracer: {gen: genBracer},
    greaves: {joints: legJoints, gen: genGreaves},
    legwrap: {joints: legJoints, gen: genLegwrap},
    boots: {joints: ['leftLegKnee', 'rightLegKnee', 'leftFoot', 'rightFoot'], gen: genBoots},
}

/** 空结果（未知关节 / 关节不在白名单）：骨架被编辑后安全跳过，不抛错 */
const emptyResult = (): ArmorMeshResult => ({group: new Group(), cleanup: () => {}})

/**
 * 按配方 + 挂载关节构建护甲部件：关节决定基准身体部件尺寸（`PRESET_PART_SIZES`），
 * 每个形状由独立 `gen` 构造函数以共享 `mesh_builder` 拼装，尺寸统一外扩 `ARMOR_PAD`。
 * 护甲件是纯视觉子节点：不生成碰撞体、不参与受击箱 / 视线 / 导航判定。
 */
export const createArmorMesh = (config: ArmorMeshConfig, jointId: string): ArmorMeshResult => {
    const base = ARMOR_JOINT_BASES[jointId]
    if (base === undefined) return emptyResult()
    const shape = ARMOR_SHAPES[config.id]
    if (shape.joints !== undefined && !shape.joints.includes(jointId)) return emptyResult()

    const builder = createMeshBuilder('faceted')
    shape.gen(builder, {
        jointId,
        base,
        color: config.color,
        accentColor: config.accentColor ?? darkenColor(config.color, 0.7),
        material: config.material ?? ARMOR_SHAPE_MATERIAL[config.id],
    })
    if (jointId === 'chest' && (config.id === 'plate' || config.id === 'vest')) {
        const metal = config.material ?? ARMOR_SHAPE_MATERIAL[config.id]
        const skirt = builder.materialById(metal, config.color)
        const edging = builder.materialById(metal, config.accentColor ?? darkenColor(config.color, 0.7))
        const {w, h, d} = base
        const bottomY = base.centerY - h / 2
        for (const side of [-1, 1]) {
            builder.add(builder.facet('drape', w * 0.61, h * 0.28, d * 0.23), skirt, side * w * 0.268, bottomY + h * 0.018, d * 0.57, -0.32, 0, side * 0.14)
            builder.add(builder.facet('drape', w * 0.2, h * 0.29, d * 1.01), skirt, side * w * 0.508, bottomY + h * 0.014, 0, 0, 0, side * 0.24)
        }
        builder.add(builder.facet('drape', w * 1.11, h * 0.31, d * 0.24), skirt, 0, bottomY + h * 0.01, -d * 0.55, 0.24)
        builder.add(builder.box(w * 1.07, h * 0.093, d * 1.19), edging, 0, bottomY + h * 0.126, 0)
    }
    batchArmor(builder, builder.group.children)
    return {group: builder.group, cleanup: builder.dispose}
}

// ── 肢体组件（种族肢体：复用护甲外观机制，默认顶替对应人类肢体） ──

/** 肢体区域（由挂载关节推导：头部 / 手臂 / 手 / 身体 / 腿部 / 足） */
type LimbRegion = 'head' | 'arm' | 'hand' | 'body' | 'leg' | 'foot'

/** 关节 → 肢体区域（挂载关节与 ARMOR_BODY_PART_JOINTS 一致） */
const LIMB_JOINT_REGION: Readonly<Record<string, LimbRegion>> = {
    head: 'head',
    chest: 'body',
    rightArmShoulder: 'arm', rightArmElbow: 'arm',
    leftArmShoulder: 'arm', leftArmElbow: 'arm',
    rightHandPivot: 'hand', leftHandPivot: 'hand',
    rightLegHip: 'leg', rightLegKnee: 'leg',
    leftLegHip: 'leg', leftLegKnee: 'leg',
    rightFoot: 'foot', leftFoot: 'foot',
}

/** 各肢体的种族粗壮系数：骷髅瘦削、兽人魁梧、精灵修长（导出供测试校验横向尺寸序） */
export const RACE_BULK: Readonly<Record<LimbRace, number>> = {
    skeleton: 0.64,
    orc: 1.18,
    elf: 0.82,
}

/** 肢体与护甲共用横截面参数，保留关节长度与中心。 */
const limbDimensions = (jointId: string, race: LimbRace): ArmorJointBase | undefined => {
    const base = ARMOR_JOINT_BASES[jointId]
    if (base === undefined) return undefined
    if (race === 'elf') {
        const scale = LIMB_JOINT_REGION[jointId] === 'head' ? 0.97 : RACE_BULK.elf
        return {...base, w: base.w * scale, d: base.d * scale}
    }
    const bulk = RACE_BULK[race]
    return {...base, w: padded(base.w * bulk), d: padded(base.d * bulk)}
}

export const armorFit = (jointId: string, race: LimbRace): {x: number, z: number} => {
    const base = ARMOR_JOINT_BASES[jointId]
    const size = limbDimensions(jointId, race)
    if (base === undefined || size === undefined) return {x: 1, z: 1}
    return {x: size.w / base.w, z: size.d / base.d}
}

/** 各种族缺省材质库 id（骷髅骨 / 兽人 & 精灵肤） */
const LIMB_RACE_MATERIAL: Readonly<Record<LimbRace, CharacterMaterialId>> = {
    skeleton: 'bone',
    orc: 'skin',
    elf: 'skin',
}

/** 肢体生成器参数：关节基准尺寸 + 种族 + 已解析配色（阵营色 / 发色来自调色板） */
interface LimbGenParams {
    readonly profile: 'hand' | 'forearm' | 'shoulder' | 'thigh' | 'shin'
    readonly base: ArmorJointBase
    readonly race: LimbRace
    readonly color: number
    readonly accentColor: number
    /** 材质库 id（按种族推导） */
    readonly material: CharacterMaterialId
    /** 阵营色（= `factionColorOf(faction)` = `SELECT_PALETTE(faction).bodyColor`）：肢体上的披挂 / 束带随之重着色 */
    readonly factionColor: number
    /** 发色（SELECT_PALETTE 的 hairColor）：精灵头颅发色 */
    readonly hairColor: number
}

/** 肢体生成器：以共享 builder 拼装，阵营色从参数注入（换阵营时重建即可重着色） */
type LimbGen = (b: MeshBuilder, p: LimbGenParams) => void | readonly Object3D[]

/** 单个 gen 内按颜色缓存材质（避免同色重复创建） */
const materialCacheOf = (b: MeshBuilder, p: LimbGenParams): ((color: number) => MeshStandardMaterial) => {
    const cache = new Map<number, MeshStandardMaterial>()
    return (color: number): MeshStandardMaterial => {
        let m = cache.get(color)
        if (m === undefined) {
            m = b.materialById(p.material, color)
            cache.set(color, m)
        }
        return m
    }
}

/**
 * 带**种族脸部纹理**的头部主块：前面使用对应种族的脸（骷髅眼窝 / 兽人獠牙 / 精灵纹路），
 * 其余五面为 `baseColor` 的同风格明暗。面部材质与其 `map` 纹理都经 builder 登记：
 * `Material.dispose()` 不会释放 `map`，故纹理须单独 `trackTexture`，否则每次装配/换阵营都会泄漏一张 CanvasTexture。
 */
const addRaceFaceBox = (b: MeshBuilder, p: LimbGenParams, w: number, h: number, d: number, y: number): void => {
    const side = darkenColor(p.color, 0.82)
    const back = darkenColor(p.color, 0.62)
    const bottom = darkenColor(p.color, 0.6)
    const faceTexture = drawRaceFaceCanvas(p.race, {
        baseColor: p.color,
        faceColor: p.accentColor,
        accentColor: p.race === 'orc' ? BONE_IVORY_COLOR : p.hairColor,
    })
    const face = createBoxMaterial(p.color, faceTexture)
    /* 面部材质 + 其 map 纹理均交 builder 生命周期管理，dispose 时一并释放 */
    b.trackMaterial(face)
    b.trackTexture(faceTexture)
    const materials = [
        b.materialById(p.material, side), b.materialById(p.material, side), b.materialById(p.material, p.color),
        b.materialById(p.material, bottom), face, b.materialById(p.material, back),
    ]
    const mesh = b.add(b.facet('head', w, h, d), materials[0], 0, y, 0)
    /* add 只接收单材质；六面材质在此显式替换（与 createHeadBoxPart 面序一致） */
    mesh.material = materials
}

/* 种族头颅：带种族脸的主颅 + 阵营色额带 / 战纹 + 种族特征
 * 骷髅：头盖骨 + 独立下颌骨 + 内部镂空（眼窝 / 鼻腔 / 颞窝）+ 眉骨 + 眼窝红点；
 * 兽人：獠牙脸 + 宽颚 + 眉骨；精灵（日式）：金发 + 后掠尖耳 + 女性化柔美脸 */
const genLimbHead: LimbGen = (b, p) => {
    const w = p.base.w
    const h = p.base.h
    const d = p.base.d
    const y = p.base.centerY
    const m = materialCacheOf(b, p)
    if (p.race === 'skeleton') {
        // 颅顶、颧弓、鼻梁、上下颌围合，眼窝向内凹陷，由枕骨封闭后侧。
        const bone = m(p.color)
        b.add(b.facet('head', w * 0.91, h * 0.65, d * 0.45), bone, 0, y + h * 0.13, -d * 0.245)
        b.add(b.facet('plate', w * 0.74, h * 0.32, d * 0.07), m(darkenColor(p.color, 0.23)), 0, y + h * 0.072, -d * 0.055)
        b.add(b.facet('head', w, h * 0.4, d), bone, 0, y + h * 0.33, 0)
        b.add(b.box(w * 0.98, h * 0.096, d * 0.87), m(p.factionColor), 0, y + h * 0.31, 0)
        b.add(b.box(w * 0.13, h * 0.34, d * 0.27), bone, 0, y + h * 0.064, d * 0.31)
        for (const side of [-1, 1]) {
            b.add(b.box(w * 0.16, h * 0.41, d * 0.56), bone, side * w * 0.395, y + h * 0.046, 0)
            b.add(b.box(w * 0.13, h * 0.34, d * 0.17), bone, side * w * 0.32, y - h * 0.25, -d * 0.13)
        }
        b.add(b.box(w * 0.88, h * 0.127, d * 0.72), bone, 0, y - h * 0.118, d * 0.09)
        b.add(b.box(w * 0.75, h * 0.146, d * 0.694), bone, 0, y - h * 0.402, d * 0.084)
        for (const x of [-0.21, -0.07, 0.07, 0.21]) {
            b.add(b.box(w * 0.105, h * 0.063, d * 0.107), m(BONE_IVORY_COLOR), x * w, y - h * 0.196, d * 0.388)
        }
        return
    }
    addRaceFaceBox(b, p, w, h, d, y)
    if (p.race === 'orc') {
        /* 厚眉骨 + 宽颚 + 上翘獠牙（几何强化脸部纹理）+ 阵营色额带 */
        b.add(b.facet('orcJaw', w * 1.14, h * 0.38, d * 0.82), m(p.color), 0, y - h * 0.31, d * 0.16)
    }
    // 头盔覆盖的外饰单独记录，换装时保留眼缝下的脸和下颌。
    const start = b.group.children.length
    if (p.race === 'orc') {
        for (const side of [-1, 1]) {
            b.add(b.facet('plate', w * 0.43, h * 0.11, d * 0.18), m(p.accentColor), side * w * 0.2, y + h * 0.22, d * 0.43, 0, 0, side * 0.21)
            b.add(b.cone(w * 0.073, h * 0.31, 6), m(BONE_IVORY_COLOR), side * w * 0.27, y - h * 0.24, d * 0.55, 0.21, 0, -side * 0.21)
        }
        b.add(b.box(w * 1.03, h * 0.16, d * 1.03), m(p.factionColor), 0, y + h * 0.4, 0)
    } else {
        /* ── 日式精灵：金发 + 后掠尖耳 + 女性化柔美脸 ── */
        const hair = ELF_GOLDEN_HAIR_COLOR
        const earTilt = Math.PI / 2 - 0.3
        b.add(b.cone(w * 0.12, h * 0.6, 4), m(p.color), w * 0.54, y + h * 0.06, -d * 0.1, 0.62, 0, -earTilt)
        b.add(b.cone(w * 0.12, h * 0.6, 4), m(p.color), -w * 0.54, y + h * 0.06, -d * 0.1, 0.62, 0, earTilt)
        const locks = b.materialById('hair', hair)
        b.add(b.facet('head', w * 1.08, h * 0.51, d * 1.09), locks, 0, y + h * 0.3, -d * 0.03)
        b.add(b.facet('drape', w * 0.96, h * 0.94, d * 0.42), locks, 0, y - h * 0.06, -d * 0.4, 0.17)
        for (const side of [-1, 1]) {
            b.add(b.facet('upper', w * 0.18, h * 0.78, d * 0.29), locks, side * w * 0.43, y, d * 0.3, -0.09, 0, side * 0.08)
            b.add(b.facet('upper', w * 0.26, h * 0.34, d * 0.14), locks, side * w * 0.23, y + h * 0.34, d * 0.44, 0, 0, side * 0.76)
        }
        /* 头顶阵营宝石（颜色随阵营，替代四肢束带作为阵营标识） */
        b.add(b.sphere(w * 0.15, 10, 8), b.materialById('gem', p.factionColor), 0, y + h * 0.58, 0)
    }
    return b.group.children.slice(start)
}

/* 种族躯干
 * 骷髅：**空心胸腔** —— 脊柱 + 独立肋骨（低面柱条）+ 骨盆 + 锁骨，不建实心主躯；
 * 兽人：宽肩收腰与阵营腰带；精灵：连续衣身与细腰带 */
const genLimbBody: LimbGen = (b, p) => {
    const w = p.base.w
    const h = p.base.h
    const d = p.base.d
    const y = p.base.centerY
    const m = materialCacheOf(b, p)

    if (p.race === 'skeleton') {
        /* ── 空心胸腔：脊柱椎骨 + 肋骨笼（八边肋弓）+ 骨盆 + 锁骨 ── */
        const spineZ = -d * 0.32
        for (let i = 0; i < 6; i++) {
            b.add(b.sphere(w * 0.09, 6, 4), m(p.color), 0, y + h * 0.42 - i * h * 0.16, spineZ)
        }
        // 五层八边肋弓共用几何，沿腰线收窄，前后分别与胸骨和脊柱相接。
        const rib = new TorusGeometry(1, 0.12, 4, 8)
        b.trackGeometry(rib)
        for (const [level, width, depth] of SKELETON_RIB_SECTIONS) {
            const ring = b.add(rib, m(p.color), 0, h * level, 0, Math.PI / 2)
            ring.scale.set(w * width, d * depth, h * 0.18)
        }
        b.add(b.box(w * 0.12, h * 0.54, d * 0.14), m(p.color), 0, y + h * 0.11, d * 0.32)
        // 从胸骨上端斜向两侧肩关节，外端向后收，避开衣领切角。
        const span = w * 0.44
        const retreat = d * 0.24
        const clavicle = b.box(Math.hypot(span, retreat), h * 0.062, d * 0.12)
        for (const side of [-1, 1]) {
            b.add(clavicle, m(p.color), side * w * 0.25, (L.shoulder - L.chest) * MODEL_BASE_HEIGHT + h * 0.02, d * 0.2,
                0, side * Math.atan2(retreat, span))
        }
        b.add(b.box(w * 0.3, h * 0.16, d * 0.8), m(p.color), w * 0.26, y - h * 0.36, 0)
        b.add(b.box(w * 0.3, h * 0.16, d * 0.8), m(p.color), -w * 0.26, y - h * 0.36, 0)
        b.add(b.box(w * 0.56, h * 0.14, d * 0.2), m(p.color), 0, y - h * 0.4, spineZ)
        b.add(b.frustum(w * 1.02, w * 1.02, h * 0.1, d / w), m(p.factionColor), 0, y - h * 0.26, 0)
        return
    }

    if (p.race === 'orc') {
        // 连续倒三角胸背，肩峰收在胸甲轮廓内。
        b.add(b.facet('orcTorso', w, h, d), m(p.color), 0, y, 0)
        b.add(b.facet('plate', w * 0.9, h * 0.13, d), m(p.factionColor), 0, y - h * 0.23, 0)
        return
    }

    // 单一连续截面消除各层端盖和横缝。
    const cloth = b.materialById('cloth', ELF_CLOTH_COLOR)
    b.add(b.facet('elfTorso', w, h, d), cloth, 0, y, 0)
    b.add(b.facet('plate', w * 0.84, h * 0.075, d * 0.91), m(p.accentColor), 0, y - h * 0.18, 0)
}

/* 种族肢段（手臂 / 手 / 腿部）：主段 + 阵营色束带 + 种族特征
 * 骷髅：细骨干 + 两端骨节（关节略粗，体现骨节）；兽人：宽肢段与阵营束带；
 * 精灵：修长的连续肢段 */
const genLimbSegment: LimbGen = (b, p) => {
    const w = p.base.w
    const h = p.base.h
    const d = p.base.d
    const y = p.base.centerY
    const m = materialCacheOf(b, p)

    if (p.race === 'skeleton') {
        /* ── 细骨干（低面柱）+ 两端小球骨节 ── */
        b.add(b.cylinder(w * 0.2, w * 0.2, h * 0.86, 6), m(p.color), 0, y, 0)
        b.add(b.sphere(w * 0.34, 6, 4), m(p.color), 0, y + h * 0.45, 0)
        b.add(b.sphere(w * 0.34, 6, 4), m(p.color), 0, y - h * 0.45, 0)
    } else if (p.race === 'orc') {
        b.add(b.facet(p.profile, w, h, d), m(p.color), 0, y, 0)
        b.add(b.facet('plate', w * 0.88, h * 0.12, d * 0.91), m(p.factionColor), 0, y - h * 0.34, 0)
    } else {
        b.add(b.facet(p.profile, w, h, d), m(p.color), 0, y, 0)
    }
}

/* 种族足部：骷髅紧凑骨足 / 兽人紧凑厚足 + 短爪；精灵无足部 */
const genLimbFoot: LimbGen = (b, p) => {
    if (p.race === 'elf') return
    /* 仅比腿（小腿）宽 1.05，且不向前延展太多 */
    const w = p.base.w * 1.05
    const h = p.base.h
    const d = p.base.d * 1.05
    const y = p.base.centerY
    const m = materialCacheOf(b, p)

    if (p.race === 'skeleton') {
        b.add(b.box(w, h, d), m(p.color), 0, y, 0)
        b.add(b.sphere(w * 0.22, 6, 4), m(p.color), 0, y - h * 0.1, d * 0.45)
    } else {
        b.add(b.ellipsoid(w * 0.58, h * 0.5, d * 0.58, 10, 8), m(p.color), 0, y, 0)
        b.add(b.cone(w * 0.1, d * 0.24, 6), m(BONE_IVORY_COLOR), -w * 0.2, y - h * 0.14, d * 0.5, 1.75, 0, 0)
        b.add(b.cone(w * 0.1, d * 0.24, 6), m(BONE_IVORY_COLOR), 0, y - h * 0.14, d * 0.52, 1.75, 0, 0)
        b.add(b.cone(w * 0.1, d * 0.24, 6), m(BONE_IVORY_COLOR), w * 0.2, y - h * 0.14, d * 0.5, 1.75, 0, 0)
    }
}

const LIMB_REGION_GENS: Readonly<Record<LimbRegion, LimbGen>> = {
    head: genLimbHead,
    body: genLimbBody,
    arm: genLimbSegment,
    hand: genLimbSegment,
    leg: genLimbSegment,
    foot: genLimbFoot,
}

/**
 * 按肢体配方 + 挂载关节 + 阵营调色板构建种族肢体部件：
 * 关节决定区域与基准尺寸（复用护甲关节基座的 `PRESET_PART_SIZES`），
 * 种族基色来自配方，披挂 / 束带 / 发色取自调色板（换阵营重建即可重着色）。
 * 与护甲件同为**纯视觉子节点**：不生成碰撞体、不参与受击箱 / 视线 / 导航。
 */
export const createLimbMesh = (config: LimbMeshConfig, jointId: string, palette: BoxPartPalette): LimbMeshResult => {
    const race = config.race ?? 'orc'
    const base = limbDimensions(jointId, race)
    const region = LIMB_JOINT_REGION[jointId]
    if (base === undefined || region === undefined) return emptyResult()

    const builder = createMeshBuilder('faceted')
    const helmetCovered = LIMB_REGION_GENS[region](builder, {
        base,
        race,
        profile: region === 'hand' ? 'hand' : jointId.endsWith('Elbow') ? 'forearm' : jointId.endsWith('Knee') ? 'shin' : region === 'leg' ? 'thigh' : 'shoulder',
        color: config.color,
        accentColor: config.accentColor ?? darkenColor(config.color, 0.7),
        material: LIMB_RACE_MATERIAL[race],
        /* 阵营色：`palette.bodyColor` 即 `factionColorOf(faction)`（SELECT_PALETTE 唯一映射），与人类身体同源 */
        factionColor: palette.bodyColor,
        hairColor: palette.hairColor,
    })
    return {group: builder.group, cleanup: builder.dispose, helmetCovered: helmetCovered || undefined}
}
