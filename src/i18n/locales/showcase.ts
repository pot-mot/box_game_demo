/**
 * 展示模式文案域。
 * 由 `src/i18n/index.ts` 聚合进 `MainLocale`；中文表 `showcaseZh`、英文表 `showcaseEn` 必须结构一致。
 */
export type ShowcaseLocale = {
    /* ── 二级菜单 ── */
    'showcase.menu.title': string
    'showcase.menu.subtitle': string
    'showcase.back_menu': string
    'showcase.module.actions.title': string
    'showcase.module.actions.desc': string
    'showcase.module.appearance.title': string
    'showcase.module.appearance.desc': string
    'showcase.module.ai_terrain.title': string
    'showcase.module.ai_terrain.desc': string
    'showcase.module.grounding.title': string
    'showcase.module.grounding.desc': string
    'showcase.grounding.form': string
    'showcase.grounding.slope': string
    'showcase.grounding.walk': string
    'showcase.grounding.stance': string
    'showcase.grounding.phase': string
    'showcase.grounding.limb': string
    'showcase.grounding.locked': string
    'showcase.grounding.contact': string
    'showcase.grounding.bones': string
    'showcase.grounding.reset': string
    'showcase.grounding.hint': string
    'showcase.module.terrain.title': string
    'showcase.module.terrain.desc': string
    'showcase.terrain.show_sockets': string
    'showcase.terrain.show_anchors': string
    'showcase.module.interactables.title': string
    'showcase.module.interactables.desc': string
    'showcase.module.catalog.title': string
    'showcase.module.catalog.desc': string
    'showcase.module.inventory.title': string
    'showcase.module.inventory.desc': string
    'showcase.module.humanoid_v2.title': string
    'showcase.module.humanoid_v2.desc': string
    'showcase.v2.rest': string
    'showcase.v2.elbow': string
    'showcase.v2.squat': string
    'showcase.v2.sword': string
    'showcase.v2.explore': string
    'showcase.v2.combat': string
    'showcase.v2.close': string
    'showcase.v2.loading': string
    'showcase.v2.error': string

    /* ── 主面板 ── */
    'showcase.title': string
    'showcase.subtitle': string
    'showcase.preview.open': string
    'showcase.preview.close': string
    'showcase.preview.light': string
    'showcase.preview.heavy': string
    'showcase.preview.air': string
    'showcase.preview.combo': string
    'showcase.preview.charge': string
    'showcase.preview.chargeSegment': string
    'showcase.preview.takeoff': string
    'showcase.preview.fall': string
    'showcase.preview.ready': string
    'showcase.preview.return': string
    'showcase.preview.windup': string
    'showcase.preview.strike': string
    'showcase.preview.recovery': string
    'showcase.preview.spin': string
    'showcase.preview.draw': string
    'showcase.preview.aim': string
    'showcase.preview.release': string
    'showcase.preview.charging': string
    'showcase.preview.done': string
    'showcase.preview.front': string
    'showcase.preview.side': string
    'showcase.preview.angle': string
    'showcase.preview.loop': string
    'showcase.preview.prev': string
    'showcase.preview.next': string
    'showcase.preview.play': string
    'showcase.preview.hint': string
    'showcase.preview.timeline': string
    'showcase.preview.rate': string
    'showcase.preview.segment': string
    'showcase.preview.zoom': string
    'showcase.preview.failed': string
    'showcase.preview.recording': string
    'showcase.preview.repeat': string
    'showcase.preview.lightCombo': string
    'showcase.preview.heavyCombo': string
    'showcase.preview.hold': string
    'showcase.preview.seconds': string
    'showcase.preview.holding': string
    'showcase.preview.environment': string
    'showcase.preview.ground': string
    'showcase.preview.swim': string
    'showcase.preview.jump': string
    'showcase.preview.flight': string
    'showcase.preview.distance': string
    'showcase.preview.view': string
    'showcase.preview.hz': string
    'showcase.preview.empty': string
    'showcase.preview.live': string
    'showcase.preview.damage': string
    'showcase.preview.flinch': string
    'showcase.preview.miss': string
    'showcase.preview.hit': string
    'showcase.pause': string
    'showcase.resume': string
    'showcase.step': string
    'showcase.focus_none': string
    'showcase.unfocus': string
    'showcase.total_progress': string
    'showcase.timer.action': string
    'showcase.timer.recovery': string
    'showcase.timer.cooldown': string
    'showcase.action.regular': string
    'showcase.action.title': string

    /* ── 角色状态（列表行） ── */
    'showcase.status.idle': string
    'showcase.status.blocking': string
    'showcase.status.charging': string
    'showcase.status.shooting': string
    'showcase.status.stand_walk': string
    'showcase.status.action': string
    'showcase.status.hit': (current: number, total: number) => string

    /* ── 聚焦详情卡 ── */
    'showcase.detail.status_idle': string
    'showcase.detail.status_floating': string
    'showcase.detail.status_blocking': string
    'showcase.detail.status_charging': string
    'showcase.detail.combo': (current: number, total: number) => string
    'showcase.detail.ranged': string
    'showcase.detail.phase_none': string
    'showcase.detail.phase_charging': string
    'showcase.detail.phase_done': (percent: string) => string
    'showcase.detail.phase_running': (name: string, percent: string) => string
    'showcase.detail.link_none': string
    'showcase.detail.link_charging': string
    'showcase.detail.link': (link: string) => string

    /* ── 连段衔接方式（`LINK_LABELS`） ── */
    'showcase.link.first': string
    'showcase.link.advance': string
    'showcase.link.restart': string
    'showcase.link.none': string

    /* ── 头顶标签副名 ── */
    'showcase.weapon.melee_subtitle': (hold: string) => string
    'showcase.weapon.ranged': string
    'showcase.extra.race_limb': string
    'showcase.extra.armor_set': string
    /* ── 非人形体形全套装备展示副名 ── */
    'showcase.creature_set.limb': string
    'showcase.creature_set.weapon': string
    /* ── 展示台体形 Tab / 调试开关 ── */
    'showcase.tab.humanoid': string
    'showcase.tab.wyvern': string
    'showcase.tab.horse': string
    'showcase.tab.wolf': string
    'showcase.debug.title': string
    'showcase.debug.collision': string
    'showcase.debug.hurt': string
    'showcase.debug.attack': string

    /* ── 种族 / 套装展示名（`constants.ts` 的本地常量） ── */
    'showcase.race.skeleton': string
    'showcase.race.orc': string
    'showcase.race.elf': string
    'showcase.armor_set.iron': string
    'showcase.armor_set.mage': string
    'showcase.armor_set.wind': string
    /* ── 整套护甲展示名（外观图鉴以整套预览） ── */
    'showcase.set.cloth': string
    'showcase.set.leather': string
    'showcase.set.iron': string
    'showcase.set.scale': string
    'showcase.set.stone': string
    'showcase.set.mage': string

    /* ── 外观图鉴 ── */
    'showcase.appearance.armor_stat': (slot: string, physical: string, magic: string, speed: string) => string

    /* ── AI 行为 × 复杂地形 ── */
    'showcase.ai.title': string
    'showcase.ai.subtitle': string
    'showcase.ai.reset': string
    'showcase.ai.generation': string
    'showcase.ai.faction_count': string
    'showcase.ai.minimum': string
    'showcase.ai.maximum': string
    'showcase.ai.random_equipment': string
    'showcase.ai.random_limbs': string
    'showcase.ai.invalid_generation': (capacity: number) => string
    'showcase.ai.details': string
    'showcase.ai.health': string
    'showcase.ai.status': string
    'showcase.ai.armor': string
    'showcase.ai.limbs': string
    'showcase.ai.none': string

    /* ── 复杂地形与建筑 ── */
    'showcase.terrain.title': string
    'showcase.terrain.subtitle': string
    'showcase.terrain.generator': string
    'showcase.terrain.reseed': string
    'showcase.terrain.recipes': string
    'showcase.terrain.building': string
    'showcase.terrain.seed': string
    'showcase.terrain.size': string
    'showcase.terrain.ops_per_step': string
    'showcase.terrain.regenerate': string
    'showcase.terrain.step': string
    'showcase.terrain.play': string
    'showcase.terrain.pause': string
    'showcase.terrain.reset': string
    'showcase.terrain.progress': (done: string, total: string) => string
    'showcase.terrain.mode_single': string
    'showcase.terrain.mode_gallery': string
    'showcase.terrain.spawn_now': string
    'showcase.terrain.prefab_pack': string

    /* ── 交互物交互效果 ── */
    'showcase.interact.title': string
    'showcase.interact.subtitle': string
    'showcase.interact.activate': string
    'showcase.interact.kill': string
    'showcase.interact.reset': string
    'showcase.interact.hint': string
    'showcase.interact.show_ranges': string
    'showcase.interact.controls': string
    'showcase.interact.event_save': string
    'showcase.interact.event_teleport': string
    'showcase.interact.one_way_door': string
    'showcase.interact.locked_door': string
    'showcase.interact.kick_ladder': string
    'showcase.interact.event_pickup_key': string
    'showcase.interact.event_unlock': string
    'showcase.interact.event_locked': string
    'showcase.interact.event_one_way_blocked': string

    /* ── 背包与格子交互 ── */
    'showcase.inventory.controls': string
    'showcase.inventory.hint': string
    'showcase.inventory.open': string
    'showcase.inventory.refresh': string
    'showcase.inventory.scatter': string
    'showcase.inventory.settings': string
    'showcase.inventory.hide_limbs': string
    'showcase.inventory.bag_size': string
    'showcase.inventory.chest_size': string
    'showcase.inventory.width': string
    'showcase.inventory.height': string
    'showcase.inventory.apply': string
    'showcase.inventory.resize_hint': string
    'showcase.inventory.event_chest': string

    /* ── 全物品图鉴 ── */
    'showcase.catalog.form': string
    'showcase.catalog.title': string
    'showcase.catalog.subtitle': string
    'showcase.catalog.hint': string
    'showcase.catalog.try_on': string
    'showcase.catalog.all': string
}

