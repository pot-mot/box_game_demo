/**
 * 编辑模式文案域（执行面板）。
 * 由 `src/i18n/index.ts` 聚合进 `MainLocale`；中文表 `editZh`、英文表 `editEn` 必须结构一致。
 */
export type EditLocale = {
    'edit.touch.list': string
    'edit.touch.inspector': string
    'edit.touch.place': string
    'edit.touch.confirm': string
    'edit.touch.cancel': string
    'edit.touch.move': string
    'edit.touch.rotate': string
    'edit.touch.camera': string
    'edit.touch.axis': string
    'edit.touch.free': string
    'edit.touch.clear': string
    'edit.execute': string
    'edit.stop': string
    'edit.step': string
    'edit.run': string
    'edit.reset': string
    'edit.run_n': (n: string) => string
    'edit.title.execute_start': string
    'edit.title.execute_stop': string
    'edit.title.execute_pending': string
    'edit.title.step': string
    'edit.title.input': string
    'edit.title.run': string
    'edit.title.reset': string
    'edit.debug.title': string
    'edit.debug.focused_only': string
    'edit.debug.focus_short': string
    'edit.debug.detect_short': string
    'edit.debug.collision': string
    'edit.debug.attack': string
    'edit.debug.hurt': string
    'edit.debug.detect': string
    'edit.debug.vision': string
    'edit.gen.diorama.title': string
    'edit.gen.randomize': string
    'edit.gen.preset_compact': string
    'edit.gen.preset_default': string
    'edit.gen.preset_grand': string
    'edit.gen.min_size_hint': (x: string, y: string, z: string) => string
    'edit.gen.invalid_seed': string
    'edit.gen.invalid_size': string
    'edit.gen.brawl.title': string
    'edit.gen.brawl.faction_count': string
    'edit.gen.brawl.min': string
    'edit.gen.brawl.max': string
    'edit.gen.brawl.random_equipment': string
    'edit.gen.brawl.random_limbs': string
    'edit.gen.brawl.random_body_form': string
    'edit.gen.brawl.invalid': (capacity: number) => string
}

export const editZh: EditLocale = {
    'edit.touch.list': '实体列表',
    'edit.touch.inspector': '实体属性',
    'edit.touch.place': '轻触场景放置一次',
    'edit.touch.confirm': '删除选中实体？',
    'edit.touch.cancel': '取消',
    'edit.touch.move': '移动',
    'edit.touch.rotate': '旋转',
    'edit.touch.camera': '仅操作镜头',
    'edit.touch.axis': '变换轴',
    'edit.touch.free': '自由',
    'edit.touch.clear': '取消选中',
    'edit.execute': '执行',
    'edit.stop': '停止',
    'edit.step': '单步',
    'edit.run': '运行',
    'edit.reset': '重置',
    'edit.run_n': (n) => `运行 (${n})`,
    'edit.title.execute_start': '开始步进世界（世界未步进时以当前编辑内容为还原点）',
    'edit.title.execute_stop': '停止世界步进（保留当前状态，再次执行从当前状态继续）',
    'edit.title.execute_pending': '步进排队中，暂不可切换执行',
    'edit.title.step': '单击推进一步 (1/60s)',
    'edit.title.input': '输入步数后点击右侧按钮执行',
    'edit.title.run': '按输入步数逐帧执行',
    'edit.title.reset': '停止步进并还原到初始状态（最近一次执行开始前）',
    'edit.debug.title': '显示控制',
    'edit.debug.focused_only': '仅显示当前聚焦元素',
    'edit.debug.focus_short': '仅聚焦',
    'edit.debug.detect_short': '检测区',
    'edit.debug.collision': '碰撞箱',
    'edit.debug.attack': '攻击箱',
    'edit.debug.hurt': '受击箱',
    'edit.debug.detect': '攻击检测区',
    'edit.debug.vision': '视线扇形',
    'edit.gen.diorama.title': '箱庭生成器',
    'edit.gen.randomize': '随机种子',
    'edit.gen.preset_compact': '紧凑',
    'edit.gen.preset_default': '标准原型',
    'edit.gen.preset_grand': '宏大',
    'edit.gen.min_size_hint': (x, y, z) => `最小尺寸限制：${x} × ${y} × ${z}`,
    'edit.gen.invalid_seed': '请输入有效的整数种子',
    'edit.gen.invalid_size': '请输入有效的整数尺寸（X / Y / Z）',
    'edit.gen.brawl.title': '乱斗生成器',
    'edit.gen.brawl.faction_count': '阵营数量',
    'edit.gen.brawl.min': '最少人数',
    'edit.gen.brawl.max': '最多人数',
    'edit.gen.brawl.random_equipment': '随机装备',
    'edit.gen.brawl.random_limbs': '随机肢体',
    'edit.gen.brawl.random_body_form': '随机体型',
    'edit.gen.brawl.invalid': (capacity) => `阵营数量或人数范围无效（总上限 ${capacity}）`,
}

