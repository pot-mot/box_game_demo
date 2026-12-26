# 角色状态（character/state/）

定义角色唯一权威运行时数据结构 `CharacterState` 及其子域写入所有权。

## 约定

- `animation.params` 的 `strideProgress`、`forwardSpeed`、`drive` 和 `landing` 由物理步维护，分别记录步相、前向速度、起停和落地响应。仅用于运行时，不入档。

- **单一真源**：全部字段定义见 `types.ts`（`CharacterState`、`CharacterConfig`、`BodyState`、`CharacterStateMachineData`）。`CharacterRuntime`（`entity/character/runtime.ts`）同时持有 `state` 与引擎句柄；`CharacterEntity` 只保留 `state`、引擎句柄与状态机逻辑对象，全部游戏数据读写统一走 `entity.state.*`。
- **子域与写入所有权**：
  - `identity`：生成 / 体形切换
  - `config`：生成 / 面板 / 存档
  - `bodyState`：体形 / 装备（不透明键值；通用 `attackModule`，人形额外 `handedness`）
  - `combat`：战斗 / 状态机 / 装备
  - `stamina`：状态机（扣除/恢复）、装备变更（重算修正）、面板（当前值）、存档载入
  - `support`：支撑意图、锁定、锚点与坡度平滑量（运行期，不入档；展示预览覆盖仅限当前实例）
  - `stateMachine`：状态机（仅存数据，不含逻辑对象）
  - `physics`：物理步
  - `ai`：AI / 面板（含运行期不入档的 `lastSeenTarget` / `lostSightTimer`）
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
