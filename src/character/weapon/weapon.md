# 武器与攻击链（character/weapon/）

武器类/模型分层、攻击模组与连段状态流转、蓄力模型、攻击动画编译与支撑手离线烘焙约定。

## 约定

- 近战模组的 `groundStrikeScale` 只缩放地面挥击时长，默认为 1。抬手与挥击共同决定动作时长和阶段比例，收招与空中段不受该倍率影响。双持战斧用这一配置把换手和第二斧留在挥击阶段。

- 剑配方 `bracer` 表示护手固定式刀刃，逐关节挂载时偏移和方向由挂点声明，显式攻击箱使用对应关节局部坐标。

- 武器模型的 `weight` 由近战、远程解析器传入装备目录。按已装槽位计重，切换攻击模组、拔出和收起都不改变重量。
- 近战类的 `footwork` 声明地面速度响应率与输入倍率，长短剑可快速后撤，巨剑保留更多动量。巨剑轻、重首段在各自前摇结束时由 `impulses` 增补一次前冲。

- **分层与归属**：玩法数据在 `character/weapon/`（`melee_weapon.ts` / `ranged_weapon.ts` / `attack_chain.ts` / `melee_attacks.ts` / `ranged_attacks.ts` / `catalog.ts` / `weapon_runtime.ts`），模型与网格数据在 `entity/character/body_form/<form>/equipment/weapons.ts`。每把武器仅属于单一 `formId`；跨体形切换按新体形 `defaultWeaponLoadout` 回填全部武器槽（见根 `AGENTS.md`）。
- **段 id 与连段**：近战段 id 为 `{classId}_{moduleId}_{模板键}`，远程单模式沿用 `{classId}_{动作}`。`WeaponAttacks`（见 `attack_chain.ts`）以 `chains`（`light` / `heavy` 起手候选 `entries` 与主干 `steps`）和 `segments`（`duration` / `recovery` / `cooldown` / `phases` / `damageMultiplier` / `impact` / `poiseDamage` / `next`）声明完整攻击链。`resolveEntrySegment` 负责起手解析，`resolveNextSegment` 负责段末按 `next` 声明顺序求值。
- **阶段与时间模型**：阶段名见 `character/combat/attack_phases.ts`（`ATTACK_PHASES`）。`duration` 不含后摇，`recovery` 独立计长，`phaseDurationOf` 对非 `recovery` 阶段按 `durationRatio` 分摊 `duration`；未声明 `phases` 时回退单阶段 `strike`。
- **输入缓冲与蓄力**：仅 `recovery` 阶段接受连段输入（同键走本段 `next`，异键走起手解析）；蓄力段需同时声明 `chargeable` 阶段与 `chargeFullTime`，按住时冻结在锚点起始帧并累积 `attackCharge`，松开后从已蓄力进度续播（`release` 阶段发射，AI 不蓄力）。伤害倍率为 `1 + attackCharge × chargeDamageBonus`；蓄力调参覆盖链：武器模板默认 → `WeaponModelConfig.charge` → 角色面板 `AttackConfig.charge`（见 `charge_tuning.ts`）。
- **攻击模组与切换过渡**：`AttackModuleId` 为跨体形选择单位；`resolveAttackModules`（见 `character/combat/attack_modules.ts`）汇总全部武器槽（含天然默认），`dual_wield` 额外要求副手同类近战，跨槽模组用 `requiredSlots` / `heavySlot`。带 `holdMode` 的体形在任意槽位装备可视化武器时自动合成 `'sheathed'`（主副手挂背、盾牌禁用、闲置时使用空手回退。主控首击预检拔出后的模组，保留上一次仍可用的持握，否则按当前装备选首个有效持握）。玩家按 `Ctrl` 环切，`setAttackModule(id, moduleId, {animate: true})` 触发运行期 `WeaponSwitchState` 过渡（钟形权重 `sin(πp)`，中点 `WEAPON_SWITCH_SWAP_PROGRESS` 切换挂点）；面板与读档默认同步切换。
- **面板预览与覆写**：编辑面板可用模组按当前选中全部武器槽即时解析（`createWeaponRuntime` + `resolveAttackModules`）。主手与副手各自独立覆写伤害、冷却、蓄力与远程弹道（副手命中箱用副手数值）；驱动攻击链的冷却 / 蓄力 / 弹道属主手链段属性（跨槽重击取 `heavySlot` 武器段定义）。
- **动画作者数据与支撑手**：各体形作者数据位于 `entity/character/body_form/<form>/skeleton_animation/attack_clips/`，格式见 `body_form/common/skeleton_animation/authored_attack.ts`（`AuthoredAttackClip`，稀疏控制、局部 XYZ 弧度，编译器不补恒等轨道）。解析入口 `body_form/humanoid/skeleton_animation/clips/attack_clips.ts` 的 `getAttackClipById` 依次执行：编译 → 合并支撑手 → 左撇子镜像 → 按 `clipId + handedness` 缓存。
  - 人形支撑手离线生成文件在 `clips/generated/`（`support_hand_attacks.ts` / `support_hand_base.ts`），带 fingerprint 校验，禁止手改。修改 `pose_fns` / 武器网格 / 基础状态时长后必须运行 `pnpm bake:support-hands`。
  - 段声明 `supportHand: 'authored'` 时由左臂关键帧直接驱动（如长弓拉弦），不生成支撑手双轨。
