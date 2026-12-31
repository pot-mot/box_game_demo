/**
 * 游玩模式文案域（HUD / 死亡 / 背包 / 箱子 / 地图）。
 * 由 `src/i18n/index.ts` 聚合进 `MainLocale`；中文表 `playZh`、英文表 `playEn` 必须结构一致。
 */
export type PlayLocale = {
    'play.hud.hp': string
    'play.hud.poise': string
    'play.hud.stamina': string
    'play.hud.guard': string
    'play.hud.charge': string
    'play.hud.timers': string
    'play.hud.skills': string
    'play.hud.col.action': string
    'play.hud.col.recovery': string
    'play.hud.col.cooldown': string
    'play.hud.loadout': (weapon: string, hold: string) => string
    'play.hud.charge_pct': (pct: string) => string
    'play.hud.state': (name: string, time: string) => string
    'play.debug.title': string
    'play.debug.position': (x: string, y: string, z: string) => string
    'play.debug.facing': (deg: string) => string
    'play.debug.camera': (yaw: string, pitch: string) => string
    'play.death.title': string
    'play.death.restart': string
    'play.death.menu': string
    'play.touch.move': string
    'play.touch.bag': string
    'play.touch.gear': string
    'play.inventory.title': string
    'play.inventory.load': string
    'play.inventory.stats': string
    'play.inventory.physical_attack': string
    'play.inventory.magic_attack': string
    'play.inventory.physical_defense': string
    'play.inventory.magic_defense': string
    'play.inventory.jump': string
    'play.inventory.sprint': string
    'play.inventory.distance_unit': string
    'play.inventory.speed_unit': string
    'play.inventory.weight': string
    'play.inventory.light': string
    'play.inventory.normal': string
    'play.inventory.heavy': string
    'play.inventory.burdened': string
    'play.inventory.overload': string
    'play.inventory.unequip_full': string
    'play.inventory.detail_hint': string
    'play.inventory.category': string
    'play.inventory.cells': string
    'play.inventory.limit': string
    'play.inventory.form': string
    'play.inventory.slot': string
    'play.inventory.type': string
    'play.inventory.force': string
    'play.inventory.defense': string
    'play.inventory.attack': string
    'play.inventory.speed': string
    'play.inventory.poise': string
    'play.inventory.projectile': string
    'play.inventory.equip': string
    'play.inventory.use': string
    'play.inventory.carry': string
    'play.inventory.cancel_carry': string
    'play.inventory.assign_consumable': string
    'play.inventory.consumable_slots': string
    'play.inventory.empty_item_slot': string
    'play.inventory.restore_health': string
    'play.inventory.extra_jumps': string
    'play.inventory.fall_damage': string
    'play.inventory.jump_height': string
    'play.inventory.rotate': string
    'play.inventory.rotation_blocked': string
    'play.inventory.equip_hand': (hand: string) => string
    'play.inventory.unequip': string
    'play.inventory.equipped': string
    'play.inventory.drop': string
    'play.container.title': string
    'play.container.player': string
    'play.container.chest': string
    'play.container.hint': string
    'play.container.quantity': string
    'play.container.moveOut': string
    'play.container.full': string
    'play.container.close': string
    'play.container.named': (id: string) => string
    'play.map.title': string
    'play.map.hint': string
    'play.hotbar.roll': string
    'play.prompt.interact': (text: string, key: string) => string
    'play.prompt.switch': (prev: string, next: string) => string
}

