# 角色动作状态机

角色底层动作有限状态机（`src/character/state_machine/`），驱动移动、跳跃、翻滚、游泳、飞行、攀爬、格挡、受击倒地与攻击连段。

## 约定

- `ladder_climb` 上下行速度等于方向投影乘有效行走速度的 50%。长按加速时改用有效跑速的 50%，体力耗尽自动退回普通速度。跑速不高于走速时不加速也不额外扣费。动画使用限位后的实际垂直速度。

- `drinking` 是独立站定动作，可在有支撑的待机、走路和跑步中起手。受击和离地可打断，物品消耗与治疗由游玩层在饮用生效点结算。

- 普通移动由 `air.ts` 处理离台宽限、玩家跳跃缓冲、装备额外跳跃和落地卸力。空中再跳消耗一次跳跃体力并重设纵向速度，受控、飞行、水中和攀爬期间由相应状态处理。自由落体独立限制纵向速度。

- 倒地时按当前朝向到倒向的最短转角预估翻身时长，与姿态步共用 `yawDelta`。

- 行走、持盾步行和空中操向使用负重行走倍率，奔跑、游泳与飞行分别使用各自倍率。跳跃和玩家蹬水使用有效跳高。翻滚与攻击段的独立移动不套用负重修正。
- 地面近战保留切向动量，按武器响应率向阶段目标速度收敛。无输入的微小残速归零，避免沿坡漂移。近战前摇可翻滚取消，后摇达到 55% 后也可翻滚取消，挥击不允许。翻滚使用独立的 `ROLL_BASE_SPEED`，仅叠加装备移速乘数，调整走跑速度不影响翻滚距离。

- **单状态单文件**：每个状态位于 `states/`，导出 `StateHandler`（`enter` / `update` / `exit` / `transitions`）；`machine.ts` 统一检查转换守卫并派发 `onStateChange`。状态名唯一真源见 `state_names.ts` 的 `CHARACTER_STATES`。
- **依赖方向**：`entity/character/` → `character/state_machine/` → `character/types.ts`；状态通过 `CharacterEntity` 直接操作 `body` / `mesh`。
- **攻击连段与阶段**：`attacking` / `air_attacking` / `swim_attacking`（`ATTACK_STATES`）共用 `states/attacking/segment.ts` 的段调度；段定义与 `next` 转换归武器模组拥有（见 [`weapon.md`](../weapon/weapon.md)），禁止在角色侧重建槽位或连段索引。阶段子状态经 `states/attacking/index.ts` 的 `registerPhaseHandler` 注册，未注册走默认行为。
- **蓄力与预输入**（`attacking` / `air_attacking` / `swim_attacking` 共用）：一旦「按住 → 松开」（`attackCharge > 0`）即置位 `combat.chargeCommitted`，动作阶段再次按住不会冻结或续蓄；`enterAttackSegment` 与状态 `exit` 清零。连段预输入只在后摇窗口（`combat/attack_runtime.ts` 的 `inRecoveryWindow`）写入缓冲，抬手 / 挥斩阶段忽略。
- **跑步 `sprinting`**：`idle` / `walking` 在 `input.sprint`（长按翻滚键超过阈值）且移动时进入，读取独立的 `sprintSpeed`，叠加装备移速和负重跑速系数；短按松开触发翻滚，长按本次不触发翻滚。
- **飞行 `flying` / `fast_flying`**：`idle` / `walking` / `sprinting` / `jumping` / `falling` 在 `input.fly`（双击跳跃键边沿）且 `config.flightEnabled === true`、体力未耗尽时进入。允许飞行时免除坠落伤害，无需实际起飞或保有体力。水平沿用空中操控，`input.flyLift`（Z / X）控制升降；进入时关闭刚体重力、退出恢复；再次切换、体力耗尽或主动下降触地退出。长按加速并水平移动或升降时进入加速飞行，目标速度乘 1.5。换速保留起飞计时、重力设置与振翅相位，悬停恢复普通飞行。
- **体力结算**：`machine.ts` 通常每物理步先调用 `updateStamina` 再检查转换。水中移动在高优先级转换检查后由 `resolveWaterMovement` 结算，避免转入攻击、漂浮或出水时多扣一次体力。进入 `attacking` / `air_attacking` / `rolling` / `jumping` 前守卫校验 `canAffordStaminaEntry` 并在进入时扣除（连段每进新段再扣一次）；一次性动作有剩余体力即可透支最后一次。地面探索跑步按行走恢复，战斗跑步 / 飞行按秒扣除。举盾默认按格挡命中扣除，另支持配置持续费用。战斗跑步 / 格挡耗尽后需恢复至上限 10% 方可重入。详见 [`stamina.md`](../stamina/stamina.md)。
- **水体状态**由 `SWIM_ENTER_FLUID` / `SWIM_EXIT_FLUID` 滞回判定。转换目标 `water_movement` 仅表示按输入解析水中动作，不写入运行时状态。入水、攻击结束和水中切换均在同一步进入实际动作并应用速度。
  - 无输入为 `floating`。水平移动为 `swimming` / `fast_swimming`，斜向游动保留升降分量。仅竖直移动为 `ascending` / `fast_ascending` 或 `descending` / `fast_descending`，保持直立。
  - 玩家点按空格进入 `swim_jumping`，保留水平操控。持续升降优先于蹬水，水中攻击仍由 `swim_attacking` 驱动。
  - 玩家在游泳、漂浮和水中攻击时共用 `swimVelocityY`，升降键控制持续上浮 / 下潜，基础速度为 1.75 m/s。空格按下时单次蹬水，按地面跳高的一半计算初速度，逐步减速。离水后仍有浸没时延续上升曲线，完全出水后交给空中物理，升降键可接管并取消余速。AI 保留自然浮力与导航蹬水。长按加速时水平及主动升降速度乘 `SWIM_BOOST_MULTIPLIER`（1.5），不放大蹬水冲量和自然浮力。体力耗尽当步回到普通游速。`swim_attacking` 属于 `ATTACK_STATES`（不入 `BASE_CLIP_STATES`），复用段调度、蓄力与体力消耗。俯卧前倾（`SWIM_PRONE_PITCH`）仅对 `uprightRoot !== false` 的竖直体形施加，由 `entity/character/physics/pose_step.ts` 合成。
