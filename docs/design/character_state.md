# 角色状态（state）权威规范

> 状态：**权威规范（强制执行）**。`AGENTS.md`、模块文档与实现不得与之冲突。

定义 `CharacterState` 作为角色唯一权威数据存储的边界、子域与写入所有权。

## 约定

- **单一真源**：属性、装备、计时器、状态机信息、物理量、AI 状态、输入意图、交互、环境、动画参数与动画当前信息均只存于 `entity.state.*`。
- **引擎句柄分离**：Rapier `RigidBody` / `Collider`、Three `Group` / `Mesh` / 材质、渲染缓存、求解工作区与插值历史存放于 `CharacterRuntime`，不得进入 state。
- **概念区分**：`CharacterState` 是运行时数据仓库；`CharacterStateName` 是状态机状态名联合；`BodyForm.base`（类型 `BodyFormBase` / `BodyFormResolved`，计算函数 `resolveBodyFormBase`）是静态体形基础定义；`BodyClipStateMeta` 是动画状态名元数据。
- **目录分层**：基础接口在 `src/character/state/`（领域层，不依赖 `entity/`）；各体形具体实现在 `src/entity/character/body_form/<form>/state/runtime.ts`。
- **派生数据**：姿态、骨骼世界矩阵、渲染插值快照属于派生数据，不作为权威写入 state。支撑状态（`CharacterState.support`）随角色重建，不入档。

## 子域与写入所有权

每个子域仅允许对应所有者写入，其余系统只读：

| 子域 | 内容 | 写入者 |
|---|---|---|
| `identity` | id、isPlayer、config、bodyFormId | 生成 / 切换体形 |
| `attributes` / `combat` | 生命、韧性、格挡槽、最终数值与武器运行时 | 装备 / 属性系统 |
| `stamina` | 体力当前值与修正 | 状态机 / 装备变更 / 面板 |
| `equipment` | 武器槽、护甲/肢体、`bodyState` | 装备 / 属性系统 |
| `timers` | 受击、无敌、冷却、状态计时 | 对应拥有系统（combat / state_machine / ai） |
| `stateMachine` | 当前/上一状态、阶段、攻击段/计时/蓄力/保持 | 状态机 |
| `physics` | 位置、朝向、线/角速度、垂直速度、着地、法线 | 物理步 |
| `ai` | 策略、目标、导航、最后可见位置快照、反应窗口 | AI |
| `input` | 移动 / 视角 / 格挡等意图 | 输入层 |
| `interaction` | 交互目标、计时、攀爬运行态 | 交互系统 |
| `environment` | 流体比例、区域场 | 区域 / 环境系统 |
| `animation.params` | 速度、转向、瞄准、蓄力、持握语义、盾、武器类、惯用手 | 物理 / 状态机 / 战斗 / AI / 输入 |
| `animation.current` | 当前组合 id、根 progress、层有效权重、事件游标 | 动画系统（只写快照） |

## 陷阱

- **禁止共享 `config` 引用**：`state.config` 会被面板和换体形直接写入（`bodyFormId`、速度、飞行、体力等）。`spawnEntity` 必须深克隆 `config`（含 `bodyState` / `stamina` 嵌套），严禁直接引用 `DEFAULT_CHARACTER_CONFIG` 或 reset/读档快照中的对象。
- 禁止在 `CharacterEntity` 上新增游戏数据字段或访问器，或在动画/骨骼/AI/战斗模块另建数据副本。
- 禁止将 Rapier / Three 句柄写入 `character/state`。
- 禁止动画系统回写 `animation.params`，或用 `state.animation.current` 反向驱动游戏逻辑。

## 关联

- 模块文档：[`src/character/state/state.md`](../../src/character/state/state.md)
- 动画组合规范：[`docs/design/animation_composition.md`](animation_composition.md)
- 角色贴地设计：[`docs/design/character_grounding.md`](character_grounding.md)