export const playZh: PlayLocale = {
    'play.debug.title': '调试信息',
    'play.debug.position': (x, y, z) => `坐标: ${x}, ${y}, ${z}`,
    'play.debug.facing': (deg) => `朝向: ${deg}°`,
    'play.debug.camera': (yaw, pitch) => `相机: 偏航 ${yaw}°  俯仰 ${pitch}°`,
    'play.hud.hp': '玩家生命',
    'play.hud.poise': '韧性',
    'play.hud.stamina': '体力',
    'play.hud.guard': '格挡',
    'play.hud.charge': '蓄力',
    'play.hud.timers': '计时器',
    'play.hud.skills': '技能',
    'play.hud.col.action': '动作',
    'play.hud.col.recovery': '恢复',
    'play.hud.col.cooldown': '冷却',
    'play.hud.loadout': (weapon, hold) => `${weapon} · ${hold}（Ctrl 切换）`,
    'play.hud.charge_pct': (pct) => `蓄力 ${pct}%`,
    'play.hud.state': (name, time) => `状态: ${name}  ${time}s`,
    'play.death.title': '你死了',
    'play.death.restart': '重新开始',
    'play.death.menu': '返回菜单',
    'play.touch.move': '移动',
    'play.touch.bag': '背包',
    'play.touch.gear': '装备',
    'play.inventory.title': '背包 / 装备',
    'play.inventory.load': '负重',
    'play.inventory.stats': '角色属性',
    'play.inventory.physical_attack': '物攻',
    'play.inventory.magic_attack': '魔攻',
    'play.inventory.physical_defense': '物防',
    'play.inventory.magic_defense': '魔防',
    'play.inventory.jump': '跳跃力',
    'play.inventory.sprint': '奔跑速度',
    'play.inventory.distance_unit': '格',
    'play.inventory.speed_unit': '格/秒',
    'play.inventory.weight': '重量',
    'play.inventory.light': '轻盈',
    'play.inventory.normal': '普通',
    'play.inventory.heavy': '较重',
    'play.inventory.burdened': '沉重',
    'play.inventory.overload': '超出负重上限',
    'play.inventory.unequip_full': '背包空间不足，无法卸下装备。请先腾出足够的连续空格。',
    'play.inventory.detail_hint': '点击物品查看详情',
    'play.inventory.category': '类别',
    'play.inventory.cells': '占用格数',
    'play.inventory.limit': '堆叠上限',
    'play.inventory.form': '适用体形',
    'play.inventory.slot': '装备部位',
    'play.inventory.type': '伤害类型',
    'play.inventory.force': '击退力',
    'play.inventory.defense': '防御',
    'play.inventory.attack': '攻击加成',
    'play.inventory.speed': '移动速度',
    'play.inventory.poise': '韧性加成',
    'play.inventory.projectile': '弹速',
    'play.inventory.equip': '装备',
    'play.inventory.use': '使用',
    'play.inventory.carry': '携带',
    'play.inventory.cancel_carry': '取消',
    'play.inventory.assign_consumable': '拖入或选中后点击槽位，右键清除',
    'play.inventory.consumable_slots': '消耗品槽',
    'play.inventory.empty_item_slot': '空道具槽',
    'play.inventory.restore_health': '恢复生命',
    'play.inventory.extra_jumps': '额外跳跃次数',
    'play.inventory.fall_damage': '坠落伤害',
    'play.inventory.jump_height': '跳跃高度',
    'play.inventory.rotate': '旋转',
    'play.inventory.rotation_blocked': '原位旋转空间不足，请先移动物品。',
    'play.inventory.equip_hand': (hand) => `装备到${hand}`,
    'play.inventory.unequip': '卸下',
    'play.inventory.equipped': '已装备',
    'play.inventory.drop': '丢弃',
    'play.container.title': '箱子',
    'play.container.player': '背包',
    'play.container.chest': '箱子',
    'play.container.hint': '单击指定数量，双击快速转移，拖到同类物品上合并，拖拽时按 R 旋转',
    'play.container.quantity': '移出数量',
    'play.container.moveOut': '移出',
    'play.container.full': '目标空间不足，请先腾出空间。',
    'play.container.close': '关闭',
    'play.container.named': (id) => `箱子 #${id}`,
    'play.map.title': '地图',
    'play.map.hint': '点击已解锁的传送点进行传送',
    'play.hotbar.roll': '翻滚',
    'play.prompt.switch': (prev, next) => `滚轮或 ${prev} / ${next} 切换目标`,
    'play.prompt.interact': (text, key) => `[${key}] ${text}`,
}

