# 外观共享工具（entity/character/appearance/）

提供跨体形共用的模型门面契约、武器网格生成器、刀光拖尾、骨架桥接与共享调色/姿态常量（不包含任何体形专有实现）。

## 约定

- 攀爬动画上下文接收有符号的垂直速度和横档间距。走过一档换手，两档完成一轮，无实物梯子的展示使用标称间距。

- 加速飞行动作频率倍率、蹬水预览时长、竖直体形俯泳的目标角度与过渡角速度统一取自 `constants.ts`。
- 动画上下文可接收物理步累积的步相及起停、落地响应。预览缺少这些参数时沿用采样进度，惯性增量为零。

- **目录边界**：
  - `types.ts`：`FormModel` / `AnimationContext` / `HumanoidAnimationContext` / `WeaponEquipConfig` / `AppearanceSystem` / `CharacterColorPalette`。
  - `constants.ts`：阵营调色板、`factionColorOf`、`SELECT_PALETTE`、`walkSpeedScale`、`STATE_BLEND_DURATION`、`WEAPON_GRIP_FLEX`、`PRESET_PALETTE`、格挡/死亡姿态时长等共享常量。
  - `weapon_mesh.ts`：武器网格生成器、固有握持 `WEAPON_MESH_GRIPS` 与本地命中箱。剑配方可选 `bracer`，用背板和两道箍带固定剑身，保留沿局部 +Y 的剑刃轴。
  - `weapon_trail.ts`：刀光拖尾（世界系采样；换原点时同步平移已有顶点与采样队列，后续更新写入同一几何缓冲）。
  - `skeleton_bridge.ts`：场景 `Group` 与领域骨架桥接。
  - 通用程序化几何/材质工厂位于 `src/entity/common/render/mesh_builder.ts`。
- **渲染模型契约**（`CreatureModel`）：暴露 `group` / `jointGroups` / `jointParts` / `colliderMeshes`、`equipWeapon` / `setOffhandStowed` / `setHandedness` / `removeWeapon`、`equipArmor` / `equipLimbs`、`equipEquipmentState`、`weaponGroup` / `weaponAttackBoxes` / `weaponSupportGripOffset` / `offhandWeaponGroup` / `offhandWeaponAttackBoxes`、`updateDeform?` / `recolor` / `dispose`。`jointParts` 仅用于外观与拾取，受击块只读 `BodyForm.skeleton.hurtProfile`。
- `weaponGroups` 由装配层返回当前所有武器根节点，覆盖主副手、多挂点侧刃和非激活槽位，换装后重新读取。主副手单独的挂点接口继续用于战斗与轨迹采样。装备独占部件的 `visible`，展示筛选不改写遮盖、投掷和收纳状态。
- **武器网格**：
  - 中盾、大盾的可见部件以原局部包围盒中心为轴心等比缩至 75%，小盾维持原尺寸。缩放在添加隐藏采样点前完成，不改变挂点、盾击判定或格挡遮挡体。
  - 每个模型为独立参数化 `gen` 函数（切面构建器）；派发表仅做 `id → gen` 映射。中盾含交叉辐条与低盾凸；塔盾由中央面与后折两翼闭合截面挤出（仅上下包边，无盾凸）；剑/重剑共用收尖刃面轮廓，剑格饰件与握点分离；长枪含套筒与握带，霰弹枪含准星与护木箍，投掷物复用手持模型。
  - `createWeaponMesh` 在构建时将主握点对齐模型原点并烘焙固有前倾/刃面，运行时无外部握持节点。
  - 命中箱由各 `gen` 显式声明 `WeaponLocalHitBox`（`reach = center.y + half.y − gripY`）；`supportGripOffset` 由各体形 `equipment/weapons.ts` 声明。
- **战斗移动腿层**：`blocking` 与 `attacking`（含蓄力与普通攻击）在水平速度达到 `ENGAGED_WALK_MIN_SPEED` 时，在人形组合树腿层叠加下半身行走步态（仅写髋/膝，见 `humanoid/skeleton_animation/progress_graph.ts`）。
- **支撑进度与快照**：生产动画系统通过 `supportProgress` 提供当前实际采样的移动周期（人形持盾/攻击移动取下身步态进度）。过渡前由姿态处理器还原基础关节，确保视觉修正不进入 `snapshotJoints`；末端与躯干使用与根一致的插值系数。

## 兽形变形时机

动画上下文的 `deferDeform` 供物理步使用。开启后仍写入骨骼姿态，由渲染插值结束时统一更新放样和翼膜。直接调用动画的预览默认同步更新网格。

## 陷阱

- **状态过渡混合排除 `root`**（详见根 `AGENTS.md` 高危红线）：`joint_blend.ts` 的 `snapshotJoints` 禁止包含根关节。
- 左右镜像由模型槽位统一 `scale.x = -1`；`gen` 内不得写死左右。仅左撇子镜像非对称网格，右撇子副手不缩放。
- 本目录禁止 import `body_form/humanoid/` 或任何具体体形实现。
- 材质与 `CanvasTexture` 必须经 `mesh_builder` 登记并随 `dispose` 释放。

## 关联

- 体形计划与切换：[`body_form.md`](../body_form/body_form.md)
- 人形分包：[`body_form/humanoid/humanoid.md`](../body_form/humanoid/humanoid.md)
- 姿态处理：[`pose_processing.md`](../pose_processing/pose_processing.md)

人型手持武器保留网格创建时的握点平移。挂背的局部摆放只在收起期间生效，取回和切换惯用手后恢复相应槽位的握点。长枪、战锤、战斧的副握距从主握点沿柄轴正向计算。

双持副手首次挥击时独立分配刀光，按副手刀尖世界坐标采样。刀光沿刃轴展开，直刺时横向收窄，采样点间以 Catmull-Rom 曲线细分。两条轨迹独立消隐，新一击从新采样点开始。剑类副握点沿柄向后，长柄武器沿杆向前。

## 连段与接触反馈

queuedAttack 表示已确认的下一段，仅供姿态预采样。游玩中，长剑、战斧和战锤在命中结算时以命中武器判定盒中心发出短促碎屑，不生成水平扩散环。挥空仅保留武器轨迹。配置 thrustTrail 的直刺沿刃轴展开尖形亮带，随模型缩放，在采样结束后按轨迹寿命消隐。

投掷物离手时，模型的 `syncThrownWeapon` 按实际武器的弹丸类型和攻击阶段控制手持副本。仅恢复本次投掷隐藏的武器，保留原本不可见的装备。
