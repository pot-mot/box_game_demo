import {itemDescriptionsZh, itemDescriptionsEn, type ItemDescriptionLocale} from './item_descriptions.ts'
import {creatureLimbZh, creatureLimbEn, type CreatureLimbLocale} from './creature_limbs.ts'

/**
 * 数据目录文案域（物品目录 / 装备槽位）。
 * 由 `src/i18n/index.ts` 聚合进 `MainLocale`；中文表 `catalogZh`、英文表 `catalogEn` 必须结构一致。
 */
export type CatalogLocale = CreatureLimbLocale & ItemDescriptionLocale & {
    'item_category.weapon': string
    'item_category.armor': string
    'item_category.limb': string
    'item_category.breath': string
    'item_category.block': string
    'item_category.consumable': string
    'item_category.material': string
    'item_category.key': string
    'equip_slot.main_hand': string
    'equip_slot.off_hand': string
    'equip_slot.head': string
    'equip_slot.chest': string
    'equip_slot.arms': string
    'equip_slot.legs': string
    'equip_slot.breath': string
    'equip_slot.claw': string
    'equip_slot.torso': string
    'equip_slot.tail': string
    'equip_slot.hooves': string
    'equip_slot.wing_claw': string
    'equip_slot.wing': string
    'item.weapon_short_sword.name': string
    'item.item_breath_fireball.name': string
    'item.item_breath_lightning.name': string
    'item.item_breath_laser.name': string
    'item.weapon_long_sword.name': string
    'item.weapon_heavy_sword.name': string
    'item.weapon_spear.name': string
    'item.weapon_war_hammer.name': string
    'item.weapon_dual_axe.name': string
    'item.weapon_longbow.name': string
    'item.weapon_crossbow.name': string
    'item.weapon_staff.name': string
    'item.armor_cloth_cap.name': string
    'item.armor_iron_helmet.name': string
    'item.armor_cloth_vest.name': string
    'item.armor_iron_plate.name': string
    'item.armor_leather_armor.name': string
    'item.armor_iron_bracers.name': string
    'item.armor_cloth_pants.name': string
    'item.armor_iron_greaves.name': string
    'item.block_common.name': string
    'item.block_destruction.name': string
    'item.block_burning.name': string
    'item.block_magnet.name': string
    'item.block_elasticity.name': string
    'item.block_water.name': string
    'item.block_air.name': string
    'item.block_force_field.name': string
    'item.consumable_flask.name': string
    'item.consumable_flask_small.name': string
    'item.consumable_flask_large.name': string
    'item.material_stone.name': string
    'item.key_rusted.name': string
    'item.key_stormveil_rusty.name': string
    'item.key_stormveil_tower.name': string
    'item.key_stormveil_undercroft.name': string
}

export const catalogZh: CatalogLocale = {
    ...creatureLimbZh,
    ...itemDescriptionsZh,
    'item_category.weapon': '武器',
    'item_category.armor': '护甲',
    'item_category.limb': '肢体',
    'item_category.breath': '龙息',
    'item_category.block': '方块',
    'item_category.consumable': '消耗品',
    'item_category.material': '材料',
    'item_category.key': '关键物品',
    'equip_slot.main_hand': '主手',
    'equip_slot.off_hand': '副手',
    'equip_slot.head': '头部',
    'equip_slot.chest': '躯干',
    'equip_slot.arms': '手臂',
    'equip_slot.legs': '腿部',
    'equip_slot.breath': '吐息',
    'equip_slot.claw': '爪部',
    'equip_slot.torso': '躯干',
    'equip_slot.tail': '尾部',
    'equip_slot.hooves': '蹄部',
    'equip_slot.wing_claw': '翼爪',
    'equip_slot.wing': '翼部',
    'item.weapon_short_sword.name': '短剑',
    'item.item_breath_fireball.name': '火球吐息',
    'item.item_breath_lightning.name': '雷电吐息',
    'item.item_breath_laser.name': '激光吐息',
    'item.weapon_long_sword.name': '长剑',
    'item.weapon_heavy_sword.name': '巨剑',
    'item.weapon_spear.name': '长枪',
    'item.weapon_war_hammer.name': '战锤',
    'item.weapon_dual_axe.name': '战斧',
    'item.weapon_longbow.name': '长弓',
    'item.weapon_crossbow.name': '弩',
    'item.weapon_staff.name': '法杖',
    'item.armor_cloth_cap.name': '布帽',
    'item.armor_iron_helmet.name': '铁盔',
    'item.armor_cloth_vest.name': '布衣',
    'item.armor_iron_plate.name': '铁板甲',
    'item.armor_leather_armor.name': '皮甲',
    'item.armor_iron_bracers.name': '铁护腕',
    'item.armor_cloth_pants.name': '布裤',
    'item.armor_iron_greaves.name': '铁护胫',
    'item.block_common.name': '普通方块',
    'item.block_destruction.name': '可破坏方块',
    'item.block_burning.name': '燃烧方块',
    'item.block_magnet.name': '磁力方块',
    'item.block_elasticity.name': '弹性方块',
    'item.block_water.name': '水方块',
    'item.block_air.name': '风方块',
    'item.block_force_field.name': '力场方块',
    'item.consumable_flask.name': '中回复药',
    'item.consumable_flask_small.name': '小回复药',
    'item.consumable_flask_large.name': '大回复药',
    'item.material_stone.name': '石块',
    'item.key_rusted.name': '锈蚀钥匙',
    'item.key_stormveil_rusty.name': '史东薇尔锈蚀门匙',
    'item.key_stormveil_tower.name': '钟塔旧钥匙',
    'item.key_stormveil_undercroft.name': '王座密道钥匙',
}

