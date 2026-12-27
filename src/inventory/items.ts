import {FLASK_STACK_LIMIT, STANDARD_STACK_LIMIT} from './constants.ts'
import type {ItemEquipKind} from './types.ts'
import type {BoxPresetId} from '../types/boxPreset.ts'
import type {AreaPresetId} from '../types/areaPreset.ts'
import {translate, type StringLocaleKey} from '../i18n/index.ts'
import type {IconName} from '../ui/icons/sprite.ts'
import {CREATURE_LIMB_SETS, creatureLimbPieceName, creatureLimbPresetId} from '../character/armor/creature_limbs.ts'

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
    readonly restoreHealth?: number
    readonly legacyShape?: readonly string[]
    readonly dropSize: readonly [number, number, number]
    readonly description: string
    /** 可选：名称文案键（优先于 `ITEM_NAME_KEYS` 与数据 `name`） */
    readonly nameKey?: StringLocaleKey
    /** 可选：描述文案键（优先于 `ITEM_DESC_KEYS` 与数据 `description`） */
    readonly descriptionKey?: StringLocaleKey
}

/** 目录默认单件，只有普通材料、标准方块和消耗品可显式声明堆叠上限。 */
type ItemSpec = Omit<ItemDef, 'category' | 'maxStack'> & (
    | {readonly category: 'material' | 'block'; readonly maxStack?: typeof STANDARD_STACK_LIMIT}
    | {readonly category: 'consumable'; readonly maxStack?: number}
    | {readonly category: Exclude<ItemCategory, 'material' | 'block' | 'consumable'>; readonly maxStack?: never}
)

const weapon = (id: string, name: string, shape: readonly string[], weaponId: string, damage: string, icon: IconName, slot = 'main_hand'): ItemSpec => ({
    id,
    name,
    category: 'weapon',
    icon,
    shape,
    weaponId,
    ...(weaponId === 'throwing_axe' ? {legacyShape: ['##', '##']} : {}),
    equipKind: 'weapon',
    equipSlot: slot,
    dropSize: [0.35, 0.35, 0.9],
    description: `${name}（${damage}）`,
})

const armor = (id: string, name: string, shape: readonly string[], armorId: string, slot: string, effect: string, icon: IconName): ItemSpec => ({
    id,
    name,
    category: 'armor',
    icon,
    shape,
    armorId,
    equipKind: 'armor',
    equipSlot: slot,
    dropSize: [0.35, 0.35, 0.35],
    description: `${name}（${effect}）`,
})

const limb = (id: string, name: string, shape: readonly string[], limbId: string, slot: string, icon: IconName, bodyFormId: string): ItemSpec => ({
    id,
    name,
    category: 'limb',
    icon,
    shape,
    limbId,
    ...(shape.length > 1 ? {legacyShape: ['#']} : {}),
    equipKind: 'limb',
    equipSlot: slot,
    equipBodyFormId: bodyFormId,
    dropSize: [0.3, 0.3, 0.3],
    description: name,
})

const breath = (
    id: string,
    name: string,
    shape: readonly string[],
    breathModuleId: string,
    effect: string,
    icon: IconName,
): ItemSpec => ({
    id,
    name,
    category: 'breath',
    icon,
    shape,
    breathModuleId,
    equipKind: 'weapon',
    equipSlot: 'breath',
    equipBodyFormId: 'wyvern',
    dropSize: [0.28, 0.28, 0.28],
    description: `${name}（${effect}）`,
})

const block = (
    id: string,
    name: string,
    shape: readonly string[],
    blockType: string,
    description: string,
    icon: IconName,
    preset?: {readonly box?: BoxPresetId; readonly area?: AreaPresetId},
): ItemSpec => ({
    id,
    name,
    category: 'block',
    icon,
    shape,
    maxStack: STANDARD_STACK_LIMIT,
    blockType,
    boxPreset: preset?.box,
    areaPreset: preset?.area,
    dropSize: [0.4, 0.4, 0.4],
    description: `${name}（${description}）`,
})

