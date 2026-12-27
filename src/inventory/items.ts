import type {DescribedItemId} from '../i18n/locales/item_descriptions.ts'
import {FLASK_HEALING, FLASK_STACK_LIMIT, STANDARD_STACK_LIMIT} from './constants.ts'
import type {ItemEquipKind} from './types.ts'
import type {BoxPresetId} from '../types/boxPreset.ts'
import type {AreaPresetId} from '../types/areaPreset.ts'
import {defaultLocaleText, translate, type StringLocaleKey} from '../i18n/index.ts'
import type {IconName} from '../ui/icons/sprite.ts'
import {CREATURE_LIMB_SETS, creatureLimbText, creatureLimbPresetId} from '../character/armor/creature_limbs.ts'

export const ITEM_CATEGORIES = ['weapon', 'armor', 'limb', 'breath', 'block', 'consumable', 'material', 'key'] as const
export type ItemCategory = typeof ITEM_CATEGORIES[number]

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, StringLocaleKey> = {
    weapon: 'item_category.weapon',
    armor: 'item_category.armor',
    limb: 'item_category.limb',
    breath: 'item_category.breath',
    block: 'item_category.block',
    consumable: 'item_category.consumable',
    material: 'item_category.material',
    key: 'item_category.key',
}

/**
 * 物品定义：`shape` 为俄罗斯方块形状（每行一个字符串，`#` 为占格；行数 = 高度，最长行 = 宽度）。
 * `weaponId` / `armorId` 指向既有武器模型 / 护甲预设，实现背包装备；
 * `blockType` 为放置时生成的实体类型（箱子恒为 `box`，区域为 `area`），`boxPreset` 为箱子特性预设，
 * `areaPreset` 为区域材质 + 场预设。
 */
export interface ItemDef {
    readonly id: string
    readonly name: string
    readonly category: ItemCategory
    /** 背包 / 图鉴呈现用图标（`ui/icons` sprite 中的图标名，逐物品专属） */
    readonly icon: IconName
    readonly shape: readonly string[]
    readonly maxStack: number
    readonly weaponId?: string
    readonly armorId?: string
    readonly limbId?: string
    readonly breathModuleId?: string
    /** 装备类别（武器 / 护甲 / 肢体；非装备物品缺省） */
    readonly equipKind?: ItemEquipKind
    /** 允许装备的体形 id（缺省 = 由装备目录判定） */
    readonly equipBodyFormId?: string
    /** 装备部位 id（护甲 / 肢体；武器由武器配置声明） */
    readonly equipSlot?: string
    /** 方块物品放置时生成的实体类型（`box` / `area`；仅 `block` 类别） */
    readonly blockType?: string
    /** 箱子特性预设（仅 `blockType === 'box'` 的方块物品） */
    readonly boxPreset?: BoxPresetId
    /** 区域材质 + 场预设（仅 `blockType === 'area'` 的方块物品） */
    readonly areaPreset?: AreaPresetId
    readonly flaskSize?: keyof typeof FLASK_HEALING
    readonly restoreHealth?: number
    readonly legacyShape?: readonly string[]
    readonly description: string
    /** 可选：名称文案键（优先于数据 `name`） */
    readonly nameKey?: StringLocaleKey
    /** 可选：描述文案键，优先于数据 `description` */
    readonly descriptionKey?: StringLocaleKey
}

/** 目录默认单件，只有普通材料、标准方块和消耗品可显式声明堆叠上限。 */
type ItemSpec = Omit<ItemDef, 'category' | 'maxStack' | 'name' | 'nameKey' | 'description' | 'descriptionKey'> & (
    | {readonly id: DescribedItemId}
    | Pick<Required<ItemDef>, 'name' | 'nameKey' | 'description' | 'descriptionKey'>
) & (
    | {readonly category: 'material' | 'block'; readonly maxStack?: typeof STANDARD_STACK_LIMIT}
    | {readonly category: 'consumable'; readonly maxStack?: number}
    | {readonly category: Exclude<ItemCategory, 'material' | 'block' | 'consumable'>; readonly maxStack?: never}
)