export const showcaseZh: ShowcaseLocale = {
    /* ── 二级菜单 ── */
    'showcase.menu.title': '展示模式',
    'showcase.menu.subtitle': '选择要展示的子系统',
    'showcase.back_menu': '返回展示菜单',
    'showcase.module.actions.title': '攻击模组展示',
    'showcase.module.actions.desc': '全武器攻击动作 / 连段 / 蓄力与持握模式时序复现',
    'showcase.module.appearance.title': '装备与外观',
    'showcase.module.appearance.desc': '种族肢体 / 全护甲套 / 龙狼马全套装备图鉴（非攻击动作可切换）',
    'showcase.module.ai_terrain.title': 'AI 与复杂地形',
    'showcase.module.ai_terrain.desc': '可配置阵营和角色，在起伏地形中观察寻路、跳跃和战斗',
    'showcase.module.grounding.title': '角色贴地与碰撞',
    'showcase.module.grounding.desc': '在斜坡上切换四种体形，调整步态支撑曲线并检查碰撞与锁脚',
    'showcase.grounding.form': '体形',
    'showcase.grounding.slope': '坡度',
    'showcase.grounding.walk': '往返行走',
    'showcase.grounding.stance': '支撑相占比',
    'showcase.grounding.phase': '相位偏移',
    'showcase.grounding.limb': '支撑肢体',
    'showcase.grounding.locked': '锁定数',
    'showcase.grounding.contact': '支撑点与法线',
    'showcase.grounding.bones': '肢体骨架',
    'showcase.grounding.reset': '恢复动作默认值',
    'showcase.grounding.hint': '调整只用于本次预览。横轴为步态进度，纵轴为支撑权重。',
    'showcase.module.terrain.title': '复杂地形、建筑与预制体',
    'showcase.module.terrain.desc': 'FBM 起伏地形 + 全建筑配方与模块化预制结构（支持单独生成、逐块回放与风格图鉴全景）',
    'showcase.module.interactables.title': '交互物',
    'showcase.module.interactables.desc': '全套交互物：门 / 单向门 / 锁钥门与钥匙 / 常规梯与踢落梯 / 闸门 / 升降梯 / 开关 / 宝箱 / 传送 / 存档',
    'showcase.module.catalog.title': '全物品图鉴',
    'showcase.module.catalog.desc': '浏览物品，试穿不同体形的装备',
    'showcase.module.inventory.title': '背包与格子交互',
    'showcase.module.inventory.desc': '俄罗斯方块背包交互 + 可操作玩家走近开箱',
    'showcase.module.humanoid_v2.title': '人形 V2 关节预览',
    'showcase.module.humanoid_v2.desc': '对照静止、屈肘、深蹲与双手持剑',
    'showcase.v2.rest': '静止',
    'showcase.v2.elbow': '右肘',
    'showcase.v2.squat': '深蹲',
    'showcase.v2.sword': '双手持剑',
    'showcase.v2.explore': '探索 30%',
    'showcase.v2.combat': '战斗 40%',
    'showcase.v2.close': '近看',
    'showcase.v2.loading': '正在加载人形模型',
    'showcase.v2.error': '模型加载失败，请返回重试',

    /* ── 主面板 ── */
    'showcase.title': '攻击动作展示台',
    'showcase.subtitle': '全武器攻击阶段动画 · 连段衔接时序复现',
    'showcase.preview.open': '逐帧预览',
    'showcase.preview.close': '关闭',
    'showcase.preview.light': '轻击',
    'showcase.preview.heavy': '重击',
    'showcase.preview.air': '空中攻击',
    'showcase.preview.combo': '完整连招',
    'showcase.preview.charge': '蓄力',
    'showcase.preview.chargeSegment': '选择要设置蓄力的招式',
    'showcase.preview.takeoff': '起跳',
    'showcase.preview.fall': '下落',
    'showcase.preview.ready': '准备',
    'showcase.preview.return': '回待机',
    'showcase.preview.windup': '前摇',
    'showcase.preview.strike': '挥击',
    'showcase.preview.recovery': '后摇',
    'showcase.preview.spin': '回旋',
    'showcase.preview.draw': '起手',
    'showcase.preview.aim': '瞄准',
    'showcase.preview.release': '释放',
    'showcase.preview.charging': '蓄力',
    'showcase.preview.done': '收势',
    'showcase.preview.front': '正面',
    'showcase.preview.side': '侧面',
    'showcase.preview.angle': '斜视',
    'showcase.preview.loop': '循环当前阶段',
    'showcase.preview.prev': '上一帧',
    'showcase.preview.next': '下一帧',
    'showcase.preview.play': '播放',
    'showcase.preview.hint': '点击阶段单独播放，再点取消 · ← → 逐帧 · Shift 跳 5 帧 · 空格播放或暂停',
    'showcase.preview.timeline': '动作进度',
    'showcase.preview.rate': '播放速度',
    'showcase.preview.segment': '攻击段',
    'showcase.preview.zoom': '缩放',
    'showcase.preview.failed': '无法创建预览，请检查图形加速。',
    'showcase.preview.recording': '正在录制实战…',
    'showcase.preview.repeat': '循环播放',
    'showcase.preview.lightCombo': '轻击完整连招',
    'showcase.preview.heavyCombo': '重击完整连招',
    'showcase.preview.hold': '满蓄保持',
    'showcase.preview.seconds': '秒',
    'showcase.preview.holding': '满蓄保持',
    'showcase.preview.environment': '演示方式',
    'showcase.preview.ground': '地面攻击',
    'showcase.preview.swim': '游泳攻击',
    'showcase.preview.jump': '起跳演示',
    'showcase.preview.flight': '持续飞行',
    'showcase.preview.distance': '目标间距',
    'showcase.preview.view': '视角',
    'showcase.preview.hz': '帧率',
    'showcase.preview.empty': '空击',
    'showcase.preview.live': '实战',
    'showcase.preview.damage': '累计伤害',
    'showcase.preview.flinch': '受击硬直',
    'showcase.preview.miss': '未命中',
    'showcase.preview.hit': '命中',
    'showcase.pause': '暂停',
    'showcase.resume': '继续',
    'showcase.step': '⏭ 单步',
    'showcase.focus_none': '聚焦：无',
    'showcase.unfocus': '取消聚焦',
    'showcase.total_progress': '攻击总进度',
    'showcase.timer.action': '动作',
    'showcase.timer.recovery': '恢复',
    'showcase.timer.cooldown': '冷却',
    'showcase.action.regular': '地面与空中攻击',
    'showcase.action.title': '当前动作',

    /* ── 角色状态（列表行） ── */
    'showcase.status.idle': '待机',
    'showcase.status.blocking': '格挡',
    'showcase.status.charging': '蓄力',
    'showcase.status.shooting': '射击',
    'showcase.status.stand_walk': '站立/行走',
    'showcase.status.action': '非攻击动作',
    'showcase.status.hit': (current, total) => `击${current}/${total}`,

    /* ── 聚焦详情卡 ── */
    'showcase.detail.status_idle': '状态：待机',
    'showcase.detail.status_floating': '状态：漂浮',
    'showcase.detail.status_blocking': '状态：格挡（举盾）',
    'showcase.detail.status_charging': '状态：满蓄力前置',
    'showcase.detail.combo': (current, total) => `连段第 ${current}/${total} 击`,
    'showcase.detail.ranged': '远程射击序列',
    'showcase.detail.phase_none': '阶段：—',
    'showcase.detail.phase_charging': '阶段：满蓄力姿势定格',
    'showcase.detail.phase_done': (percent) => `阶段：收势(全部阶段完成) · ${percent}%`,
    'showcase.detail.phase_running': (name, percent) => `阶段：${name} · ${percent}%`,
    'showcase.detail.link_none': '衔接：—',
    'showcase.detail.link_charging': '衔接：蓄力 → 出招',
    'showcase.detail.link': (link) => `衔接：${link}`,

    /* ── 连段衔接方式（`LINK_LABELS`） ── */
    'showcase.link.first': '首次起手',
    'showcase.link.advance': '段内推进',
    'showcase.link.restart': '重新起手',
    'showcase.link.none': '—',

    /* ── 头顶标签副名 ── */
    'showcase.weapon.melee_subtitle': (hold) => `近战 · ${hold}`,
    'showcase.weapon.ranged': '远程武器',
    'showcase.extra.race_limb': '种族肢体',
    'showcase.extra.armor_set': '护甲套装',
    'showcase.creature_set.limb': '全套肢体',
    'showcase.creature_set.weapon': '武器外观',
    'showcase.tab.humanoid': '人',
    'showcase.tab.wyvern': '龙',
    'showcase.tab.horse': '马',
    'showcase.tab.wolf': '狼',
    'showcase.debug.title': '调试',
    'showcase.debug.collision': '碰撞箱',
    'showcase.debug.hurt': '受击箱',
    'showcase.debug.attack': '攻击箱',

    /* ── 种族 / 套装展示名（`constants.ts` 的本地常量） ── */
    'showcase.race.skeleton': '骷髅',
    'showcase.race.orc': '兽人',
    'showcase.race.elf': '精灵',
    'showcase.armor_set.iron': '铁甲套装',
    'showcase.armor_set.mage': '法袍套装',
    'showcase.armor_set.wind': '疾风皮甲',
    'showcase.set.cloth': '布衣套装',
    'showcase.set.leather': '皮甲套装',
    'showcase.set.iron': '铁甲套装',
    'showcase.set.scale': '鳞甲套装',
    'showcase.set.stone': '石甲套装',
    'showcase.set.mage': '法师套装',

    /* ── 外观图鉴 ── */
    'showcase.appearance.armor_stat': (slot, physical, magic, speed) => `${slot} · 物防${physical} 魔防${magic} 速${speed}`,

    /* ── AI 行为 × 复杂地形 ── */
    'showcase.ai.title': 'AI 行为 × 复杂地形',
    'showcase.ai.subtitle': '点击场景或实体列表聚焦，Esc 取消聚焦',
    'showcase.ai.reset': '重开战斗',
    'showcase.ai.generation': '生成参数',
    'showcase.ai.faction_count': '阵营数量',
    'showcase.ai.minimum': '最少角色',
    'showcase.ai.maximum': '最多角色',
    'showcase.ai.random_equipment': '随机角色装备',
    'showcase.ai.random_limbs': '随机角色肢体',
    'showcase.ai.invalid_generation': capacity => `请输入非负整数，最少角色不能超过最多角色。阵营数及各阵营最多角色之和均不能超过场地容量（${capacity}）。`,
    'showcase.ai.details': '角色详情',
    'showcase.ai.health': '生命',
    'showcase.ai.status': '状态',
    'showcase.ai.armor': '护甲',
    'showcase.ai.limbs': '肢体',
    'showcase.ai.none': '无',

    /* ── 复杂地形与建筑 ── */
    'showcase.terrain.title': '复杂地形、建筑与预制体',
    'showcase.terrain.subtitle': '单独生成任意建筑或预制结构（支持逐块回放），或切至图鉴总览全部风格预制包',
    'showcase.terrain.generator': '地形生成器',
    'showcase.terrain.reseed': '随机重建',
    'showcase.terrain.recipes': '建筑配方',
    'showcase.terrain.building': '建筑 / 预制体',
    'showcase.terrain.seed': '种子',
    'showcase.terrain.size': '尺寸',
    'showcase.terrain.ops_per_step': '每步块数',
    'showcase.terrain.regenerate': '逐块回放',
    'showcase.terrain.step': '单步',
    'showcase.terrain.play': '播放',
    'showcase.terrain.pause': '暂停',
    'showcase.terrain.reset': '重置',
    'showcase.terrain.progress': (done, total) => `生成进度 ${done} / ${total}`,
    'showcase.terrain.mode_single': '单独生成',
    'showcase.terrain.mode_gallery': '预制体图鉴',
    'showcase.terrain.spawn_now': '立即生成',
    'showcase.terrain.prefab_pack': '风格预制包',

    /* ── 交互物交互效果 ── */
    'showcase.interact.title': '交互物交互效果',
    'showcase.interact.subtitle': '支持走近按 F 实操：拾取钥匙开锁、单向门两侧判定、攀爬与踢落捷径梯、开关联动闸门',
    'showcase.interact.activate': '激活',
    'showcase.interact.kill': '击杀玩家',
    'showcase.interact.reset': '重置',
    'showcase.interact.hint': '靠近交互物按 F 体验，或点击左侧「激活」触发效果',
    'showcase.interact.show_ranges': '交互范围',
    'showcase.interact.controls': '操作：WASD 移动 · 空格 跳跃 · Shift 翻滚 · F 交互 · K 击杀 · 左右键轻重击 · Ctrl 切换攻击模组',
    'showcase.interact.event_save': '存档点已点燃',
    'showcase.interact.event_teleport': '已触发传送',
    'showcase.interact.one_way_door': '单向捷径门',
    'showcase.interact.locked_door': '锁钥门（需塔楼旧钥匙）',
    'showcase.interact.kick_ladder': '可踢落捷径梯',
    'showcase.interact.event_pickup_key': '已拾取钥匙！可前往解锁锁钥门',
    'showcase.interact.event_unlock': '已用钥匙解锁大门',
    'showcase.interact.event_locked': '缺少配套钥匙，请先拾取门前掉落的钥匙',
    'showcase.interact.event_one_way_blocked': '无法从这一侧打开（请绕至门另一侧开启）',

    /* ── 背包与格子交互 ── */
    'showcase.inventory.controls': 'WASD 移动 · 空格跳跃 · 双击空格飞行 · Shift 翻滚或冲刺 · 左右键轻重击 · Ctrl 切换攻击模组',
    'showcase.inventory.hint': '按 Tab 开关背包，靠近物品或箱子按交互键拾取或开箱',
    'showcase.inventory.open': '打开背包',
    'showcase.inventory.refresh': '刷新背包',
    'showcase.inventory.scatter': '刷新散落物',
    'showcase.inventory.settings': '配置',
    'showcase.inventory.hide_limbs': '隐藏肢体槽位并停止生成肢体物品',
    'showcase.inventory.bag_size': '背包尺寸',
    'showcase.inventory.chest_size': '箱子尺寸',
    'showcase.inventory.width': '宽度',
    'showcase.inventory.height': '高度',
    'showcase.inventory.apply': '应用',
    'showcase.inventory.resize_hint': '修改背包尺寸或肢体选项会重置各体形背包。缩小箱子会舍弃放不下的物品。',
    'showcase.inventory.event_chest': '已打开箱子',

    /* ── 全物品图鉴 ── */
    'showcase.catalog.form': '体形',
    'showcase.catalog.title': '全物品图鉴',
    'showcase.catalog.subtitle': '切换体形，对照物品大小或试穿装备',
    'showcase.catalog.hint': '选择格子查看物品详情与外观',
    'showcase.catalog.try_on': '装备',
    'showcase.catalog.all': '全部',
    'showcase.terrain.show_sockets': '显示 Socket 接口线框',
    'showcase.terrain.show_anchors': '显示语义锚点标记',
}

