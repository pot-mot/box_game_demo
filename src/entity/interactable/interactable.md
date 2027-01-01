# 交互物子系统（`entity/interactable/`）

独立实体系统（`EntityInfoSource` + `EntityTickHandler`），实现 `InteractionProvider` 接入游玩与展示模式交互。

## 约定

- 梯身网格和攀爬状态共用 `ladderLayoutOf` 推导横档数量和间距。梯子提供尺寸和出入口，角色状态机负责速度与体力。

- 场景交互使用朝向物体的近身范围。范围从交互物表面外扩约 0.5 格，宝箱仅能从盖子前侧操作，普通门在门洞前、后两面都有独立范围，单向门只绘制并收集允许操作的一侧，窄边沿局部 X 的单开门按局部 X 判侧。梯身前侧可抓梯，梯顶后侧包含平台落脚点，可踢落收起的梯子。升降梯范围随平台高度移动。编辑面板直接激活沿用原有语义。

- **10 类交互物**（见 `kinds.ts` 的 `INTERACTABLE_KINDS` 与 `behaviors.ts` 的 `BEHAVIORS`）：
  - `save_point`：点燃回满血、记重生点并缓存存档；已激活点换色。
  - `teleport`：打开地图/传送面板，自身注册为传送点（`name` 为稳定身份键，不随语言切换）。
  - `switch`：`toggle` 翻转发布信号 / `momentary` 按下后延时复归。
  - `push_door_single` / `push_door_double`：门扇绕较宽水平边（门轴）旋转 90°，完全打开时禁用碰撞体；支持信号驱动、单向约束（`oneWaySide` / `lockOpen` 开启后不可关闭）与锁钥约束（`requiredKeyId` / `consumeKey` / `unlocked`）。
  - `gate`：沿 `+Y` 移动 `travel`，信号驱动，支持单向与锁钥约束，以 `setTranslation` 瞬移。
  - `chest`：打开双栏容器 UI（俄罗斯方块网格），支持预置战利品（`initialLoot`）与盖子动画。
  - `elevator`：两高度间往返，`F` 键在「运行 → 就地停止 / 暂停 → 继续 / 端点 → 反向」间切换；信号驱动设 `target` 并清除暂停。
  - `breakable`：不可交互，仅受 `breakableBy` 列表内来源（`melee` / `ranged` / `explosion` / `roll`）扣血，归零碎裂并掉落。
  - `ladder`：支持未放下时顶端踢落，以及在已展开梯身的任意高度挂上和松开；局部 `+Z` 指向梯前开放空间，`collectInteractionTargets` 按局部坐标过滤梯身前侧与顶端后侧平台及横向范围，防隔墙上梯。
- **跨领域钩子与信号总线**：`InteractableRuntimeContext` 经 `hooks`（`onSavePoint` / `onTeleport` / `onOpenChest` / `onBreak`）向宿主派发跨领域动作，本包不依赖角色 / 背包 / 地图模块。`SignalBus`（`Map<string, boolean>`）驱动同通道多订阅者，读档后重建信号状态。
- **可破坏战斗集成**：经角色系统 `registerWorldDamageTargets` 注册 `WorldDamageTarget`（定义见 `src/character/combat/world_targets.ts`），近战 / 远程 / 爆炸 / 翻滚命中路径投递来源类别；`breakable` 行为在 `source ∉ breakableBy` 时返回 `false`（不消费命中，如子弹继续飞）。
- **视觉与编辑面板**：网格经 `entity/common/render/mesh_builder.ts` 使用共享表面材质（`getSurfaceMaterial`），行为按具名子节点（`door` / `gate` / `platform` / `lid` 等）驱动局部变换。编辑面板 `ui/InteractablePanel.vue`（经 `ui/panel.ts` 装配）保留既有 `climbHeight` / `initiallyDeployed` 等控件契约。
- **浮动原点**：换原点时同步平移基准位置、支撑速度计算用的上一步位置及单向门判侧使用的玩家位置；动画进度与相对行程保持不变。
- **存档**：类型 `interactable`（`SavableInteractable`），校验逐 kind `.catch` 回退默认，未知 kind 丢弃；宝箱 `container` 中未知物品 id 由 `inventoryFromSave` 安全处理。

## 陷阱

- **移动平台载客禁止 `setNextKinematicTranslation`**：`gate` / `elevator` 等 `kinematicPositionBased` 平台必须以 `setTranslation` **瞬移**（多物理子步下 `setNextKinematicTranslation` 会把整帧位移压进首个子步导致上升抖动）。`physics/world.ts` 按平台实际位置 / 四元数差分写入 `SharedWorld.movingSupports`，由角色系统在 `world.step` 前按真实接触 `groundBodyHandle` 做**位置携带**（非速度叠加），对所有被支撑角色（含 AI）生效。
- **碰撞类别 fail-closed**：所有碰撞体必须 `categoryCollisionGroups(INTERACTABLE_COLLISION_GROUP, mask, 'interactable')`。
- **共享材质禁止 `dispose`**：`meshDispose` 只释放 builder 登记的几何。

## 关联

- [interaction.md](../../character/interaction/interaction.md) — 交互目标收集与提示契约
- [physics.md](../character/physics/physics.md) — 移动支撑携带与接触判定
- [inventory.md](../../inventory/inventory.md) — 宝箱容器与钥匙物品
- [save_load.md](../../save_load/save_load.md) — 存档校验与兼容