const weapon = (id: DescribedItemId, shape: readonly string[], weaponId: string, icon: IconName, slot = 'main_hand'): ItemSpec => ({
    id,
    category: 'weapon',
    icon,
    shape,
    weaponId,
    ...(weaponId === 'throwing_axe' ? {legacyShape: ['##', '##']} : {}),
    equipKind: 'weapon',
    equipSlot: slot,
})

const armor = (id: DescribedItemId, shape: readonly string[], armorId: string, slot: string, icon: IconName): ItemSpec => ({
    id,
    category: 'armor',
    icon,
    shape,
    armorId,
    equipKind: 'armor',
    equipSlot: slot,
})

const limb = (id: DescribedItemId, shape: readonly string[], limbId: string, slot: string, icon: IconName, bodyFormId: string): ItemSpec => ({
    id,
    category: 'limb',
    icon,
    shape,
    limbId,
    ...(shape.length > 1 ? {legacyShape: ['#']} : {}),
    equipKind: 'limb',
    equipSlot: slot,
    equipBodyFormId: bodyFormId,
})

const breath = (
    id: DescribedItemId,
    shape: readonly string[],
    breathModuleId: string,
    icon: IconName,
): ItemSpec => ({
    id,
    category: 'breath',
    icon,
    shape,
    breathModuleId,
    equipKind: 'weapon',
    equipSlot: 'breath',
    equipBodyFormId: 'wyvern',
})

const block = (
    id: DescribedItemId,
    shape: readonly string[],
    blockType: string,
    icon: IconName,
    preset?: {readonly box?: BoxPresetId; readonly area?: AreaPresetId},
): ItemSpec => ({
    id,
    category: 'block',
    icon,
    shape,
    maxStack: STANDARD_STACK_LIMIT,
    blockType,
    boxPreset: preset?.box,
    areaPreset: preset?.area,
})

/** 非人形肢体物品：由共享配色组（体形 / 槽位 / 颜色）生成，完整预设标识对应单件名称与描述 */
const creatureLimbItems = (): readonly ItemSpec[] => CREATURE_LIMB_SETS.flatMap(set =>
    set.slots.flatMap(slot => set.palettes.map(palette => {
        const presetId = creatureLimbPresetId(set.formId, palette.key, slot.slot)
        return {
            id: `limb_${presetId}`,
            ...creatureLimbText(presetId),
            category: 'limb',
            icon: 'item-cloth-vest',
            shape: slot.slot === 'head' ? ['#'] : ['##', '##'],
            ...(slot.slot === 'head' ? {} : {legacyShape: ['#']}),
            limbId: presetId,
            equipKind: 'limb',
            equipSlot: slot.slot,
            equipBodyFormId: set.formId,
        } satisfies ItemSpec
    })),
)

const healingFlask = (id: DescribedItemId, flaskSize: keyof typeof FLASK_HEALING): ItemSpec => ({
    id,
    category: 'consumable',
    icon: 'item-flask',
    shape: ['#'],
    maxStack: FLASK_STACK_LIMIT,
    flaskSize,
    restoreHealth: FLASK_HEALING[flaskSize],
})

