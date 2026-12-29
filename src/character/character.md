# 角色领域（character/）

角色独立领域层：阵营、原型、锁定点、惯用手、受击子块、韧性/倒地属性、体力/飞行与 AI 原点策略定义；不依赖 `entity/`。

## 约定

- 基础跳高经装备跳高倍率及负重档位计算，生成默认值为 1.25 格。

- `yawDelta(target, current)` 统一计算最短有符号转角，允许任一方向跨过 ±π 或累积多圈。

- `equipment/load.ts` 统一按装备目录和实际槽位计算负重。基础速度与跳高不回写，`jumpHeightOf` 提供负重修正后的跳高。

- **基础领域文件**：阵营见 `faction.ts`（涂色唯一入口在 `entity/character/appearance/constants.ts` 的 `factionColorOf`）；原型见 `archetypes.ts`；锁定点见 `lock_point.ts`；惯用手见 `handedness.ts`（`HANDEDNESS`、`mainHandSide` / `offHandSide`，右撇子 canonical 约定见根 `AGENTS.md`）。
- **韧性 / 倒地配置**：`CharacterConfig`（见 `state/types.ts`）提供 5 个可选字段（`poiseMax`、`poiseRegenDelay`、`poiseRegenPerSec`、`knockdownDuration`、`getUpDuration`），缺省回退 `combat/constants.ts`，经 `spawnEntity` 汇总进 `CombatComponent`。倒地方向与缓动角度存 `state.timers.knockdownFallDirX/Z` 与 `knockdownFallAngle`，由 `world.ts` 合成根旋转。
- **体力与飞行**：体力基础配置在 `CharacterConfig.stamina`（可选，回退 `stamina/constants.ts`），运行时值在 `state.stamina`。`CharacterConfig.flightEnabled`（默认 `false`）控制双击跳跃键能否飞行，任意体形均可开启，存档持久化。
- **行为原点策略 / 追击半径**：定义见 `ai_strategy/types.ts`（`ORIGIN_SUB_STRATEGIES`）与 `ai_strategy/origin.ts`（`DEFAULT_ORIGIN_CONFIGS`）。运行时字段在 `state.ai`（`originStrategy`、`originInterval`、`chaseLeashRadius`、`aiBlockDuration`、`aiBlockCooldown`、`aiMeleePause`、`aiResumeRatio`）。

- 受击块世界化可传入已有输出对象。局部旋转轴按欧拉角对象及三个角度缓存，世界矩阵和形状尺寸每次重新计算。

## 陷阱

- **索敌距离与视线**：AI 发现目标与玩家索敌均以观察者身体中心算三维距离（AI 取目标身体中心，玩家逐个检查锁定点；体形眼高用于遮挡查询）。远程 AI 开火另用 `inTargetVolume` 校验射程与上下各 60° 限制（含边界）。
- **角色锁定点解析**：默认锁定点恒为身体最中心（`body.translation()`，不落数组），额外点 = 关节 id + 关节本地偏移（`CharacterState.lockPoints`）。解析前必须先 `updateWorldMatrix(true, false)` 再 `localToWorld`（动画写入后 `matrixWorld` 可能滞后）；找不到关节时跳过，锁定期间点被移除即自动解除。

## 关联

- 护甲与肢体：[`armor/armor.md`](armor/armor.md)
- 战斗运行时与韧性：[`combat/combat.md`](combat/combat.md)
- 武器与攻击链：[`weapon/weapon.md`](weapon/weapon.md)
- 体力：[`stamina/stamina.md`](stamina/stamina.md)
- 角色状态：[`state/state.md`](state/state.md)
- 状态机：[`state_machine/state_machine.md`](state_machine/state_machine.md)
- 交互领域：[`interaction/interaction.md`](interaction/interaction.md)
- AI 原点运行时：[`../entity/character/ai/ai.md`](../entity/character/ai/ai.md)
- 外观：[`../entity/character/appearance/appearance.md`](../entity/character/appearance/appearance.md)

`movement.ts` 维护四体形地面走跑默认速度。走速 `speed` 继续作为翻滚、游泳等动作的速度基准，独立的 `sprintSpeed` 只影响地面跑步。
