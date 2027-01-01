# 人形分包（body_form/humanoid/）

## V2 制作边界

`skeleton/v2/rig.ts` 的 `buildHumanoidRig` 独立生成静止骨架、部位依赖和关节绑定，供 `pnpm export:humanoid-rig` 使用。[骨架设计](../../../../../docs/design/gameplay/humanoid_skeleton.md)与[迁移顺序](../../../../../docs/design/gameplay/blender_pipeline.md)单独维护。展示模式按需读取 `appearance/preview_v2.json` 检查刚性分件与局部双骨权重。正式角色使用 V2 头颈与发型，沿用原身体和骨架。暂停原程序化人形动作调参，等新模型细调和装配确认后重新设计动作。下文描述现有运行时。

自包含人形体形的运行时状态、骨架与受击块、网格与护甲外观、装备模组、进度组合树及支撑手离线烘焙。

## 约定

- 饮用使用独立的抬手、仰头与收手姿态，副手腕挂载临时药瓶。

- 疾风靴的额外跳跃与坠落减伤由护甲数据声明，由通用装备和状态机处理。

- `progress_graph.ts` 中脊柱和头颈的瞄准叠加使用最短相对转角，身体连续转过整圈不改变瞄准姿态。

- 人形武器与防具逐件指定重量。布甲、皮甲、鳞甲、铁板甲全套分别重 4、10、18、26。
- 走跑双膝错开半周期屈伸，反扭肩带并补偿头部。走跑、格挡与地面攻击沿用同一支撑相位。所有攻击段均显式声明脊柱位置、双髋与双膝轨道。原地按招式驱动下半身，贴地层按实际采样进度处理跨步、承重和收脚。地面移速从 0.08 到 0.30 米/秒时平滑过渡到移动步态，超过角色行走速度的 1.25 倍时使用跑步轨道。腾空时保留攻击腿部轨道，落地后撤掉悬空修正。浮水和游泳攻击共享连续蹬水相位，蓄力、连击和收招不重置腿部周期。详见 [悬空动作与换招](skeleton_animation/attack_clips/docs/README.md#悬空动作与换招)。起停、着地、攻击蓄势及回弹、水中划动和受击等修正通过进度组合的躯干与头颈附加层求值，保留原关键帧和双手烘焙。

- **入口与工厂**：`body_form.ts` 装配 `BodyForm`；`createCharacterModel(config, faction, plan)` 显式接收 `BodyForm`，`createHumanoidModel(config, faction)` 为人形便捷入口。
- **单一真源**：
  - 骨架与碰撞布局：`skeleton/skeleton.ts`（`buildCharacterSkeletonDefinition()`、`HUMANOID_COLLIDER_LAYOUT`）；骨架与静止姿势共用 `SHOULDER_HEIGHT`（躯干高度 84%）。
  - 受击子块：`skeleton/hurt.ts`（12 子块，只读骨架数据）。
  - 基础定义与具体 state：`state/form_base.ts`、`state/runtime.ts`（`createHumanoidState`）、`state/constants.ts`、`state/equip_slots.ts`。
- **动画与分层**：
  - 运行时由 `skeleton_animation/progress_system.ts` 求值 `progress_graph.ts` 单一进度组合树；`previewClip` 仅服务骨骼编辑器动作库。
  - 走跑、飞行、水平游泳和直立升降由运行时传入连续周期进度，走跑支撑脚与骨骼共用该进度，切换加速时不随状态计时归零。
  - 走跑基础动作通过脊柱根和双髋同步平移表现重心。行走时移向承重腿，经过支撑脚时升高，换脚时下沉。奔跑在承重中段屈膝压低，蹬离后升起。肩带先转，手臂和肘部依次跟进，颈部反向补偿。跑步频率保持独立。
  - 基础状态由 `pose_fns.ts` → `clips/base_clips.ts` 烘焙为规范基础 clip；持握、盾臂、支撑手与参数化 `falling` 腿部均为组合层。`sprinting` 与 `flying` 已纳入 `HUMANOID_CLIP_STATE_META` 与 `BASE_POSE_SAMPLERS`。
  - 攻击作者数据位于 `skeleton_animation/attack_clips/`（稀疏格式：未声明关节进入攻击时回骨架静止姿态，编译器禁止补恒等轨道），由 `attack_clips/index.ts` 按近战攻速统一换算近战段的时长、关键帧与命中事件，远程段维持自身时序，再经 `clips/attack_clips.ts` 编译。调整近战倍率后须重新烘焙支撑手，均匀帧和作者帧按相同输出精度去重。
  - **支撑手离线烘焙**：左肩/左肘支撑轨由 `scripts/bake_support_hands.mjs`（`pnpm bake:support-hands`）生成到 `clips/generated/`（禁止手改）；作为独立组合层求值，运行时无 IK。
- **腰胯连接**：混合动作与切换状态后，左右髋继承脊柱根的平移，并保留横向髋距。前倾与转体只改变躯干方向。贴地修正对三者施加相同的位移。
- **支撑松脚**：人形双脚水平偏移超过 12 cm（原始比例）时渐进松开，长支撑期允许旧锚点释放后在当前位置重新踩实。
- **武器、惯用手与装备**：
  - 默认武器载荷 `{main_hand: 'unarmed', off_hand: 'unarmed'}`；武器下拉空手固定在近战首位，副手不允许空槽。
  - `handedness` 属于人形 `bodyState`；惯用手镜像规则见根 `AGENTS.md` 与 [`动作设计规范.md`](../../../../../docs/bone_animation/动作设计规范.md)。
  - 护甲/肢体预设数据位于 `equipment/armor.ts`、`equipment/limb.ts`，外观在 `appearance/armor_mesh.ts`，模组批量生成在 `equipment/modules.ts`，经 `character/armor/catalog.ts` 注册。
- **外观与解剖**：
  - 未被肢体装备覆盖的普通人形使用人型基础模型网格。游戏与骨骼编辑器共享 `appearance/assemble.ts`。上衣、裤腰共用脊柱挂点，头发跟随头部。精灵、兽人和骷髅仍按各自的装备槽替换对应部位。
  - 肘、膝附近在相邻两关节间混合蒙皮。每条肢体的两个渲染骨骼分别挂在原关节下，不进入游戏骨架或动画轨道。头、躯干和手掌随关节刚性运动，握点与受击块沿用骨架定义。
  - 铁盔与兜帽遮住头发，铁盔还会将头部缩回预设尺寸并保持头顶高度，护腕的手套遮住基础手掌。换装与卸装从基础尺寸重新计算，不能累乘。
  - 骷髅以颅顶、颧弓与上下颌围出眼窝嘴缝，锁骨斜向两肩随肩关节高度；五层肋弓按 `SKELETON_RIB_SECTIONS` 收腰（穿布衣/皮甲仍保留）。兽人躯干锁骨上方加宽颈部。
  - 肩甲仅挂上臂（胸甲不带固定肩饰）；胸甲与背心均含前后及两侧裙甲。臂甲分别挂肩/肘/手掌，护腿挂髋/膝。护甲按挂载关节复用肢体宽深与局部缩放，每次换装从挂载原值重算。
  - 戴盔时隐藏兽人眉骨/额带/獠牙及精灵发束/头饰/耳朵，卸盔恢复。法袍分上衣/披肩/腰带/前襟/后摆，顶替躯干时同步遮住种族替代件，卸下恢复。

## 人型基础模型外观导出

用 Blender 4.5 在项目根目录执行以下命令。日常运行、测试和打包直接使用已提交的网格，不需要安装 Blender。

```sh
blender --background --factory-startup blender/character/humanoid/humanoid_base.blend --python-exit-code 1 --python scripts/blender/export_humanoid_base.py
```

- [源模型](../../../../../blender/character/humanoid/humanoid_base.blend)保留第五版身体。导出器自动读取同目录的 [V2 工程](../../../../../blender/character/humanoid/humanoid_calibrated_v2.blend)替换头颈与头发。脸部的 `palette` 面属性按 0、1、2 分别表示肤色、固定色和发色。眼白、虹膜、瞳孔与上眼睑使用固定色。颈部下缘仅在正式角色导出时延长至领口内。[导出器](../../../../../scripts/blender/export_humanoid_base.py)按对象名与材质名识别部位，求值修改器，将 Blender 的负 Y 朝前、Z 向上转换为游戏的正 Z 朝前、Y 向上。变更部件名、材质、比例或膝部边环时同步复核导出规则。
- `appearance/humanoid_base.json` 为生成文件。各部位记录定点化的三维位置、法线、线性顶点颜色与按材质分组的三角形索引。纵向位置按骨骼段归一化，横向尺寸由 `appearance/constants.ts` 与预设骨架尺寸适配。眼睛等固定配色保留，衣裤、皮肤与头发按角色调色板着色。
- `appearance/humanoid_base.ts` 按需建立共享几何，最后一个角色或编辑预览销毁时释放。角色独占材质和蒙皮骨骼。修改后检查 `appearance/humanoid_base.test.ts`、抬肩屈髋、双手持握、种族替换和戴盔卸盔。

- 人形护甲单挂点建模结束后调用共享的 `batchArmor`，保留护甲槽和挂点缩放。独立显隐的肢体部件不参与合并。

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