const ITEM_SPECS: readonly ItemSpec[] = [
    /* ── 近战武器 ── */
    weapon('weapon_short_sword', ['#', '#', '#'], 'short_sword', 'item-short-sword'),
    weapon('weapon_long_sword', ['#', '#', '#', '#'], 'long_sword', 'item-long-sword'),
    weapon('weapon_heavy_sword', ['##', '##', '##'], 'heavy_sword', 'item-heavy-sword'),
    weapon('weapon_spear', ['#', '#', '#', '#', '#'], 'spear', 'item-spear'),
    weapon('weapon_war_hammer', ['##', '##', '.#'], 'war_hammer', 'item-war-hammer'),
    weapon('weapon_dual_axe', ['##', '##'], 'dual_axe', 'item-dual-axe'),
    weapon('weapon_shield_small', ['##', '##', '.#'], 'shield_small', 'item-shield-small'),
    weapon('weapon_shield_medium', ['##', '##', '##'], 'shield_medium', 'item-shield-medium'),
    weapon('weapon_shield_large', ['###', '###', '.#.'], 'shield_large', 'item-shield-large'),
    /* ── 远程武器 ── */
    weapon('weapon_longbow', ['#.', '##', '.#'], 'longbow', 'item-longbow'),
    weapon('weapon_crossbow', ['##', '.#'], 'crossbow', 'item-crossbow'),
    weapon('weapon_shotgun', ['##', '##', '#.'], 'shotgun', 'item-shotgun'),
    weapon('weapon_staff', ['#', '#', '#'], 'staff', 'item-staff'),
    weapon('weapon_magic_wand', ['#', '#'], 'magic_wand', 'item-magic-wand'),
    weapon('weapon_throwing_axe', ['#', '#'], 'throwing_axe', 'item-throwing-axe'),
    weapon('weapon_grenade', ['#'], 'grenade', 'item-grenade'),
    weapon('weapon_molotov', ['#', '#'], 'molotov', 'item-molotov'),
    weapon('weapon_throwing_dart', ['#', '#'], 'throwing_dart', 'item-throwing-dart'),
    /* ── 非人形武器（体形锁定；仅对应体形可装备） ── */
    weapon('weapon_wolf_claw_blade', ['#', '#'], 'wolf_claw_blade', 'item-short-sword', 'claw'),
    weapon('weapon_wolf_short_sword', ['#', '#', '#'], 'wolf_short_sword', 'item-short-sword', 'head'),
    weapon('weapon_wolf_long_sword', ['#', '#', '#', '#'], 'wolf_long_sword', 'item-long-sword', 'head'),
    weapon('weapon_wyvern_wing_blade', ['#', '#', '#'], 'wyvern_wing_blade', 'item-long-sword', 'wing_claw'),
    /* ── 龙吐息（独立 breath 装备槽，仅 wyvern 可装备） ── */
    breath('item_breath_fireball', ['##', '##'], 'breath_fireball', 'item-breath-fireball'),
    breath('item_breath_lightning', ['#.', '##', '.#'], 'breath_lightning', 'item-breath-lightning'),
    breath('item_breath_laser', ['###', '...', '###'], 'breath_laser', 'item-breath-laser'),
    /* ── 护甲 ── */
    armor('armor_cloth_cap', ['#'], 'cloth_cap', 'head', 'item-cloth-cap'),
    armor('armor_iron_helmet', ['#'], 'iron_helmet', 'head', 'item-iron-helmet'),
    armor('armor_mage_hood', ['#'], 'mage_hood', 'head', 'item-mage-hood'),
    armor('armor_cloth_vest', ['##', '##'], 'cloth_vest', 'chest', 'item-cloth-vest'),
    armor('armor_iron_plate', ['##', '##'], 'iron_plate', 'chest', 'item-iron-plate'),
    armor('armor_leather_armor', ['##', '##'], 'leather_armor', 'chest', 'item-leather-armor'),
    armor('armor_mage_robe', ['##', '##'], 'mage_robe', 'chest', 'item-mage-robe'),
    armor('armor_scale_mail', ['##', '##'], 'scale_mail', 'chest', 'item-scale-mail'),
    armor('armor_cloth_bracers', ['#', '#'], 'cloth_bracers', 'arms', 'item-cloth-bracers'),
    armor('armor_iron_bracers', ['#', '#'], 'iron_bracers', 'arms', 'item-iron-bracers'),
    armor('armor_battle_bracers', ['#', '#'], 'battle_bracers', 'arms', 'item-battle-bracers'),
    armor('armor_mage_wraps', ['#', '#'], 'mage_wraps', 'arms', 'item-mage-wraps'),
    armor('armor_cloth_pants', ['#', '#'], 'cloth_pants', 'legs', 'item-cloth-pants'),
    armor('armor_iron_greaves', ['#', '#'], 'iron_greaves', 'legs', 'item-iron-greaves'),
    armor('armor_mage_leggings', ['#', '#'], 'mage_leggings', 'legs', 'item-mage-leggings'),
    armor('armor_swift_boots', ['#', '#'], 'swift_boots', 'legs', 'item-swift-boots'),
    armor('armor_wind_boots', ['#', '#'], 'wind_boots', 'legs', 'item-wind-boots'),
    armor('armor_leather_cap', ['#'], 'leather_cap', 'head', 'item-leather-cap'),
    armor('armor_leather_bracers', ['#', '#'], 'leather_bracers', 'arms', 'item-leather-bracers'),
    armor('armor_leather_legs', ['#', '#'], 'leather_legs', 'legs', 'item-leather-legs'),
    armor('armor_scale_helm', ['#'], 'scale_helm', 'head', 'item-scale-helm'),
    armor('armor_scale_bracers', ['#', '#'], 'scale_bracers', 'arms', 'item-scale-bracers'),
    armor('armor_scale_legs', ['#', '#'], 'scale_legs', 'legs', 'item-scale-legs'),
    armor('armor_stone_helm', ['#'], 'stone_helm', 'head', 'item-stone-helm'),
    armor('armor_stone_plate', ['##', '##'], 'stone_plate', 'chest', 'item-stone-plate'),
    armor('armor_stone_bracers', ['#', '#'], 'stone_bracers', 'arms', 'item-stone-bracers'),
    armor('armor_stone_legs', ['#', '#'], 'stone_legs', 'legs', 'item-stone-legs'),
    /* ── 人形肢体组件 ── */
    limb('limb_skeleton_head', ['#'], 'skeleton_head', 'head', 'item-cloth-cap', 'humanoid'),
    limb('limb_skeleton_arms', ['##', '##'], 'skeleton_arms', 'arms', 'item-cloth-bracers', 'humanoid'),
    limb('limb_skeleton_body', ['##', '##'], 'skeleton_body', 'body', 'item-cloth-vest', 'humanoid'),
    limb('limb_skeleton_legs', ['##', '##', '##'], 'skeleton_legs', 'legs', 'item-cloth-pants', 'humanoid'),
    limb('limb_orc_head', ['#'], 'orc_head', 'head', 'item-iron-helmet', 'humanoid'),
    limb('limb_orc_arms', ['##', '##'], 'orc_arms', 'arms', 'item-iron-bracers', 'humanoid'),
    limb('limb_orc_body', ['##', '##'], 'orc_body', 'body', 'item-iron-plate', 'humanoid'),
    limb('limb_orc_legs', ['##', '##', '##'], 'orc_legs', 'legs', 'item-iron-greaves', 'humanoid'),
    limb('limb_elf_head', ['#'], 'elf_head', 'head', 'item-mage-hood', 'humanoid'),
    limb('limb_elf_arms', ['##', '##'], 'elf_arms', 'arms', 'item-mage-wraps', 'humanoid'),
    limb('limb_elf_body', ['##', '##'], 'elf_body', 'body', 'item-mage-robe', 'humanoid'),
    limb('limb_elf_legs', ['##', '##', '##'], 'elf_legs', 'legs', 'item-mage-leggings', 'humanoid'),
    /* ── 非人形护甲（两套具装） ── */
    armor('armor_wolf_head_guard', ['#'], 'wolf_head_guard', 'head', 'item-cloth-cap'),
    armor('armor_wolf_hide', ['##', '##'], 'wolf_hide', 'torso', 'item-leather-armor'),
    armor('armor_wolf_leg_wraps', ['#', '#'], 'wolf_leg_wraps', 'legs', 'item-cloth-pants'),
    armor('armor_wolf_claw_guard', ['#'], 'wolf_claw_guard', 'claw', 'item-cloth-bracers'),
    armor('armor_wolf_bone_head', ['#'], 'wolf_bone_head', 'head', 'item-cloth-cap'),
    armor('armor_wolf_bone_torso', ['##'], 'wolf_bone_torso', 'torso', 'item-leather-armor'),
    armor('armor_wolf_bone_legs', ['#', '#'], 'wolf_bone_legs', 'legs', 'item-cloth-pants'),
    armor('armor_wolf_bone_claw', ['#'], 'wolf_bone_claw', 'claw', 'item-cloth-bracers'),
    armor('armor_horse_head_armor', ['#'], 'horse_head_armor', 'head', 'item-iron-helmet'),
    armor('armor_horse_barding', ['##', '##'], 'horse_barding', 'torso', 'item-iron-plate'),
    armor('armor_horse_hoof_shoes', ['#'], 'horse_hoof_shoes', 'hooves', 'item-iron-greaves'),
    armor('armor_horse_leg_guards', ['#', '#'], 'horse_leg_guards', 'legs', 'item-iron-greaves'),
    armor('armor_horse_leather_head', ['#'], 'horse_leather_head', 'head', 'item-leather-cap'),
    armor('armor_horse_leather_torso', ['##'], 'horse_leather_torso', 'torso', 'item-leather-armor'),
    armor('armor_horse_leather_legs', ['#', '#'], 'horse_leather_legs', 'legs', 'item-cloth-pants'),
    armor('armor_wyvern_head_crest', ['#'], 'wyvern_head_crest', 'head', 'item-scale-helm'),
    armor('armor_wyvern_scale_plate', ['##', '##'], 'wyvern_scale_plate', 'torso', 'item-scale-mail'),
    armor('armor_wyvern_wing_guards', ['##'], 'wyvern_wing_guards', 'wing', 'item-scale-bracers'),
    armor('armor_wyvern_tail_spikes', ['#'], 'wyvern_tail_spikes', 'tail', 'item-scale-legs'),
    armor('armor_wyvern_leg_guards', ['#', '#'], 'wyvern_leg_guards', 'legs', 'item-scale-legs'),
    armor('armor_wyvern_bone_head', ['#'], 'wyvern_bone_head', 'head', 'item-iron-helmet'),
    armor('armor_wyvern_bone_tail', ['#', '#'], 'wyvern_bone_tail', 'tail', 'item-long-sword'),
    armor('armor_wyvern_bone_wing', ['#'], 'wyvern_bone_wing', 'wing', 'item-scale-bracers'),
    armor('armor_wyvern_bone_torso', ['##'], 'wyvern_bone_torso', 'torso', 'item-scale-mail'),
    armor('armor_wyvern_bone_legs', ['#', '#'], 'wyvern_bone_legs', 'legs', 'item-scale-legs'),
    /* ── 非人形肢体（逐槽位配色，由共享配色数据生成） ── */
    ...creatureLimbItems(),
    /* ── 方块 ── */
    block('block_common', ['#'], 'box', 'item-block', {box: 'common'}),
    block('block_destruction', ['#'], 'box', 'item-block-destruction', {box: 'destructible'}),
    block('block_burning', ['#'], 'box', 'item-block-burning', {box: 'burning'}),
    block('block_magnet', ['#'], 'box', 'item-block-magnet', {box: 'magnet'}),
    block('block_elasticity', ['#'], 'box', 'item-block-elasticity', {box: 'elastic'}),
    block('block_water', ['#'], 'area', 'item-block-water', {area: 'water'}),
    block('block_air', ['#'], 'area', 'item-block-air', {area: 'air'}),
    block('block_force_field', ['#'], 'area', 'item-block-force-field', {area: 'force_field'}),
    /* ── 消耗品 / 材料 / 钥匙 ── */
    healingFlask('consumable_flask_small', 'small'),
    healingFlask('consumable_flask', 'medium'),
    healingFlask('consumable_flask_large', 'large'),
    {
        id: 'material_stone', category: 'material', icon: 'item-stone', shape: ['#'], maxStack: STANDARD_STACK_LIMIT,
    },
    {
        id: 'key_rusted', category: 'key', icon: 'item-key', shape: ['#'],
    },
    {
        id: 'key_stormveil_rusty', category: 'key', icon: 'item-key', shape: ['#'],
    },
    {
        id: 'key_stormveil_tower', category: 'key', icon: 'item-key', shape: ['#'],
    },
    {
        id: 'key_stormveil_undercroft', category: 'key', icon: 'item-key', shape: ['#'],
    },
] as const

