# 人形分包（body_form/humanoid/）

自包含人形体形的运行时状态、骨架与受击块、网格与护甲外观、装备模组、进度组合树及支撑手离线烘焙。

## 约定

- 饮用使用独立的抬手、仰头与收手姿态，副手腕挂载临时药瓶。

- 疾风靴的额外跳跃与坠落减伤由护甲数据声明，由通用装备和状态机处理。

- `progress_graph.ts` 中脊柱和头颈的瞄准叠加使用最短相对转角，身体连续转过整圈不改变瞄准姿态。

- 人形武器与防具逐件指定重量。布甲、皮甲、鳞甲、铁板甲全套分别重 4、10、18、26。

- **入口与工厂**：`body_form.ts` 装配 `BodyForm`；`createCharacterModel(config, faction, plan)` 显式接收 `BodyForm`，`createHumanoidModel(config, faction)` 为人形便捷入口。
- **单一真源**：
  - 骨架与碰撞布局：`skeleton/skeleton.ts`（`buildCharacterSkeletonDefinition()`、`HUMANOID_COLLIDER_LAYOUT`）；骨架与静止姿势共用 `SHOULDER_HEIGHT`（躯干高度 84%）。
  - 受击子块：`skeleton/hurt.ts`（12 子块，只读骨架数据）。
  - 基础定义与具体 state：`state/form_base.ts`、`state/runtime.ts`（`createHumanoidState`）、`state/constants.ts`、`state/equip_slots.ts`。
- **动画与分层**：
  - 运行时由 `skeleton_animation/progress_system.ts` 求值 `progress_graph.ts` 单一进度组合树；`previewClip` 仅服务骨骼编辑器动作库。
  - 走跑、飞行、水平游泳和直立升降由运行时传入连续周期进度，走跑支撑脚与骨骼共用该进度，切换加速时不随状态计时归零。
  - 基础状态由 `pose_fns.ts` → `clips/base_clips.ts` 烘焙为规范基础 clip；持握、盾臂、支撑手与参数化 `falling` 腿部均为组合层。`sprinting` 与 `flying` 已纳入 `HUMANOID_CLIP_STATE_META` 与 `BASE_POSE_SAMPLERS`。
  - 攻击作者数据位于 `skeleton_animation/attack_clips/`（稀疏格式：未声明关节进入攻击时回骨架静止姿态，编译器禁止补恒等轨道），由 `attack_clips/index.ts` 按近战攻速统一换算近战段的时长、关键帧与命中事件，远程段保持原样，再经 `clips/attack_clips.ts` 编译。调整近战倍率后须重新烘焙支撑手，均匀帧和作者帧按相同输出精度去重。
  - **支撑手离线烘焙**：左肩/左肘支撑轨由 `scripts/bake_support_hands.mjs`（`pnpm bake:support-hands`）生成到 `clips/generated/`（禁止手改）；作为独立组合层求值，运行时无 IK。
- **支撑松脚**：人形双脚水平偏移超过 12 cm（原始比例）时渐进松开，长支撑期允许旧锚点释放后在当前位置重新踩实。
- **武器、惯用手与装备**：
  - 默认武器载荷 `{main_hand: 'unarmed', off_hand: 'unarmed'}`；武器下拉空手固定在近战首位，副手不允许空槽。
  - `handedness` 属于人形 `bodyState`；惯用手镜像规则见根 `AGENTS.md` 与 [`动作设计规范.md`](../../../../../docs/bone_animation/动作设计规范.md)。
  - 护甲/肢体预设数据位于 `equipment/armor.ts`、`equipment/limb.ts`，外观在 `appearance/armor_mesh.ts`，模组批量生成在 `equipment/modules.ts`，经 `character/armor/catalog.ts` 注册。
- **外观与解剖**：
  - 躯干由胯、腹、胸、颈四段共用连续网格与脊柱挂点；头、四肢均为连续截面。精灵躯干与四肢宽深为普通人形 82%，仅锁骨附近略放宽以衔接上臂。
  - 骷髅以颅顶、颧弓与上下颌围出眼窝嘴缝，锁骨斜向两肩随肩关节高度；五层肋弓按 `SKELETON_RIB_SECTIONS` 收腰（穿布衣/皮甲仍保留）。兽人躯干锁骨上方加宽颈部。
  - 肩甲仅挂上臂（胸甲不带固定肩饰）；胸甲与背心均含前后及两侧裙甲。臂甲分别挂肩/肘/手掌，护腿挂髋/膝。护甲按挂载关节复用肢体宽深与局部缩放，每次换装从挂载原值重算。
  - 戴盔时隐藏兽人眉骨/额带/獠牙及精灵发束/头饰/耳朵，卸盔恢复。法袍分上衣/披肩/腰带/前襟/后摆，顶替躯干时同步遮住种族替代件，卸下恢复。

## 陷阱

- 肩 `rx <= 0`、膝 `rx >= 0`；禁止整条手臂/腿取反。
- 倒地末帧 = 起身首帧（完全伏地），起身三段比例与 `src/character/state_machine/states/getting_up.ts` 共用常量。
- 盾面法线为武器本地 `+Y`；基础状态由 `orientShieldArms` 反解武器骨骼 X 转角，副手盾挂背额外 `SHIELD_STOW_TILT_X`。
- 护甲顶端至少高出身体顶面 `ARMOR_TOP_OVERLAP`，宽度不得小于身体。
- 肢体默认 replace，与护甲共用 `refreshHiddenBodyParts`。
- 静止姿态也需给武器骨骼施加 `WEAPON_GRIP_FLEX`，避免武器贴合前臂穿模。
- 受击块尺寸只来自 `skeleton/hurt.ts`，禁止读取外观部件几何。
- `clips/generated/` 为自动生成产物，禁止手工编辑。

## 关联

- 共享外观工具：[`appearance.md`](../../appearance/appearance.md)
- 人形动作设计文档：[`skeleton_animation/attack_clips/docs/README.md`](skeleton_animation/attack_clips/docs/README.md)
- 全局动作规范：[`docs/bone_animation/动作设计规范.md`](../../../../../docs/bone_animation/动作设计规范.md)