- **攀爬梯子**（`ladder_mount` / `ladder_climb` / `ladder_dismount`）：顶部过渡采用 L 型路径，梯身中途挂上时保留当前脚底高度，攀爬中按交互键原地脱梯；`ladder_climb` 优先按相机水平前向 `input.forwardX/Z` 投影使 `W` 上爬、`S` 下爬。攀爬期间关闭刚体重力；退出非梯子状态、死亡、硬直或 `reset` 时恢复 `gravityScale = 1` 并清理 `state.interaction.ladder`。四体形均提供独立三态采样器，期间跳过武器覆盖与 `turnAim`。

## 陷阱

- **倒地 / 起身**（`states/knockdown.ts` / `states/getting_up.ts`）：`any → knockdown` 由 `machine.ts` 全局分支处理（`dying` 优先级更高）。`knockdown` 期间清水平速度、挂全程完全免疫 `hitImmunityTimer`，前 `KNOCKDOWN_FALL_RATIO` 完成 0→90° 倒下、后半段保持伏地静止；`getting_up` 分「前置翻身（按 `GET_UP_TURN_SPEED` 转至正伏地，首帧按实际朝向重算 `getUpTurnDuration`）」与「爬起」（阶段比例与 `pose_fns.ts` 共用 `GET_UP_PLANT_END` / `GET_UP_PUSH_END`）。受击方向按世界冲击向量投影到角色本地坐标，独立于惯用手。倒地沿锁定倒向分配躯干、头颈与四肢动作，起身翻转期间持续重算局部方向，撑起时混回起身片段。倒地末帧与起身首帧同姿零跳变；倒地与爬起段锁朝向防躺地打转。`getting_up.exit` 清免疫并回满韧性。
- **格挡 / 破防**（`states/blocking.ts` / `states/guard_broken.ts`）：`input.block` 每帧由 `machine.ts` 同步到 `entity.state.combat.blockHeld`；`blocking` 按盾 `moveSpeedMultiplier` 限速移动，可被翻滚 / 受击 / 坠落中断。`any → guard_broken` 由 `machine.ts` 全局分支处理（优先级低于倒地 / 起身 / 死亡）；`guard_broken` 硬直锁位移，结束 `exit` 回满 `guard`。格挡移动时下半身叠加行走步态。
- **攻击阶段移速**：有移动输入时按阶段 `moveSpeedMultiplier` 缩放速度；蓄力保持且阶段声明 `chargeMoveSpeedMultiplier` 时优先用后者。攻击移动时叠加下半身行走步态（不依赖蓄力保持）。
- **`walking.ts` 转换顺序**：`to: 'attacking'` 必须排在 `to: 'idle'` 之前，否则远程 AI 站定攻击、移动清零当帧会先转 `idle` 而漏掉起手。
- **死亡倒地方向**：`dyingPose` 保持直立不转根关节；倒向取 `DamageEvent.dirX/dirZ` 写入的 `combat.lastHitDirX/Z`（无记录默认向后倒），仅 `uprightRoot !== false` 的竖直体形合成 `dyingFallAngle` 根旋转。任何新增伤害路径必须携带方向。
- **空中攻击禁转跳跃**：`air_attacking` 不得添加 `→ jumping` 转换（会触发二段跳）；结束只回 `walking` / `idle`（有支撑）或 `falling`（或按输入恢复水中移动）。`air` 段不可蓄力。自身冲击由段数据 `AttackSegment.impulses` 经 `combat/attack_impulses.ts` 的 `fireSegmentImpulses` 在段内时刻消费一次，不得移回 `enter`。
- **物理与地形常量**：状态机物理参数集中于 `src/character/state_machine/constants.ts`（`SLOPE_TRANSIENT_MIN_NY` 等瞬态棱法线容忍用于胶囊跨 trimesh 棱线防甩飞）。

## 扩展指南

新增状态时须同步完成：
1. 在 `states/` 创建状态文件，加入 `state_names.ts` 的 `CHARACTER_STATES`，并在 `machine.ts` 的 `STATE_HANDLERS` 注册。
2. 人形侧：在 `entity/character/body_form/humanoid/skeleton_animation/system.ts`、`pose_fns.ts` 的 `BASE_POSE_SAMPLERS` 与 `body_form/humanoid/state/form_base.ts` 的 `HUMANOID_CLIP_STATE_META` 补齐（禁止占位）。
3. 非人形侧：同步 `creatureStateMeta`、姿态映射与展示动作。
4. 补 i18n 显示名（`entity.state.*` / `bone_edit.state.*`）。

## 关联

- 武器与连段：[`src/character/weapon/weapon.md`](../weapon/weapon.md)
- 体力规则：[`src/character/stamina/stamina.md`](../stamina/stamina.md)
- 角色物理与姿态：[`src/entity/character/physics/physics.md`](../../entity/character/physics/physics.md)、[`src/entity/character/appearance/appearance.md`](../../entity/character/appearance/appearance.md)
- 动作文档：[`待机.md`](../../entity/character/body_form/humanoid/skeleton_animation/attack_clips/docs/待机.md)、[`受击硬直.md`](../../entity/character/body_form/humanoid/skeleton_animation/attack_clips/docs/受击硬直.md)