/** 普通物品名称键与描述目录一一对应，非人形肢体使用预设生成的文案键。 */
const ITEM_NAME_KEYS: Readonly<Record<DescribedItemId, StringLocaleKey>> = {
    weapon_short_sword: 'item.weapon_short_sword.name',
    weapon_long_sword: 'item.weapon_long_sword.name',
    weapon_heavy_sword: 'item.weapon_heavy_sword.name',
    weapon_spear: 'item.weapon_spear.name',
    weapon_war_hammer: 'item.weapon_war_hammer.name',
    weapon_dual_axe: 'item.weapon_dual_axe.name',
    weapon_shield_small: 'weapon.shield_small',
    weapon_shield_medium: 'weapon.shield_medium',
    weapon_shield_large: 'weapon.shield_large',
    weapon_longbow: 'item.weapon_longbow.name',
    weapon_crossbow: 'item.weapon_crossbow.name',
    weapon_staff: 'item.weapon_staff.name',
    /* 新增武器条目复用武器目录既有名称键，避免重复维护 */
    weapon_shotgun: 'weapon.shotgun',
    weapon_magic_wand: 'weapon.magic_wand',
    weapon_throwing_axe: 'weapon.throwing_axe',
    weapon_grenade: 'weapon.grenade',
    weapon_molotov: 'weapon.molotov',
    weapon_throwing_dart: 'weapon.throwing_dart',
    weapon_wolf_claw_blade: 'weapon.wolf_claw_blade',
    weapon_wolf_short_sword: 'weapon.wolf_short_sword',
    weapon_wolf_long_sword: 'weapon.wolf_long_sword',
    weapon_wyvern_wing_blade: 'weapon.wyvern_wing_blade',
    armor_cloth_cap: 'item.armor_cloth_cap.name',
    armor_iron_helmet: 'item.armor_iron_helmet.name',
    armor_cloth_vest: 'item.armor_cloth_vest.name',
    armor_iron_plate: 'item.armor_iron_plate.name',
    armor_leather_armor: 'item.armor_leather_armor.name',
    armor_iron_bracers: 'item.armor_iron_bracers.name',
    armor_cloth_pants: 'item.armor_cloth_pants.name',
    armor_iron_greaves: 'item.armor_iron_greaves.name',
    /* 新增护甲条目复用护甲目录既有名称键 */
    armor_mage_hood: 'armor.mage_hood',
    armor_mage_robe: 'armor.mage_robe',
    armor_scale_mail: 'armor.scale_mail',
    armor_cloth_bracers: 'armor.cloth_bracers',
    armor_battle_bracers: 'armor.battle_bracers',
    armor_mage_wraps: 'armor.mage_wraps',
    armor_mage_leggings: 'armor.mage_leggings',
    armor_swift_boots: 'armor.swift_boots',
    armor_wind_boots: 'armor.wind_boots',
    /* 非人形护甲 / 肢体（复用目录名称键） */
    armor_wolf_head_guard: 'armor.wolf_head_guard',
    armor_wolf_hide: 'armor.wolf_hide',
    armor_wolf_leg_wraps: 'armor.wolf_leg_wraps',
    armor_wolf_claw_guard: 'armor.wolf_claw_guard',
    armor_wolf_bone_head: 'armor.wolf_bone_head',
    armor_wolf_bone_torso: 'armor.wolf_bone_torso',
    armor_wolf_bone_legs: 'armor.wolf_bone_legs',
    armor_wolf_bone_claw: 'armor.wolf_bone_claw',
    armor_horse_leather_head: 'armor.horse_leather_head',
    armor_horse_leather_torso: 'armor.horse_leather_torso',
    armor_horse_leather_legs: 'armor.horse_leather_legs',
    armor_wyvern_bone_head: 'armor.wyvern_bone_head',
    armor_wyvern_bone_tail: 'armor.wyvern_bone_tail',
    armor_wyvern_bone_wing: 'armor.wyvern_bone_wing',
    armor_wyvern_bone_torso: 'armor.wyvern_bone_torso',
    armor_wyvern_bone_legs: 'armor.wyvern_bone_legs',
    armor_leather_cap: 'armor.leather_cap',
    armor_leather_bracers: 'armor.leather_bracers',
    armor_leather_legs: 'armor.leather_legs',
    armor_scale_helm: 'armor.scale_helm',
    armor_scale_bracers: 'armor.scale_bracers',
    armor_scale_legs: 'armor.scale_legs',
    armor_stone_helm: 'armor.stone_helm',
    armor_stone_plate: 'armor.stone_plate',
    armor_stone_bracers: 'armor.stone_bracers',
    armor_stone_legs: 'armor.stone_legs',
    limb_skeleton_head: 'limb.skeleton_head',
    limb_skeleton_arms: 'limb.skeleton_arms',
    limb_skeleton_body: 'limb.skeleton_body',
    limb_skeleton_legs: 'limb.skeleton_legs',
    limb_orc_head: 'limb.orc_head',
    limb_orc_arms: 'limb.orc_arms',
    limb_orc_body: 'limb.orc_body',
    limb_orc_legs: 'limb.orc_legs',
    limb_elf_head: 'limb.elf_head',
    limb_elf_arms: 'limb.elf_arms',
    limb_elf_body: 'limb.elf_body',
    limb_elf_legs: 'limb.elf_legs',
    armor_horse_head_armor: 'armor.horse_head_armor',
    armor_horse_barding: 'armor.horse_barding',
    armor_horse_hoof_shoes: 'armor.horse_hoof_shoes',
    armor_horse_leg_guards: 'armor.horse_leg_guards',
    armor_wyvern_head_crest: 'armor.wyvern_head_crest',
    armor_wyvern_scale_plate: 'armor.wyvern_scale_plate',
    armor_wyvern_wing_guards: 'armor.wyvern_wing_guards',
    armor_wyvern_tail_spikes: 'armor.wyvern_tail_spikes',
    armor_wyvern_leg_guards: 'armor.wyvern_leg_guards',
    block_air: 'item.block_air.name',
    block_force_field: 'item.block_force_field.name',
    /* 龙吐息 */
    item_breath_fireball: 'item.item_breath_fireball.name',
    item_breath_lightning: 'item.item_breath_lightning.name',
    item_breath_laser: 'item.item_breath_laser.name',
    /* 方块 */
    block_common: 'item.block_common.name',
    block_destruction: 'item.block_destruction.name',
    block_burning: 'item.block_burning.name',
    block_magnet: 'item.block_magnet.name',
    block_elasticity: 'item.block_elasticity.name',
    block_water: 'item.block_water.name',
    consumable_flask_small: 'item.consumable_flask_small.name',
    consumable_flask: 'item.consumable_flask.name',
    consumable_flask_large: 'item.consumable_flask_large.name',
    material_stone: 'item.material_stone.name',
    key_rusted: 'item.key_rusted.name',
    key_stormveil_rusty: 'item.key_stormveil_rusty.name',
    key_stormveil_tower: 'item.key_stormveil_tower.name',
    key_stormveil_undercroft: 'item.key_stormveil_undercroft.name',
}