- **命中窗口与攻击箱**：clip 事件轨 `hitbox_on` / `hitbox_off` 经 `params.slotKey` 分槽（如 `weapon:main_hand` / `weapon:off_hand`）。攻击箱与检测箱为数组，每项绑定 `jointId` + 局部坐标 + 旋转；`hitMountJointIds` 仅作关节子集过滤。
- **动作节奏基线**：近战共用 `MELEE_ATTACK_SPEED`（1.5 倍），地面轻重击与空中段的前摇、挥击、后摇均以原时长除以该倍率。标准轻击和空中段约 0.733 秒，重击 0.88 秒。保留蓄力配置、独立冷却和各武器相对节奏。徒手、短剑、长剑、长枪、战斧、巨剑、战锤的时长系数分别为 0.82、0.72、1、0.91、0.96、1.38、1。巨剑首段前冲随抬手时长换算。小、中、大盾为 1.18、1.35、1.55，前摇:挥击:后摇 = 2:1:2.5；普通远程前摇:释放:后摇 = 2:1:2.5，飞龙吐息为 2:2.5:1，基础时长乘 3 后再除以武器速度倍率，吐息倍率为 0.5，飞斧/手雷/燃烧瓶额外 `speedMultiplier: 1.5`。远程段末腿部关键帧须回到待机姿态。
- **持续吐息**：释放期每步从口部重新瞄准，受地形遮挡。天然吐息和火焰吐息按锥形范围分别结算 3、5 次，雷电命中首个目标并向周围最多 3 个可见目标分叉，结算 4 次。激光持续贯穿至多 5 个目标，结算 6 次。每段基础伤害按配置的 `breathPulses` 均分。存档沿用 `breath_fireball`。
- **盾牌与体力**：盾牌为带 `block` 字段的近战武器类（判定见 [`../combat/combat.md`](../combat/combat.md)）。武器类可声明可选 `stamina: StaminaModifierSet`（乘区），装备/切换武器后经 `refreshStaminaProfile` 汇总进 `state.stamina`（规则见 [`../stamina/stamina.md`](../stamina/stamina.md)）。

## 陷阱

- **肘/膝旋转符号**：肘 `rx < 0`（前折）、膝 `rx > 0`（后折）。
- **解剖左右与惯用手**：`right*` = 解剖右 = `-X`，`left*` = 解剖左 = `+X`。canonical 数据恒为右撇子，左撇子只走 `mirrorClip` 镜像派生，禁止写专有数据。
- **武器朝向与缓存**：持械非攻击态保持 `WEAPON_GRIP_FLEX`。修改攻击作者数据后需重启 `pnpm dev`（避免缓存旧 clip）；支撑手相关修改后必须运行 `pnpm bake:support-hands`。
- **远程发射与攻击箱**：远程 `t=0` 即起手瞄准位，`release` 帧须指向目标；远程武器不生成近战攻击箱（`attackBoxes = []`）。
- **过渡帧干扰**：状态切换有 `STATE_BLEND_DURATION` 快照混合，调参勿把过渡帧当目标姿态。

## 扩展指南

- **调参位置**：基础姿态改 `body_form/humanoid/skeleton_animation/pose_fns.ts`（随后烘焙支撑手）；攻击动作改 `body_form/<form>/skeleton_animation/attack_clips/<weapon>.ts`；段时长/阶段/伤害/`next` 改 `melee_attacks.ts` / `ranged_attacks.ts`；模组与握点改 `body_form/<form>/equipment/weapons.ts` 与 `weapon_mesh.ts`；精修动作使用 `modes/bone_edit/`。
- **关键测试**：`attack_chain.test.ts`、`melee_weapon.test.ts`、`ranged_weapon.test.ts`、`attack_data.test.ts`、`support_hand_data.test.ts`、`system.test.ts`、`machine.test.ts`。

## 关联

- 伤害、防御、无敌帧与盾格挡：[`../combat/combat.md`](../combat/combat.md)
- 状态机与段子状态：[`../state_machine/state_machine.md`](../state_machine/state_machine.md)
- 体力修正：[`../stamina/stamina.md`](../stamina/stamina.md)
- 外观、握点与支撑手烘焙：[`../../entity/character/appearance/appearance.md`](../../entity/character/appearance/appearance.md)
- 动作设计规范：[`../../../docs/bone_animation/动作设计规范.md`](../../../docs/bone_animation/动作设计规范.md)

## 人型近战命中反馈

按实际命中的武器读取 hitstop（配置单位为秒）。下表为未蓄力、未格挡的局部减速总时长，含平滑释放。

| 武器 | 轻击 | 重击 | 空中 |
|---|---:|---:|---:|
| 长剑 | 40 ms | 70 ms | 55 ms |
| 战斧 | 60 ms | 95 ms | 77.5 ms |
| 战锤 | 85 ms | 130 ms | 107.5 ms |

空中取轻重均值，按蓄力比例最多增加 18%，格挡乘 0.75，最终上限 150 ms。未配置的近战武器沿用固定 70 ms。

地面近战段可用 thrustTrail 指定直刺亮刃长度（米）。长剑单持轻二使用 0.49，沿武器挂点展开，不修改伤害时序。