export const editEn: EditLocale = {
    'edit.touch.list': 'Entities',
    'edit.touch.inspector': 'Properties',
    'edit.touch.place': 'Tap the scene to place',
    'edit.touch.confirm': 'Delete selection?',
    'edit.touch.cancel': 'Cancel',
    'edit.touch.move': 'Move',
    'edit.touch.rotate': 'Rotate',
    'edit.touch.camera': 'Camera only',
    'edit.touch.axis': 'Transform axis',
    'edit.touch.free': 'Free',
    'edit.touch.clear': 'Deselect',
    'edit.execute': 'Execute',
    'edit.stop': 'Stop',
    'edit.step': 'Step',
    'edit.run': 'Run',
    'edit.reset': 'Reset',
    'edit.run_n': (n) => `Run (${n})`,
    'edit.title.execute_start': 'Start stepping the world (uses current edit state as restore point if not stepped)',
    'edit.title.execute_stop': 'Stop stepping (keeps current state; Execute resumes from here)',
    'edit.title.execute_pending': 'Steps queued; cannot toggle execution yet',
    'edit.title.step': 'Step forward one tick (1/60s)',
    'edit.title.input': 'Enter step count then click the button on the right',
    'edit.title.run': 'Run the entered number of steps frame by frame',
    'edit.title.reset': 'Stop and restore to the initial state (before the last Execute)',
    'edit.debug.title': 'Display',
    'edit.debug.focused_only': 'Show focused entity only',
    'edit.debug.focus_short': 'Focus only',
    'edit.debug.detect_short': 'Detection',
    'edit.debug.collision': 'Collision',
    'edit.debug.attack': 'Attack',
    'edit.debug.hurt': 'Hurt',
    'edit.debug.detect': 'Attack Detect',
    'edit.debug.vision': 'Vision Fan',
    'edit.gen.diorama.title': 'Diorama Generator',
    'edit.gen.randomize': 'Randomize',
    'edit.gen.preset_compact': 'Compact',
    'edit.gen.preset_default': 'Prototype',
    'edit.gen.preset_grand': 'Grand',
    'edit.gen.min_size_hint': (x, y, z) => `Min size: ${x} × ${y} × ${z}`,
    'edit.gen.invalid_seed': 'Enter a valid integer seed',
    'edit.gen.invalid_size': 'Enter valid integer dimensions (X / Y / Z)',
    'edit.gen.brawl.title': 'Brawl Generator',
    'edit.gen.brawl.faction_count': 'Factions',
    'edit.gen.brawl.min': 'Min',
    'edit.gen.brawl.max': 'Max',
    'edit.gen.brawl.random_equipment': 'Random equipment',
    'edit.gen.brawl.random_limbs': 'Random limbs',
    'edit.gen.brawl.random_body_form': 'Random body form',
    'edit.gen.brawl.invalid': (capacity) => `Invalid faction count or range (max total ${capacity})`,
}