/**
 * 物品目录（生产物品；未知 defId 由运行时丢弃）。
 * 覆盖**全部武器模型**（近战 6 + 盾牌 3 + 远程 9）、**全部护甲预设**（27）与**全部方块实体**（5 类箱子 + 水方块）；
 * 由 `items.test.ts` 对照武器 / 护甲目录与实体类型锁定完整性，新增武器 / 护甲 / 方块须同步补条目。
 */
/** 非人形肢体物品：由共享配色组（体形 / 槽位 / 颜色）生成，名称键复用颜色名 */
const creatureLimbItems = (): readonly ItemSpec[] => CREATURE_LIMB_SETS.flatMap(set =>
    set.slots.flatMap(slot => set.palettes.map(palette => {
        const presetId = creatureLimbPresetId(set.formId, palette.key, slot.slot)
        return {
            id: `limb_${presetId}`,
            name: creatureLimbPieceName(palette, slot),
            category: 'limb',
            icon: 'item-cloth-vest',
            shape: slot.slot === 'head' ? ['#'] : ['##', '##'],
            ...(slot.slot === 'head' ? {} : {legacyShape: ['#']}),
            limbId: presetId,
            equipKind: 'limb',
            equipSlot: slot.slot,
            equipBodyFormId: set.formId,
            dropSize: [0.3, 0.3, 0.3],
            description: creatureLimbPieceName(palette, slot),
            nameKey: palette.nameKey,
            descriptionKey: 'item.limb_generic.desc',
        } satisfies ItemSpec
    })),
)