export const showcaseEn: ShowcaseLocale = {
    /* ── Sub-menu ── */
    'showcase.menu.title': 'Showcase',
    'showcase.menu.subtitle': 'Select a subsystem to display',
    'showcase.back_menu': 'Back to menu',
    'showcase.module.actions.title': 'Attack Modules',
    'showcase.module.actions.desc': 'All-weapon attack actions / combos / charge and hold-mode timing',
    'showcase.module.appearance.title': 'Equipment & Look',
    'showcase.module.appearance.desc': 'Race limbs / full armor sets / full dragon-wolf-horse loadouts (switchable non-attack actions)',
    'showcase.module.ai_terrain.title': 'AI & Terrain',
    'showcase.module.ai_terrain.desc': 'Configure factions and characters to observe pathfinding, jumping, and combat on rolling terrain',
    'showcase.module.grounding.title': 'Foot placement and collision',
    'showcase.module.grounding.desc': 'Compare four forms on slopes, tune stance curves and inspect contacts',
    'showcase.grounding.form': 'Body form',
    'showcase.grounding.slope': 'Slope',
    'showcase.grounding.walk': 'Walk back and forth',
    'showcase.grounding.stance': 'Stance ratio',
    'showcase.grounding.phase': 'Phase offset',
    'showcase.grounding.limb': 'Support limb',
    'showcase.grounding.locked': 'Locked contacts',
    'showcase.grounding.contact': 'Contacts and normals',
    'showcase.grounding.bones': 'Limb chains',
    'showcase.grounding.reset': 'Restore motion defaults',
    'showcase.grounding.hint': 'Preview only. Horizontal axis is gait progress, vertical axis is support weight.',
    'showcase.module.terrain.title': 'Terrain, Buildings & Prefabs',
    'showcase.module.terrain.desc': 'FBM rolling terrain + all building recipes & modular prefab packs (standalone spawn, step replay & pack gallery)',
    'showcase.module.interactables.title': 'Interactables',
    'showcase.module.interactables.desc': 'Full suite: doors / one-way / key-locked + key / ladders + kick-down / gate / elevator / switch / chest / teleport / save',
    'showcase.module.catalog.title': 'Item Codex',
    'showcase.module.catalog.desc': 'Browse items and try on equipment for each body form',
    'showcase.module.inventory.title': 'Inventory Grid',
    'showcase.module.inventory.desc': 'Tetris inventory interactions + a controllable player to open a chest',
    'showcase.module.humanoid_v2.title': 'Humanoid V2 joints',
    'showcase.module.humanoid_v2.desc': 'Inspect the rest pose, elbow, squat and sword grip',
    'showcase.v2.rest': 'Rest',
    'showcase.v2.elbow': 'Right elbow',
    'showcase.v2.squat': 'Squat',
    'showcase.v2.sword': 'Two-handed sword',
    'showcase.v2.explore': 'Explore 30%',
    'showcase.v2.combat': 'Combat 40%',
    'showcase.v2.close': 'Close up',
    'showcase.v2.loading': 'Loading model',
    'showcase.v2.error': 'Unable to load model. Return and retry.',

    /* ── Main panel ── */
    'showcase.title': 'Attack Showcase',
    'showcase.subtitle': 'All-weapon attack phase animation · combo timing reproduction',
    'showcase.preview.open': 'Frame preview',
    'showcase.preview.close': 'Close',
    'showcase.preview.light': 'Light',
    'showcase.preview.heavy': 'Heavy',
    'showcase.preview.air': 'Air attack',
    'showcase.preview.combo': 'Combo',
    'showcase.preview.charge': 'Charge',
    'showcase.preview.chargeSegment': 'Select strike to configure',
    'showcase.preview.takeoff': 'Jump',
    'showcase.preview.fall': 'Fall',
    'showcase.preview.ready': 'Ready',
    'showcase.preview.return': 'Reset',
    'showcase.preview.windup': 'Windup',
    'showcase.preview.strike': 'Strike',
    'showcase.preview.recovery': 'Recovery',
    'showcase.preview.spin': 'Spin',
    'showcase.preview.draw': 'Prepare',
    'showcase.preview.aim': 'Aim',
    'showcase.preview.release': 'Release',
    'showcase.preview.charging': 'Charge',
    'showcase.preview.done': 'Finish',
    'showcase.preview.front': 'Front',
    'showcase.preview.side': 'Side',
    'showcase.preview.angle': 'Oblique',
    'showcase.preview.loop': 'Loop phase',
    'showcase.preview.prev': 'Previous',
    'showcase.preview.next': 'Next',
    'showcase.preview.play': 'Play',
    'showcase.preview.hint': 'Click a phase to isolate or release · ← → Step · Shift skips 5 frames · Space plays or pauses',
    'showcase.preview.timeline': 'Timeline',
    'showcase.preview.rate': 'Playback speed',
    'showcase.preview.segment': 'Attack segment',
    'showcase.preview.zoom': 'Zoom',
    'showcase.preview.failed': 'Cannot start preview. Check graphics acceleration.',
    'showcase.preview.recording': 'Recording combat…',
    'showcase.preview.repeat': 'Repeat',
    'showcase.preview.lightCombo': 'Light combo',
    'showcase.preview.heavyCombo': 'Heavy combo',
    'showcase.preview.hold': 'Full hold',
    'showcase.preview.seconds': 's',
    'showcase.preview.holding': 'Hold',
    'showcase.preview.environment': 'Preview mode',
    'showcase.preview.ground': 'Ground attack',
    'showcase.preview.swim': 'Swimming attack',
    'showcase.preview.jump': 'Jump',
    'showcase.preview.flight': 'Sustained flight',
    'showcase.preview.distance': 'Target distance',
    'showcase.preview.view': 'View',
    'showcase.preview.hz': 'Frame rate',
    'showcase.preview.empty': 'No target',
    'showcase.preview.live': 'Live contact',
    'showcase.preview.damage': 'Damage dealt',
    'showcase.preview.flinch': 'Flinching',
    'showcase.preview.miss': 'Miss',
    'showcase.preview.hit': 'Hit',
    'showcase.pause': 'Pause',
    'showcase.resume': 'Resume',
    'showcase.step': '⏭ Step',
    'showcase.focus_none': 'No focus',
    'showcase.unfocus': 'Unfocus',
    'showcase.total_progress': 'Total progress',
    'showcase.timer.action': 'Action',
    'showcase.timer.recovery': 'Recovery',
    'showcase.timer.cooldown': 'Cooldown',
    'showcase.action.regular': 'Ground/Air',
    'showcase.action.title': 'Current Action',

    /* ── Actor status (list rows) ── */
    'showcase.status.idle': 'Idle',
    'showcase.status.blocking': 'Block',
    'showcase.status.charging': 'Charging',
    'showcase.status.shooting': 'Shooting',
    'showcase.status.stand_walk': 'Stand/Walk',
    'showcase.status.action': 'Non-attack Action',
    'showcase.status.hit': (current, total) => `Hit ${current}/${total}`,

    /* ── Focus detail card ── */
    'showcase.detail.status_idle': 'Status: Idle',
    'showcase.detail.status_floating': 'Status: Floating',
    'showcase.detail.status_blocking': 'Status: Blocking',
    'showcase.detail.status_charging': 'Status: Full-charge stance',
    'showcase.detail.combo': (current, total) => `Hit ${current}/${total}`,
    'showcase.detail.ranged': 'Ranged fire sequence',
    'showcase.detail.phase_none': 'Phase: —',
    'showcase.detail.phase_charging': 'Full charge held',
    'showcase.detail.phase_done': (percent) => `Settled · ${percent}%`,
    'showcase.detail.phase_running': (name, percent) => `${name} · ${percent}%`,
    'showcase.detail.link_none': 'Link: —',
    'showcase.detail.link_charging': 'Link: charge → strike',
    'showcase.detail.link': (link) => `Link: ${link}`,

    /* ── Combo link modes (`LINK_LABELS`) ── */
    'showcase.link.first': 'First opener',
    'showcase.link.advance': 'Segment advance',
    'showcase.link.restart': 'Restart opener',
    'showcase.link.none': '—',

    /* ── Name label subtitle ── */
    'showcase.weapon.melee_subtitle': (hold) => `Melee · ${hold}`,
    'showcase.weapon.ranged': 'Ranged Weapon',
    'showcase.extra.race_limb': 'Race Limbs',
    'showcase.extra.armor_set': 'Armor Set',
    'showcase.creature_set.limb': 'Full Limbs',
    'showcase.creature_set.weapon': 'Weapon Look',
    'showcase.tab.humanoid': 'Human',
    'showcase.tab.wyvern': 'Dragon',
    'showcase.tab.horse': 'Horse',
    'showcase.tab.wolf': 'Wolf',
    'showcase.debug.title': 'Debug',
    'showcase.debug.collision': 'Collision',
    'showcase.debug.hurt': 'Hurt',
    'showcase.debug.attack': 'Attack',

    /* ── Race / armor-set display names (local constants in `constants.ts`) ── */
    'showcase.race.skeleton': 'Skeleton',
    'showcase.race.orc': 'Orc',
    'showcase.race.elf': 'Elf',
    'showcase.armor_set.iron': 'Iron Set',
    'showcase.armor_set.mage': 'Mage Robe Set',
    'showcase.armor_set.wind': 'Wind Leather',
    'showcase.set.cloth': 'Cloth Set',
    'showcase.set.leather': 'Leather Set',
    'showcase.set.iron': 'Iron Set',
    'showcase.set.scale': 'Scale Set',
    'showcase.set.stone': 'Stone Set',
    'showcase.set.mage': 'Mage Set',

    /* ── Appearance codex ── */
    'showcase.appearance.armor_stat': (slot, physical, magic, speed) => `${slot} · phys ${physical} magic ${magic} spd ${speed}`,

    /* ── AI behavior × complex terrain ── */
    'showcase.ai.title': 'AI Behavior × Terrain',
    'showcase.ai.subtitle': 'Select an entity in the scene or list to focus. Press Esc to clear focus.',
    'showcase.ai.reset': 'Restart battle',
    'showcase.ai.generation': 'Spawn settings',
    'showcase.ai.faction_count': 'Factions',
    'showcase.ai.minimum': 'Min. characters',
    'showcase.ai.maximum': 'Max. characters',
    'showcase.ai.random_equipment': 'Randomize equipment',
    'showcase.ai.random_limbs': 'Randomize limbs',
    'showcase.ai.invalid_generation': capacity => `Enter whole numbers at or above zero, with each minimum at or below its maximum. The faction count and sum of the maxima must each fit the arena capacity (${capacity}).`,
    'showcase.ai.details': 'Character details',
    'showcase.ai.health': 'Health',
    'showcase.ai.status': 'Status',
    'showcase.ai.armor': 'Armor',
    'showcase.ai.limbs': 'Limbs',
    'showcase.ai.none': 'None',

    /* ── Complex terrain & buildings ── */
    'showcase.terrain.title': 'Terrain, Buildings & Prefabs',
    'showcase.terrain.subtitle': 'Spawn any building or prefab standalone (with step replay), or switch to full prefab pack gallery',
    'showcase.terrain.generator': 'Terrain generator',
    'showcase.terrain.reseed': 'Reseed',
    'showcase.terrain.recipes': 'Building recipes',
    'showcase.terrain.building': 'Building / Prefab',
    'showcase.terrain.seed': 'Seed',
    'showcase.terrain.size': 'Size',
    'showcase.terrain.ops_per_step': 'Blocks per step',
    'showcase.terrain.regenerate': 'Step Replay',
    'showcase.terrain.step': 'Step',
    'showcase.terrain.play': 'Play',
    'showcase.terrain.pause': 'Pause',
    'showcase.terrain.reset': 'Reset',
    'showcase.terrain.progress': (done, total) => `Progress ${done} / ${total}`,
    'showcase.terrain.mode_single': 'Standalone',
    'showcase.terrain.mode_gallery': 'Prefab Gallery',
    'showcase.terrain.spawn_now': 'Spawn Now',
    'showcase.terrain.prefab_pack': 'Prefab Pack',

    /* ── Interactable effects ── */
    'showcase.interact.title': 'Interactable Effects',
    'showcase.interact.subtitle': 'Walk up and press F: pick up key to unlock, test one-way door sides, climb & kick down ladders, switch-linked gate',
    'showcase.interact.activate': 'Activate',
    'showcase.interact.kill': 'Kill player',
    'showcase.interact.reset': 'Reset',
    'showcase.interact.hint': 'Walk up and press F, or click Activate on the left',
    'showcase.interact.show_ranges': 'Interaction ranges',
    'showcase.interact.controls': 'Controls: WASD move \u00b7 Space jump \u00b7 Shift roll \u00b7 F interact \u00b7 K kill · Left/right click to attack · Ctrl cycle attack module',
    'showcase.interact.event_save': 'Save point lit',
    'showcase.interact.event_teleport': 'Teleport triggered',
    'showcase.interact.one_way_door': 'One-Way Shortcut Door',
    'showcase.interact.locked_door': 'Locked Door (Tower Key)',
    'showcase.interact.kick_ladder': 'Kick-Down Shortcut Ladder',
    'showcase.interact.event_pickup_key': 'Picked up key! Unlock the locked door now',
    'showcase.interact.event_unlock': 'Unlocked door with key',
    'showcase.interact.event_locked': 'Missing key — pick up the key dropped in front of the door',
    'showcase.interact.event_one_way_blocked': 'Does not open from this side (walk around to the opposite side)',

    /* ── Inventory grid ── */
    'showcase.inventory.controls': 'WASD move · Space jump · Double-tap Space to fly · Shift roll or sprint · Left/right click to attack · Ctrl cycle attack module',
    'showcase.inventory.hint': 'Press Tab for inventory. Interact nearby to pick up items or open the chest.',
    'showcase.inventory.open': 'Open inventory',
    'showcase.inventory.refresh': 'Refresh inventory',
    'showcase.inventory.scatter': 'Refresh ground items',
    'showcase.inventory.settings': 'Settings',
    'showcase.inventory.hide_limbs': 'Hide limb slots and exclude limb items',
    'showcase.inventory.bag_size': 'Inventory size',
    'showcase.inventory.chest_size': 'Chest size',
    'showcase.inventory.width': 'Width',
    'showcase.inventory.height': 'Height',
    'showcase.inventory.apply': 'Apply',
    'showcase.inventory.resize_hint': 'Changing inventory size or limb settings resets all form inventories. Shrinking the chest discards items that no longer fit.',
    'showcase.inventory.event_chest': 'Chest opened',

    /* ── Item codex ── */
    'showcase.catalog.form': 'Body form',
    'showcase.catalog.title': 'Item Codex',
    'showcase.catalog.subtitle': 'Choose a body form to compare sizes or try on gear',
    'showcase.catalog.hint': 'Select a cell to view item details and appearance',
    'showcase.catalog.try_on': 'Equip',
    'showcase.catalog.all': 'All',
    'showcase.terrain.show_sockets': 'Show Socket Wireframes',
    'showcase.terrain.show_anchors': 'Show Semantic Anchors',
}
