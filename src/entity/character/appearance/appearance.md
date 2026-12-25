# 外观共享工具（entity/character/appearance/）

刀光使用世界系采样。换原点时同步平移已有顶点和采样队列，后续更新直接写入同一几何缓冲。

武器使用切面构建器。中盾有交叉辐条和低盾凸，塔盾由中央面与后折两翼共用的闭合截面整体挤出，仅上下边缘包边，无盾凸。长枪有套筒与握带，霰弹枪有准星与护木箍，投掷物复用手持模型。剑和重剑共用收尖刃面轮廓，剑格饰件与握持点分离。握点、攻击箱和支撑手烘焙仍使用武器配置。

> 状态：当前实现。
> 人形骨架 / 模型 / 动作 / 支撑手见 [`body_form/humanoid/humanoid.md`](../body_form/humanoid/humanoid.md)。
> 体形注册与运行时切换见 [`body_form.md`](../body_form/body_form.md)。

## 约定

本目录只保留**跨体形共用**的外观工具，不包含人形专有实现。

- `types.ts`：`FormModel` / `AnimationContext` / `HumanoidAnimationContext` / `WeaponEquipConfig` /
  `AppearanceSystem` / `CharacterColorPalette`。
- `constants.ts`：阵营调色板 / `factionColorOf` / `SELECT_PALETTE` / `walkSpeedScale` /
  `STATE_BLEND_DURATION` / `WEAPON_GRIP_FLEX` / `PRESET_PALETTE` / 格挡与死亡姿态时长等共享常量。
- `mesh_builder`（已上提至 `entity/common/render/mesh_builder.ts`，交互物等共用）：程序化几何/材质工厂，统一登记并在 `dispose` 释放。
- `weapon_mesh.ts`：全部武器网格生成器 + 固有握持 `WEAPON_MESH_GRIPS` + 本地命中箱。
- `weapon_trail.ts`：刀光拖尾。
- `skeleton_bridge.ts`：场景 Group 与领域骨架桥接（人形 / 生物共用）。

## 渲染模型契约

`CreatureModel` 是世界主循环 / 近战执行器 / 动画系统唯一依赖的模型门面：

- `group` / `jointGroups` / `jointParts` / `colliderMeshes`
- `equipWeapon` / `setOffhandStowed` / `setHandedness` / `removeWeapon`
- `equipArmor` / `equipLimbs`（人形专用快捷入口）
- `equipEquipmentState`（通用：按体形 `equipSlots` 挂载护甲 / 肢体外观；各体形自带构建器）
- `weaponGroup` / `weaponAttackBoxes` / `weaponSupportGripOffset` / `offhandWeaponGroup` / `offhandWeaponAttackBoxes`
- `updateDeform?` / `recolor` / `dispose`

`jointParts` 仅服务外观 / 拾取；**受击块不读取其几何**，只使用 `BodyForm.skeleton.hurtProfile`。

## 武器网格

- 每个武器模型是独立参数化 `gen` 函数，派发表只做 id → gen 映射；新增 / 修改外观只改对应 gen。
- 握持（握把对齐模型原点 + 固有前倾 / 刃面）在 `createWeaponMesh` 内烘焙，运行时无外部握持节点。
- 命中箱由各 gen 显式声明（`WeaponLocalHitBox`），`reach = center.y + half.y − gripY`。
- `supportGripOffset` 由武器数据声明（`body_form/<form>/equipment/weapons.ts`）。

## 格挡 / 攻击移动时的下半身叠加

- `blocking` 与 `attacking`（含蓄力与普通攻击）在水平移动时会以 `ENGAGED_WALK_MIN_SPEED` 为阈值叠加下半身行走步态。
- 叠加是 humanoid 单一组合树中的腿层：只写腿链关节（髋 / 膝），不覆盖上半身格挡 / 攻击姿态；
  实现见 `humanoid/skeleton_animation/progress_graph.ts`。

## 陷阱

- **状态过渡混合禁止包含根关节**：`joint_blend.ts` 的 `snapshotJoints` 必须排除 `root`。根位移由物理 body / 展示根姿态管理，根旋转由世界朝向管理；把根纳入快照会与位置同步互相拉扯，编辑模式连续战斗时表现为模型闪回切换前坐标 / 原地抖动。所有体形与动作共用该快照函数。
- 武器/护甲/肢体网格的左右镜像由模型槽位统一 `scale.x = -1`，`gen` 内不得写死左右。
- 非对称网格仅左撇子镜像；右撇子副手不缩放。
- 共享层禁止 import `body_form/humanoid/` 或任何具体体形实现。
- 材质与 CanvasTexture 必须经 builder 登记，随 `dispose` 释放。

## 支撑进度与快照

生产动画系统通过 `supportProgress` 提供当前实际采样的移动周期，人形持盾、攻击叠加行走时取下身步态进度。过渡前由姿态处理器还原基础关节，视觉修正不进入 `snapshotJoints`。末端、躯干使用与根一致的插值系数。