export const ITEM_DEFS: readonly ItemDef[] = ITEM_SPECS.map(spec => {
    const maxStack = spec.maxStack !== undefined && Number.isSafeInteger(spec.maxStack) && spec.maxStack > 1
        ? spec.maxStack : 1
    if ('descriptionKey' in spec) return {...spec, maxStack}
    const nameKey = ITEM_NAME_KEYS[spec.id]
    const descriptionKey = `item.${spec.id}.desc` as const
    return {
        ...spec, maxStack, nameKey, descriptionKey,
        name: defaultLocaleText(nameKey),
        description: defaultLocaleText(descriptionKey),
    }
})

/** 读档以当前目录为准，超过上限的部分直接舍弃。 */
export const savedStackCount = (def: ItemDef, count: number): number =>
    Number.isFinite(count) ? Math.min(def.maxStack, Math.max(1, Math.floor(count))) : 1

/** 单件物品省略数量后缀，网格、详情和掉落物共用。 */
export const itemStackLabel = (name: string, count: number): string => count > 1 ? `${name} ×${count}` : name

export const findItemDef = (id: string | undefined): ItemDef | undefined =>
    id === undefined ? undefined : ITEM_DEFS.find(def => def.id === id)

export const isKnownItemId = (id: string): boolean => findItemDef(id) !== undefined

/** 物品本地化显示名（未知 id 回退数据 `name`，未知 def 回退 id 文本由调用方处理） */
export const itemDisplayName = (def: ItemDef): string => {
    const key = def.nameKey
    return key === undefined ? def.name : translate(key)
}

/** 物品本地化描述（未知 id 回退数据 `description`） */
export const itemDisplayDescription = (def: ItemDef): string => {
    const key = def.descriptionKey
    return key === undefined ? def.description : translate(key)
}

/** 已取得的旧物品沿用原占格，拖拽和详情可使用同一视图。 */
export const itemFootprint = (def: ItemDef, legacyFootprint?: boolean): readonly string[] =>
    legacyFootprint ? def.legacyShape ?? def.shape : def.shape

export const itemWithFootprint = (def: ItemDef, legacyFootprint?: boolean): ItemDef =>
    legacyFootprint && def.legacyShape !== undefined ? {...def, shape: def.legacyShape} : def