export const catalogEn: CatalogLocale = {
    ...creatureLimbEn,
    ...itemDescriptionsEn,
    'item_category.weapon': 'Weapon',
    'item_category.armor': 'Armor',
    'item_category.limb': 'Limb',
    'item_category.breath': 'Dragon Breath',
    'item_category.block': 'Block',
    'item_category.consumable': 'Consumable',
    'item_category.material': 'Material',
    'item_category.key': 'Key Item',
    'equip_slot.main_hand': 'Main Hand',
    'equip_slot.off_hand': 'Off Hand',
    'equip_slot.head': 'Head',
    'equip_slot.chest': 'Chest',
    'equip_slot.arms': 'Arms',
    'equip_slot.legs': 'Legs',
    'equip_slot.breath': 'Breath',
    'equip_slot.claw': 'Claw',
    'equip_slot.torso': 'Torso',
    'equip_slot.tail': 'Tail',
    'equip_slot.hooves': 'Hooves',
    'equip_slot.wing_claw': 'Wing Claw',
    'equip_slot.wing': 'Wing',
    'item.weapon_short_sword.name': 'Short Sword',
    'item.item_breath_fireball.name': 'Fireball Breath',
    'item.item_breath_lightning.name': 'Lightning Breath',
    'item.item_breath_laser.name': 'Laser Breath',
    'item.weapon_long_sword.name': 'Long Sword',
    'item.weapon_heavy_sword.name': 'Heavy Sword',
    'item.weapon_spear.name': 'Spear',
    'item.weapon_war_hammer.name': 'War Hammer',
    'item.weapon_dual_axe.name': 'Battle Axe',
    'item.weapon_longbow.name': 'Longbow',
    'item.weapon_crossbow.name': 'Crossbow',
    'item.weapon_staff.name': 'Staff',
    'item.armor_cloth_cap.name': 'Cloth Cap',
    'item.armor_iron_helmet.name': 'Iron Helmet',
    'item.armor_cloth_vest.name': 'Cloth Vest',
    'item.armor_iron_plate.name': 'Iron Plate',
    'item.armor_leather_armor.name': 'Leather Armor',
    'item.armor_iron_bracers.name': 'Iron Bracers',
    'item.armor_cloth_pants.name': 'Cloth Pants',
    'item.armor_iron_greaves.name': 'Iron Greaves',
    'item.block_common.name': 'Common Block',
    'item.block_destruction.name': 'Breakable Block',
    'item.block_burning.name': 'Burning Block',
    'item.block_magnet.name': 'Magnet Block',
    'item.block_elasticity.name': 'Elastic Block',
    'item.block_water.name': 'Water Block',
    'item.block_air.name': 'Wind Block',
    'item.block_force_field.name': 'Force Field Block',
    'item.consumable_flask.name': 'Medium Healing Flask',
    'item.consumable_flask_small.name': 'Small Healing Flask',
    'item.consumable_flask_large.name': 'Large Healing Flask',
    'item.material_stone.name': 'Stone',
    'item.key_rusted.name': 'Rusted Key',
    'item.key_stormveil_rusty.name': 'Stormveil Rusty Key',
    'item.key_stormveil_tower.name': 'Old Bell-Tower Key',
    'item.key_stormveil_undercroft.name': 'Throne Undercroft Key',
}