const ITEM_SPECS: readonly ItemSpec[] = [
    /* ── 近战武器 ── */
    weapon('weapon_short_sword', '短剑', ['#', '#', '#'], 'short_sword', '轻快短兵', 'item-short-sword'),
    weapon('weapon_long_sword', '长剑', ['#', '#', '#', '#'], 'long_sword', '均衡单手剑', 'item-long-sword'),
    weapon('weapon_heavy_sword', '巨剑', ['##', '##', '##'], 'heavy_sword', '沉重双手剑', 'item-heavy-sword'),
    weapon('weapon_spear', '长枪', ['#', '#', '#', '#', '#'], 'spear', '突刺长柄', 'item-spear'),
    weapon('weapon_war_hammer', '战锤', ['##', '##', '.#'], 'war_hammer', '破甲重锤', 'item-war-hammer'),
    weapon('weapon_dual_axe', '战斧', ['##', '##'], 'dual_axe', '可双持', 'item-dual-axe'),
    weapon('weapon_shield_small', '小盾', ['##', '##', '.#'], 'shield_small', '轻装盾击 / 格挡', 'item-shield-small'),
    weapon('weapon_shield_medium', '中盾', ['##', '##', '##'], 'shield_medium', '均衡盾击 / 格挡', 'item-shield-medium'),
    weapon('weapon_shield_large', '大盾', ['###', '###', '.#.'], 'shield_large', '重型盾击 / 格挡', 'item-shield-large'),
    /* ── 远程武器 ── */
    weapon('weapon_longbow', '长弓', ['#.', '##', '.#'], 'longbow', '远程弓箭', 'item-longbow'),
    weapon('weapon_crossbow', '弩', ['##', '.#'], 'crossbow', '远程弩矢', 'item-crossbow'),
    weapon('weapon_shotgun', '霰弹枪', ['##', '##', '#.'], 'shotgun', '近距散射', 'item-shotgun'),
    weapon('weapon_staff', '法杖', ['#', '#', '#'], 'staff', '施放魔法', 'item-staff'),
    weapon('weapon_magic_wand', '魔杖', ['#', '#'], 'magic_wand', '蓄能法术', 'item-magic-wand'),
    weapon('weapon_throwing_axe', '飞斧', ['#', '#'], 'throwing_axe', '投掷兵器', 'item-throwing-axe'),
    weapon('weapon_grenade', '手雷', ['#'], 'grenade', '范围爆炸', 'item-grenade'),
    weapon('weapon_molotov', '燃烧瓶', ['#', '#'], 'molotov', '范围灼烧', 'item-molotov'),
    weapon('weapon_throwing_dart', '飞镖', ['#', '#'], 'throwing_dart', '轻巧暗器', 'item-throwing-dart'),
    /* ── 非人形武器（体形锁定；仅对应体形可装备） ── */
    weapon('weapon_wolf_claw_blade', '爪刃', ['#', '#'], 'wolf_claw_blade', '狼爪刃', 'item-short-sword', 'claw'),
    weapon('weapon_wolf_short_sword', '口含短剑', ['#', '#', '#'], 'wolf_short_sword', '口含短兵', 'item-short-sword', 'head'),
    weapon('weapon_wolf_long_sword', '口含长剑', ['#', '#', '#', '#'], 'wolf_long_sword', '口含长剑', 'item-long-sword', 'head'),
    weapon('weapon_wyvern_wing_blade', '翼刃', ['#', '#', '#'], 'wyvern_wing_blade', '龙翼刃', 'item-long-sword', 'wing_claw'),
    /* ── 龙吐息（独立 breath 装备槽，仅 wyvern 可装备） ── */
    breath('item_breath_fireball', '火球吐息', ['##', '##'], 'breath_fireball', '抛射火球并爆炸', 'item-breath-fireball'),
    breath('item_breath_lightning', '雷电吐息', ['#.', '##', '.#'], 'breath_lightning', '高速弹与链式传导', 'item-breath-lightning'),
    breath('item_breath_laser', '激光吐息', ['###', '...', '###'], 'breath_laser', '高速穿透光束', 'item-breath-laser'),
    /* ── 护甲 ── */
    armor('armor_cloth_cap', '布帽', ['#'], 'cloth_cap', 'head', '轻便', 'item-cloth-cap'),
    armor('armor_iron_helmet', '铁盔', ['#'], 'iron_helmet', 'head', '物理防御', 'item-iron-helmet'),
    armor('armor_mage_hood', '法师兜帽', ['#'], 'mage_hood', 'head', '魔法强化', 'item-mage-hood'),
    armor('armor_cloth_vest', '布衣', ['##', '##'], 'cloth_vest', 'chest', '轻便', 'item-cloth-vest'),
    armor('armor_iron_plate', '铁板甲', ['##', '##'], 'iron_plate', 'chest', '物理防御', 'item-iron-plate'),
    armor('armor_leather_armor', '皮甲', ['##', '##'], 'leather_armor', 'chest', '均衡防御', 'item-leather-armor'),
    armor('armor_mage_robe', '法袍', ['##', '##'], 'mage_robe', 'chest', '魔法防御', 'item-mage-robe'),
    armor('armor_scale_mail', '鳞甲', ['##', '##'], 'scale_mail', 'chest', '厚重复合甲', 'item-scale-mail'),
    armor('armor_cloth_bracers', '布护腕', ['#', '#'], 'cloth_bracers', 'arms', '轻便', 'item-cloth-bracers'),
    armor('armor_iron_bracers', '铁护腕', ['#', '#'], 'iron_bracers', 'arms', '物理防御', 'item-iron-bracers'),
    armor('armor_battle_bracers', '战臂甲', ['#', '#'], 'battle_bracers', 'arms', '物理攻击', 'item-battle-bracers'),
    armor('armor_mage_wraps', '法印护腕', ['#', '#'], 'mage_wraps', 'arms', '魔法强化', 'item-mage-wraps'),
    armor('armor_cloth_pants', '布裤', ['#', '#'], 'cloth_pants', 'legs', '轻便', 'item-cloth-pants'),
    armor('armor_iron_greaves', '铁护胫', ['#', '#'], 'iron_greaves', 'legs', '物理防御', 'item-iron-greaves'),
    armor('armor_mage_leggings', '法师护腿', ['#', '#'], 'mage_leggings', 'legs', '魔法防御', 'item-mage-leggings'),
    armor('armor_swift_boots', '疾行靴', ['#', '#'], 'swift_boots', 'legs', '提升移速', 'item-swift-boots'),
    armor('armor_wind_boots', '疾风靴', ['#', '#'], 'wind_boots', 'legs', '大幅提升移速', 'item-wind-boots'),
    armor('armor_leather_cap', '皮帽', ['#'], 'leather_cap', 'head', '物理防御', 'item-leather-cap'),
    armor('armor_leather_bracers', '皮护腕', ['#', '#'], 'leather_bracers', 'arms', '物理防御', 'item-leather-bracers'),
    armor('armor_leather_legs', '皮护腿', ['#', '#'], 'leather_legs', 'legs', '物理防御', 'item-leather-legs'),
    armor('armor_scale_helm', '鳞盔', ['#'], 'scale_helm', 'head', '复合防御', 'item-scale-helm'),
    armor('armor_scale_bracers', '鳞护腕', ['#', '#'], 'scale_bracers', 'arms', '复合防御', 'item-scale-bracers'),
    armor('armor_scale_legs', '鳞护腿', ['#', '#'], 'scale_legs', 'legs', '复合防御', 'item-scale-legs'),
    armor('armor_stone_helm', '石盔', ['#'], 'stone_helm', 'head', '重型防御', 'item-stone-helm'),
    armor('armor_stone_plate', '石胸甲', ['##', '##'], 'stone_plate', 'chest', '重型防御', 'item-stone-plate'),
    armor('armor_stone_bracers', '石护腕', ['#', '#'], 'stone_bracers', 'arms', '重型防御', 'item-stone-bracers'),
    armor('armor_stone_legs', '石护腿', ['#', '#'], 'stone_legs', 'legs', '重型防御', 'item-stone-legs'),
    /* ── 人形肢体组件 ── */
    limb('limb_skeleton_head', '骷髅头颅', ['#'], 'skeleton_head', 'head', 'item-cloth-cap', 'humanoid'),
    limb('limb_skeleton_arms', '骷髅臂骨', ['##', '##'], 'skeleton_arms', 'arms', 'item-cloth-bracers', 'humanoid'),
    limb('limb_skeleton_body', '骷髅躯干', ['##', '##'], 'skeleton_body', 'body', 'item-cloth-vest', 'humanoid'),
    limb('limb_skeleton_legs', '骷髅腿骨', ['##', '##', '##'], 'skeleton_legs', 'legs', 'item-cloth-pants', 'humanoid'),
    limb('limb_orc_head', '兽人头颅', ['#'], 'orc_head', 'head', 'item-iron-helmet', 'humanoid'),
    limb('limb_orc_arms', '兽人臂膀', ['##', '##'], 'orc_arms', 'arms', 'item-iron-bracers', 'humanoid'),
    limb('limb_orc_body', '兽人躯干', ['##', '##'], 'orc_body', 'body', 'item-iron-plate', 'humanoid'),
    limb('limb_orc_legs', '兽人腿脚', ['##', '##', '##'], 'orc_legs', 'legs', 'item-iron-greaves', 'humanoid'),
    limb('limb_elf_head', '精灵头颅', ['#'], 'elf_head', 'head', 'item-mage-hood', 'humanoid'),
    limb('limb_elf_arms', '精灵手臂', ['##', '##'], 'elf_arms', 'arms', 'item-mage-wraps', 'humanoid'),
    limb('limb_elf_body', '精灵身躯', ['##', '##'], 'elf_body', 'body', 'item-mage-robe', 'humanoid'),
    limb('limb_elf_legs', '精灵腿脚', ['##', '##', '##'], 'elf_legs', 'legs', 'item-mage-leggings', 'humanoid'),
    /* ── 非人形护甲（两套具装） ── */
    armor('armor_wolf_head_guard', '皮革护首', ['#'], 'wolf_head_guard', 'head', '轻便护甲', 'item-cloth-cap'),
    armor('armor_wolf_hide', '皮革胸甲', ['##', '##'], 'wolf_hide', 'torso', '物理防御', 'item-leather-armor'),
    armor('armor_wolf_leg_wraps', '皮革护腿', ['#', '#'], 'wolf_leg_wraps', 'legs', '轻便护腿', 'item-cloth-pants'),
    armor('armor_wolf_claw_guard', '皮革护爪', ['#'], 'wolf_claw_guard', 'claw', '爪部护刃', 'item-cloth-bracers'),
    armor('armor_wolf_bone_head', '狼骨护首', ['#'], 'wolf_bone_head', 'head', '皮毛骨甲', 'item-cloth-cap'),
    armor('armor_wolf_bone_torso', '狼骨护胸', ['##'], 'wolf_bone_torso', 'torso', '皮毛骨甲', 'item-leather-armor'),
    armor('armor_wolf_bone_legs', '狼骨护腿', ['#', '#'], 'wolf_bone_legs', 'legs', '皮毛骨甲', 'item-cloth-pants'),
    armor('armor_wolf_bone_claw', '狼骨护爪', ['#'], 'wolf_bone_claw', 'claw', '皮毛骨甲', 'item-cloth-bracers'),
    armor('armor_horse_head_armor', '马首面甲', ['#'], 'horse_head_armor', 'head', '物理防御', 'item-iron-helmet'),
    armor('armor_horse_barding', '马身具装', ['##', '##'], 'horse_barding', 'torso', '重型防御', 'item-iron-plate'),
    armor('armor_horse_hoof_shoes', '马蹄铁', ['#'], 'horse_hoof_shoes', 'hooves', '蹄部护甲', 'item-iron-greaves'),
    armor('armor_horse_leg_guards', '马腿铁甲', ['#', '#'], 'horse_leg_guards', 'legs', '重型护腿', 'item-iron-greaves'),
    armor('armor_horse_leather_head', '马革护首', ['#'], 'horse_leather_head', 'head', '皮革护具', 'item-leather-cap'),
    armor('armor_horse_leather_torso', '马革护胸', ['##'], 'horse_leather_torso', 'torso', '皮革护具', 'item-leather-armor'),
    armor('armor_horse_leather_legs', '马革护腿', ['#', '#'], 'horse_leather_legs', 'legs', '皮革护具', 'item-cloth-pants'),
    armor('armor_wyvern_head_crest', '龙首甲冠', ['#'], 'wyvern_head_crest', 'head', '复合防御', 'item-scale-helm'),
    armor('armor_wyvern_scale_plate', '龙鳞胸甲', ['##', '##'], 'wyvern_scale_plate', 'torso', '复合防御', 'item-scale-mail'),
    armor('armor_wyvern_wing_guards', '龙翼护甲', ['##'], 'wyvern_wing_guards', 'wing', '翼部护甲', 'item-scale-bracers'),
    armor('armor_wyvern_tail_spikes', '龙尾棘甲', ['#'], 'wyvern_tail_spikes', 'tail', '尾部护甲', 'item-scale-legs'),
    armor('armor_wyvern_leg_guards', '龙腿鳞甲', ['#', '#'], 'wyvern_leg_guards', 'legs', '鳞甲护腿', 'item-scale-legs'),
    armor('armor_wyvern_bone_head', '龙骸护首', ['#'], 'wyvern_bone_head', 'head', '骨白护具', 'item-iron-helmet'),
    armor('armor_wyvern_bone_tail', '龙骸护尾', ['#', '#'], 'wyvern_bone_tail', 'tail', '骨白护具', 'item-long-sword'),
    armor('armor_wyvern_bone_wing', '龙骸护翼', ['#'], 'wyvern_bone_wing', 'wing', '骨白护具', 'item-scale-bracers'),
    armor('armor_wyvern_bone_torso', '龙骸护胸', ['##'], 'wyvern_bone_torso', 'torso', '骨白护具', 'item-scale-mail'),
    armor('armor_wyvern_bone_legs', '龙骸护腿', ['#', '#'], 'wyvern_bone_legs', 'legs', '骨白护具', 'item-scale-legs'),
    /* ── 非人形肢体（逐槽位配色，由共享配色数据生成） ── */
    ...creatureLimbItems(),
    /* ── 方块 ── */
    block('block_common', '普通方块', ['#'], 'box', '基础物理方块', 'item-block', {box: 'common'}),
    block('block_destruction', '可破坏方块', ['#'], 'box', '受击碎裂', 'item-block-destruction', {box: 'destructible'}),
    block('block_burning', '燃烧方块', ['#'], 'box', '受击燃烧', 'item-block-burning', {box: 'burning'}),
    block('block_magnet', '磁力方块', ['#'], 'box', '吸引金属物', 'item-block-magnet', {box: 'magnet'}),
    block('block_elasticity', '弹性方块', ['#'], 'box', '受力形变', 'item-block-elasticity', {box: 'elastic'}),
    block('block_water', '水方块', ['#'], 'area', '浮力液体', 'item-block-water', {area: 'water'}),
    block('block_air', '风方块', ['#'], 'area', '气流推动', 'item-block-air', {area: 'air'}),
    block('block_force_field', '力场方块', ['#'], 'area', '方向重力', 'item-block-force-field', {area: 'force_field'}),
    /* ── 消耗品 / 材料 / 钥匙 ── */
    {
        id: 'consumable_flask', name: '中回复药', category: 'consumable', icon: 'item-flask', shape: ['#'], maxStack: FLASK_STACK_LIMIT,
        restoreHealth: 20, dropSize: [0.25, 0.25, 0.25], description: '饮用后恢复生命',
    },
    {
        id: 'consumable_flask_small', name: '小回复药', category: 'consumable', icon: 'item-flask', shape: ['#'], maxStack: FLASK_STACK_LIMIT,
        restoreHealth: 10, dropSize: [0.2, 0.2, 0.2], description: '饮用后恢复生命',
    },
    {
        id: 'consumable_flask_large', name: '大回复药', category: 'consumable', icon: 'item-flask', shape: ['#'], maxStack: FLASK_STACK_LIMIT,
        restoreHealth: 40, dropSize: [0.3, 0.3, 0.3], description: '饮用后恢复生命',
    },
    {
        id: 'material_stone', name: '石块', category: 'material', icon: 'item-stone', shape: ['#'], maxStack: STANDARD_STACK_LIMIT,
        dropSize: [0.25, 0.25, 0.25], description: '常见建材',
    },
    {
        id: 'key_rusted', name: '锈蚀钥匙', category: 'key', icon: 'item-key', shape: ['#'],
        dropSize: [0.2, 0.2, 0.2], description: '可以开启某处锁闭的门',
    },
    {
        id: 'key_stormveil_rusty', name: '史东薇尔锈蚀门匙', category: 'key', icon: 'item-key', shape: ['#'],
        dropSize: [0.22, 0.22, 0.22], description: '城墙暗室遗留的厚重铁匙，可开启内城锁闭的门',
    },
    {
        id: 'key_stormveil_tower', name: '钟塔旧钥匙', category: 'key', icon: 'item-key', shape: ['#'],
        dropSize: [0.22, 0.22, 0.22], description: '开启钟塔与内城藏宝室的黄铜钥匙',
    },
    {
        id: 'key_stormveil_undercroft', name: '王座密道钥匙', category: 'key', icon: 'item-key', shape: ['#'],
        dropSize: [0.24, 0.24, 0.24], description: '击败城堡之主所得，可开启王座后方通往崖底的地下密道',
    },
] as const