export const playEn: PlayLocale = {
    'play.debug.title': 'DEBUG',
    'play.debug.position': (x, y, z) => `POS: ${x}, ${y}, ${z}`,
    'play.debug.facing': (deg) => `FACING: ${deg}°`,
    'play.debug.camera': (yaw, pitch) => `CAM: yaw ${yaw}°  pitch ${pitch}°`,
    'play.hud.hp': 'PLAYER HP',
    'play.hud.poise': 'POISE',
    'play.hud.stamina': 'STAMINA',
    'play.hud.guard': 'GUARD',
    'play.hud.charge': 'CHARGE',
    'play.hud.timers': 'TIMERS',
    'play.hud.skills': 'SKILLS',
    'play.hud.col.action': 'Action',
    'play.hud.col.recovery': 'Recovery',
    'play.hud.col.cooldown': 'Cooldown',
    'play.hud.loadout': (weapon, hold) => `${weapon} · ${hold} (Ctrl to switch)`,
    'play.hud.charge_pct': (pct) => `CHARGE ${pct}%`,
    'play.hud.state': (name, time) => `ST: ${name}  ${time}s`,
    'play.death.title': 'YOU DIED',
    'play.death.restart': 'Restart',
    'play.death.menu': 'Back to Menu',
    'play.touch.move': 'Move',
    'play.touch.bag': 'Bag',
    'play.touch.gear': 'Gear',
    'play.inventory.title': 'Inventory / Equipment',
    'play.inventory.load': 'Load',
    'play.inventory.stats': 'Attributes',
    'play.inventory.physical_attack': 'Physical ATK',
    'play.inventory.magic_attack': 'Magic ATK',
    'play.inventory.physical_defense': 'Physical DEF',
    'play.inventory.magic_defense': 'Magic DEF',
    'play.inventory.jump': 'Jump height',
    'play.inventory.sprint': 'Sprint speed',
    'play.inventory.distance_unit': 'm',
    'play.inventory.speed_unit': 'm/s',
    'play.inventory.weight': 'Weight',
    'play.inventory.light': 'Light',
    'play.inventory.normal': 'Normal',
    'play.inventory.heavy': 'Heavy',
    'play.inventory.burdened': 'Burdened',
    'play.inventory.overload': 'Over capacity',
    'play.inventory.unequip_full': 'Not enough inventory space to unequip. Clear a large enough area first.',
    'play.inventory.detail_hint': 'Click an item for details',
    'play.inventory.category': 'Category',
    'play.inventory.cells': 'Cells occupied',
    'play.inventory.limit': 'Stack limit',
    'play.inventory.form': 'Body form',
    'play.inventory.slot': 'Slots',
    'play.inventory.type': 'Damage type',
    'play.inventory.force': 'Knockback',
    'play.inventory.defense': 'Defense',
    'play.inventory.attack': 'Attack bonus',
    'play.inventory.speed': 'Move speed',
    'play.inventory.poise': 'Poise bonus',
    'play.inventory.projectile': 'Projectile speed',
    'play.inventory.equip': 'Equip',
    'play.inventory.use': 'Use',
    'play.inventory.carry': 'Carry',
    'play.inventory.cancel_carry': 'Remove from slots',
    'play.inventory.assign_consumable': 'Drag here or select an item and click a slot. Right-click to clear.',
    'play.inventory.consumable_slots': 'Consumable slots',
    'play.inventory.empty_item_slot': 'Empty item slot',
    'play.inventory.restore_health': 'Health restored',
    'play.inventory.extra_jumps': 'Extra jumps',
    'play.inventory.fall_damage': 'Fall damage',
    'play.inventory.jump_height': 'Jump height',
    'play.inventory.rotate': 'Rotate',
    'play.inventory.rotation_blocked': 'Not enough room to rotate here. Move the item first.',
    'play.inventory.equip_hand': (hand) => `Equip to ${hand}`,
    'play.inventory.unequip': 'Unequip',
    'play.inventory.equipped': 'Equipped',
    'play.inventory.drop': 'Drop',
    'play.container.title': 'Chest',
    'play.container.player': 'Inventory',
    'play.container.chest': 'Chest',
    'play.container.hint': 'Click to choose quantity, double-click to transfer, drag onto a matching stack to merge, or press R while dragging to rotate',
    'play.container.quantity': 'Quantity',
    'play.container.moveOut': 'Move out',
    'play.container.full': 'Free up space in the destination first.',
    'play.container.close': 'Close',
    'play.container.named': (id) => `Chest #${id}`,
    'play.map.title': 'Map',
    'play.map.hint': 'Click an unlocked teleport point to travel',
    'play.hotbar.roll': 'Roll',
    'play.prompt.switch': (prev, next) => `Scroll or press ${prev} / ${next} to switch targets`,
    'play.prompt.interact': (text, key) => `[${key}] ${text}`,
}
