# 交互系统（character/interaction/）

纯类型交互领域契约（不依赖 `entity/`）：描述可交互目标与提供者接口，供角色状态机与交互物/掉落物系统共同引用。

## 约定

- **领域模型**：`InteractionTarget`、`InteractionProvider` 及交互时序/距离常量（`INTERACTION_DURATION`、`INTERACTION_ACTIVATE_TIME`、`INTERACTION_MAX_DISTANCE`、`INTERACTION_MAX_ANGLE_COS`）均定义于 `types.ts`。
- **提供方与汇总**：实现方为 `entity/interactable/` 与 `entity/item/`，可选实现 `activateInteraction(key)` 仅激活本提供者产出的目标。`modes/play/interaction/` 负责候选筛选、默认选中（近身交互物需面向，掉落物优先镜头前方最近项，无则取列表最近项）、循环切换、目标锁存与提示 UI。
- **输入动作**：`input/` 注册 `'interact'`（默认 `KeyF`），读取时用 `input.wasActionPressed('interact') && input.isActionActive('interact')` 防止被更长组合遮蔽。
- **状态机契约**：`CHARACTER_STATES` 含 `'interacting'`，handler 见 `character/state_machine/states/interacting.ts`。进入时清零水平速度并朝向目标（`world.ts` 处理朝向），期间受击/死亡可打断，满 `INTERACTION_DURATION` 后按地面支撑与移动输入回到 `walking` / `idle` / `falling`。`idle` / `walking` 中 `to: 'interacting'` 守卫要求 `input.interact && state.interaction.active`，且排序先于 `jumping`（`walking` 中也先于 `idle`）。
- **激活时机**：交互与拾取共用 0.45 秒动作，伸手至中点（0.225 秒）生效。渲染帧采样输入并锁存目标，首个固定步消费进入 `interacting`；固定步推进至 `INTERACTION_ACTIVATE_TIME` 时仅调用所选目标对应的提供者。近身交互物在生效时复核范围与角色水平朝向，转动镜头不取消动作。已展开梯子的上梯请求在固定步直接复核并启动上梯状态，空中也可抓梯；攀爬中按交互键松开。
- **姿态动画**：`interacting` 基础姿态位于 `body_form/humanoid/skeleton_animation/pose_fns.ts`（非循环，时长与 `INTERACTION_DURATION` 一致），不受 `adjustArmsForHoldMode` 影响。
- **模式接线**：`edit` 模式选中交互物时通过面板按钮或 `interact` 快捷键直接调用 `activate(id)`（跳过动画）。游玩模式由 `main.ts` 注册交互物与掉落物；展示模式由 `setupShowcasePlayer` 注册交互物（背包展示额外注册掉落物），退出舞台时销毁提示与滚轮监听。

## 陷阱

- **保持领域层纯净**：`character/interaction/` 禁止依赖 `entity/`，实体通过 `InteractionProvider` 向上提供只读描述。
- **目标锁存**：交互按下时即锁存目标键，后续切换或滚轮不得影响已发起的交互动作。
- **无 `index.ts`**：直接从 `src/character/interaction/types.ts` 导入。

## 关联

- 交互物实体：[`../../entity/interactable/interactable.md`](../../entity/interactable/interactable.md)
- 状态机：[`../state_machine/state_machine.md`](../state_machine/state_machine.md)
- 角色状态子域：[`../state/state.md`](../state/state.md)