export const ITEM_DEFS: readonly ItemDef[] = ITEM_SPECS.map(spec => ({
    ...spec,
    maxStack: spec.maxStack !== undefined && Number.isSafeInteger(spec.maxStack) && spec.maxStack > 1
        ? spec.maxStack : 1,
}))

/** 读档以当前目录为准，超过上限的部分直接舍弃。 */
export const savedStackCount = (def: ItemDef, count: number): number =>
    Number.isFinite(count) ? Math.min(def.maxStack, Math.max(1, Math.floor(count))) : 1

/** 单件物品省略数量后缀，网格、详情和掉落物共用。 */
export const itemStackLabel = (name: string, count: number): string => count > 1 ? `${name} ×${count}` : name

export const findItemDef = (id: string | undefined): ItemDef | undefined =>
    id === undefined ? undefined : ITEM_DEFS.find(def => def.id === id)

export const isKnownItemId = (id: string): boolean => findItemDef(id) !== undefined

/** 物品 id → 本地化名称键（未知 id 回退数据 `name`） */
const ITEM_NAME_KEYS: Record<string, StringLocaleKey> = {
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
    armor_wolf_bone_tail: 'armor.wolf_bone_tail',
    armor_horse_leather_head: 'armor.horse_leather_head',
    armor_horse_leather_torso: 'armor.horse_leather_torso',
    armor_horse_leather_legs: 'armor.horse_leather_legs',
    armor_horse_leather_tail: 'armor.horse_leather_tail',
    armor_wyvern_bone_wing_claw: 'armor.wyvern_bone_wing_claw',
    armor_wyvern_bone_head: 'armor.wyvern_bone_head',
    armor_wyvern_bone_tail: 'armor.wyvern_bone_tail',
    armor_wyvern_bone_wing: 'armor.wyvern_bone_wing',
    armor_wyvern_bone_torso: 'armor.wyvern_bone_torso',
    armor_wyvern_bone_legs: 'armor.wyvern_bone_legs',
    limb_wolf_blue: 'limb.wolf_limb_blue',
    limb_wolf_red: 'limb.wolf_limb_red',
    limb_wolf_white: 'limb.wolf_limb_white',
    limb_horse_white: 'limb.horse_limb_white',
    limb_horse_black: 'limb.horse_limb_black',
    limb_horse_yellow: 'limb.horse_limb_yellow',
    limb_wyvern_white: 'limb.wyvern_limb_white',
    limb_wyvern_black: 'limb.wyvern_limb_black',
    limb_wyvern_red: 'limb.wyvern_limb_red',
    limb_wyvern_yellow: 'limb.wyvern_limb_yellow',
    limb_wyvern_purple: 'limb.wyvern_limb_purple',
    limb_wyvern_blue: 'limb.wyvern_limb_blue',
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
    consumable_flask: 'item.consumable_flask.name',
    consumable_flask_small: 'item.consumable_flask_small.name',
    consumable_flask_large: 'item.consumable_flask_large.name',
    material_stone: 'item.material_stone.name',
    key_rusted: 'item.key_rusted.name',
    key_stormveil_rusty: 'item.key_stormveil_rusty.name',
    key_stormveil_tower: 'item.key_stormveil_tower.name',
    key_stormveil_undercroft: 'item.key_stormveil_undercroft.name',
}

