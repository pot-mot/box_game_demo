# 角色状态（character/state/）

定义角色唯一权威运行时数据结构 `CharacterState` 及其子域写入所有权。

## 约定

- `interaction.ladder` 记录梯身横档间距、本步实际垂直速度和连续加速标志。走跑速度每步按角色配置与装备计算，梯子状态不入档。

- 连续腾空峰值、离台和输入缓冲、已用额外跳跃次数保存在 `stateMachine.air`。传送重置该数据，Y 峰值不受仅平移 XZ 的浮动原点影响。
- `animation.params` 的 `strideProgress`、`forwardSpeed`、`drive` 和 `landing` 由物理步维护，分别记录步相、前向速度、起停和落地响应。仅用于运行时，不入档。

- **单一真源**：全部字段定义见 `types.ts`（`CharacterState`、`CharacterConfig`、`BodyState`、`CharacterStateMachineData`）。`CharacterRuntime`（`entity/character/runtime.ts`）同时持有 `state` 与引擎句柄；`CharacterEntity` 只保留 `state`、引擎句柄与状态机逻辑对象，全部游戏数据读写统一走 `entity.state.*`。
- **子域与写入所有权**：
  - `identity`：生成 / 体形切换
  - `config`：生成 / 面板 / 存档
  - `bodyState`：体形 / 装备（不透明键值；通用 `attackModule`，人形额外 `handedness`）
  - `combat`：战斗 / 状态机 / 装备。战斗剩余时间、当步信号和上次有效持握模组均为运行期数据，不入档
  - `stamina`：状态机（扣除/恢复）、装备变更（重算修正）、面板（当前值）、存档载入
  - `support`：支撑意图、锁定、锚点与坡度平滑量（运行期，不入档；展示预览覆盖仅限当前实例）
  - `stateMachine`：状态机（仅存数据，不含逻辑对象），水中加速由当前动作状态判定。`swimKickSpeed` 记录单次蹬水的剩余上升速度，允许跨越水面切换至下落时延续
  - `physics`：物理步
  - `ai`：AI / 面板（近战停顿秒数与恢复比例入档，剩余停顿、续招标记、耗尽状态及失视记忆不入档）
  - `timers`：拥有该计时器的状态 / 战斗
  - `interaction`：交互系统（含运行期不入档的 `ladder`）
  - `environment`：区域 / 环境系统
  - `lockPoints` / `hurtProfile` / `hurtBlocks`：配置与碰撞同步
  - `animation.params`：物理 / 状态机 / 战斗 / AI / 输入
  - `animation.current`：动画系统（只写当前信息）

## 陷阱

- **禁止另存副本**：不得在 `CharacterEntity`、动画、骨骼、战斗、AI 中复制 `state` 同类数据。
- **禁止放入引擎句柄**：Rapier / Three 对象不得进入 `CharacterState`。
- **动画单向数据流**：动画系统只写 `animation.current`，禁止回写 `animation.params`。
- **测试工厂隔离**：`test_state.ts` 仅限测试使用，生产代码必须走 `BodyForm.createState`。

## 关联

- 设计规范：[`../../../docs/design/character_state.md`](../../../docs/design/character_state.md)
- 体力子域：[`../stamina/stamina.md`](../stamina/stamina.md)
- 战斗子域：[`../combat/combat.md`](../combat/combat.md)