/** 物品 id → 本地化描述键（未知 id 回退数据 `description`） */
const ITEM_DESC_KEYS: Record<string, StringLocaleKey> = {
    weapon_short_sword: 'item.weapon_short_sword.desc',
    weapon_long_sword: 'item.weapon_long_sword.desc',
    weapon_heavy_sword: 'item.weapon_heavy_sword.desc',
    weapon_spear: 'item.weapon_spear.desc',
    weapon_war_hammer: 'item.weapon_war_hammer.desc',
    weapon_dual_axe: 'item.weapon_dual_axe.desc',
    weapon_shield_small: 'item.weapon_generic.desc',
    weapon_shield_medium: 'item.weapon_generic.desc',
    weapon_shield_large: 'item.weapon_generic.desc',
    weapon_longbow: 'item.weapon_longbow.desc',
    weapon_crossbow: 'item.weapon_crossbow.desc',
    weapon_staff: 'item.weapon_staff.desc',
    /* 新增武器 / 护甲共用类别描述键（数值由图鉴详情单独呈现） */
    weapon_shotgun: 'item.weapon_generic.desc',
    weapon_magic_wand: 'item.weapon_generic.desc',
    weapon_throwing_axe: 'item.weapon_generic.desc',
    weapon_grenade: 'item.weapon_generic.desc',
    weapon_molotov: 'item.weapon_generic.desc',
    weapon_throwing_dart: 'item.weapon_generic.desc',
    weapon_wolf_claw_blade: 'item.weapon_generic.desc',
    weapon_wolf_short_sword: 'item.weapon_generic.desc',
    weapon_wolf_long_sword: 'item.weapon_generic.desc',
    weapon_wyvern_wing_blade: 'item.weapon_generic.desc',
    armor_cloth_cap: 'item.armor_cloth_cap.desc',
    armor_iron_helmet: 'item.armor_iron_helmet.desc',
    armor_cloth_vest: 'item.armor_cloth_vest.desc',
    armor_iron_plate: 'item.armor_iron_plate.desc',
    armor_leather_armor: 'item.armor_leather_armor.desc',
    armor_iron_bracers: 'item.armor_iron_bracers.desc',
    armor_cloth_pants: 'item.armor_cloth_pants.desc',
    armor_iron_greaves: 'item.armor_iron_greaves.desc',
    armor_mage_hood: 'item.armor_generic.desc',
    armor_mage_robe: 'item.armor_generic.desc',
    armor_scale_mail: 'item.armor_generic.desc',
    armor_cloth_bracers: 'item.armor_generic.desc',
    armor_battle_bracers: 'item.armor_generic.desc',
    armor_mage_wraps: 'item.armor_generic.desc',
    armor_mage_leggings: 'item.armor_generic.desc',
    armor_swift_boots: 'item.armor_generic.desc',
    armor_wind_boots: 'item.armor_generic.desc',
    /* 非人形护甲 / 肢体 */
    armor_wolf_bone_head: 'item.armor_generic.desc',
    armor_wolf_bone_torso: 'item.armor_generic.desc',
    armor_wolf_bone_legs: 'item.armor_generic.desc',
    armor_wolf_bone_claw: 'item.armor_generic.desc',
    armor_wolf_bone_tail: 'item.armor_generic.desc',
    armor_horse_leather_head: 'item.armor_generic.desc',
    armor_horse_leather_torso: 'item.armor_generic.desc',
    armor_horse_leather_legs: 'item.armor_generic.desc',
    armor_horse_leather_tail: 'item.armor_generic.desc',
    armor_wyvern_bone_wing_claw: 'item.armor_generic.desc',
    armor_wyvern_bone_head: 'item.armor_generic.desc',
    armor_wyvern_bone_tail: 'item.armor_generic.desc',
    armor_wyvern_bone_wing: 'item.armor_generic.desc',
    armor_wyvern_bone_torso: 'item.armor_generic.desc',
    armor_wyvern_bone_legs: 'item.armor_generic.desc',
    limb_wolf_blue: 'item.limb_generic.desc',
    limb_wolf_red: 'item.limb_generic.desc',
    limb_wolf_white: 'item.limb_generic.desc',
    limb_horse_white: 'item.limb_generic.desc',
    limb_horse_black: 'item.limb_generic.desc',
    limb_horse_yellow: 'item.limb_generic.desc',
    limb_wyvern_white: 'item.limb_generic.desc',
    limb_wyvern_black: 'item.limb_generic.desc',
    limb_wyvern_red: 'item.limb_generic.desc',
    limb_wyvern_yellow: 'item.limb_generic.desc',
    limb_wyvern_purple: 'item.limb_generic.desc',
    limb_wyvern_blue: 'item.limb_generic.desc',
    item_breath_fireball: 'item.item_breath_fireball.desc',
    item_breath_lightning: 'item.item_breath_lightning.desc',
    item_breath_laser: 'item.item_breath_laser.desc',
    block_common: 'item.block_common.desc',
    block_destruction: 'item.block_destruction.desc',
    block_burning: 'item.block_burning.desc',
    block_magnet: 'item.block_magnet.desc',
    block_elasticity: 'item.block_elasticity.desc',
    block_water: 'item.block_water.desc',
    consumable_flask: 'item.consumable_flask.desc',
    consumable_flask_small: 'item.consumable_flask.desc',
    consumable_flask_large: 'item.consumable_flask.desc',
    material_stone: 'item.material_stone.desc',
    key_rusted: 'item.key_rusted.desc',
    key_stormveil_rusty: 'item.key_stormveil_rusty.desc',
    key_stormveil_tower: 'item.key_stormveil_tower.desc',
    key_stormveil_undercroft: 'item.key_stormveil_undercroft.desc',
}

/** 物品本地化显示名（未知 id 回退数据 `name`，未知 def 回退 id 文本由调用方处理） */
export const itemDisplayName = (def: ItemDef): string => {
    const key = def.nameKey ?? ITEM_NAME_KEYS[def.id]
    return key === undefined ? def.name : translate(key)
}

/** 物品本地化描述（未知 id 回退数据 `description`） */
export const itemDisplayDescription = (def: ItemDef): string => {
    const key = def.descriptionKey ?? ITEM_DESC_KEYS[def.id]
    return key === undefined ? def.description : translate(key)
}
/** 已取得的旧物品沿用原占格，拖拽和详情可使用同一视图。 */
export const itemFootprint = (def: ItemDef, legacyFootprint?: boolean): readonly string[] =>
    legacyFootprint ? def.legacyShape ?? def.shape : def.shape

export const itemWithFootprint = (def: ItemDef, legacyFootprint?: boolean): ItemDef =>
    legacyFootprint && def.legacyShape !== undefined ? {...def, shape: def.legacyShape} : def
