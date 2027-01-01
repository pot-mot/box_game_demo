# 角色 AI 系统

非玩家角色的决策层（和平 / 战斗双层状态机）、导航避障、视线感知、行为原点策略与反应式格挡。

## 约定

- 远程瞄准使用 `yawDelta` 计算最短夹角，朝向越过 ±π 或累积整圈不影响开火判定。

- 导航探针用 `jumpHeightOf` 获取当前负重下的有效跳高，障碍判断与实际起跳共用。

### 双层状态机

- **AI 决策层**（`machine.ts`）：和平子 FSM（`peace/`：`patrol`、`build`）与战斗子 FSM（`combat/`：`chase`、`approach`、`volley`、`kite`、`attack`、`flee`、`inactive`），输出意图到角色动作层（[`character/state_machine/`](../../../character/state_machine/state_machine.md)）。
- **逐角色开关**：`state.ai.aiEnabled`（默认 `true`），经 `CharacterEntitySystem.setCharacterAIEnabled` 控制；关闭时物理步清零状态机输入。
- **策略类型与默认配置**：位于 `src/character/ai_strategy/`（`types.ts`、`peace.ts`、`combat.ts`、`origin.ts`）；武器侦测范围与射程见 `src/character/weapon/melee_weapon.ts` 与 `ranged_weapon.ts`（体形天然武器见各自 `body_form/<form>/equipment/weapons.ts`）。AI 常量集中于 `src/entity/character/ai/constants.ts`。
- **装配入口**：`src/entity/character/physics/ai_bridge.ts` 每物理步调用 `updateAI`，`lifecycle.ts` 绑定受击仇恨 `notifyAIDamaged` 与击杀钩子 `notifyAIKill`，`pose_step.ts` 根据 `combatAimActive` / `attackActive` 决定朝向锁定。
- **浮动原点**：换原点时同步迁移出生点 `spawnPoint`、行为原点 `origin`、巡逻点、最后可见位置、停滞检测锚点与导航上一位置；绕行与逃跑方向不变。

### 和平与战斗子 FSM

- **和平子 FSM**（`peace/`）：`patrol` 在 `origin` 周围 `patrolRadius * 0.8` 内随机取路点移动并等待；`build` 在提供 `spawnBox` 回调时按 `buildInterval` 生成箱子后立即回 `patrol`。
- **战斗子 FSM**（`combat/`）：
  - `chase`：追向目标；近战进入攻击检测区（`combat/range.ts` 的 `inMeleeAttackRegion`）即原地停步（含冷却期），远程到 `idealRange` 停步。
  - `approach` / `volley`（远程）：`approach` 接近到射程后站定瞄准开火；`volley` 围绕目标横向绕走，节流到点后站定瞄准开火。
  - `kite`（远程）：拉开距离；射击动作期间边退边射，动作结束后至少保留 `KITE_RETREAT_WINDOW` 整速后撤。`combatKiteMinDist` 记录本次最近距离，仅在拉开不足 `KITE_PROGRESS_EPS` 且超过 `kiteTimeout` 时才切回 `attack` / `chase`。
  - `attack`：近战原地出招（移动分量为 0，仅传目标方向作攻击 / 朝向意图）；远程走 `combat/aim.ts` 的 `aimAndFireAt` 站定转向瞄准后开火。离地时由动作层自动触发 `air_attacking`。
  - `flee`：远离目标并朝向移动方向逃跑；远程在武器冷却与 `combatShotTimer` 到点且目标在射程内时，交替进入站定回身射击相位。
  - `inactive`：终止状态，触发切回和平 FSM。
- **策略超时语义**：`aggressive` 的 `chaseTimeout` / `approachTimeout` 为 `0`（永不超时），依靠追击半径与卡死自愈兜底。

### 近战攻击节奏

- `updateAI` 在动作层输入前统一限制近战攻击。每轮起手后只在后摇窗口请求一次续招，武器决定能否接上。动作结束后等待 `state.ai.aiMeleePause` 秒（默认 0.6），同时遵守武器冷却。换目标不会提前结束停顿。
- 体力为正时可透支最后一击。耗尽后停止进攻、加速和主动举盾，可继续走动，恢复到 `state.ai.aiResumeRatio`（默认 0.3）才重新进攻。零费用攻击不受此门槛限制。两项配置在角色 AI 面板中按秒和百分比编辑，均允许填零。玩家输入不经过此限制。

### 行为原点策略与追击半径

- `OriginSubStrategy`（`character/ai_strategy/origin.ts`，运行时 `ai/origin.ts`）独立于和平 / 战斗策略，控制 `ctx.origin`（巡逻范围、逃跑兜底方向、追击半径的共用中心）；`ctx.spawnPoint` 为创建时的不可变初始锚点：
  - `resident`（默认）：恒为 `spawnPoint`，不迁移。
  - `fighter`：成功击杀时取**击杀者自身**脚底位置。
  - `hunter`：成功击杀时取**被击杀者**脚底位置。
  - `roamer`：`originTimer` 在和平与战斗期**均持续倒数**，但原点写入只在 `activeFsm === 'peace'` 时执行；战斗期冻结，若战斗期到期则脱战后首个和平帧立即以当前位置更新并重置计时。`originInterval <= 0` 时回退策略默认间隔（`DEFAULT_ROAMER_INTERVAL`）。
- **击杀钩子**（`notifyAIKill`）：由伤害链路的 `onDeath(sourceId)` 在「存活 → 死亡」跳变时触发一次（`character/combat/damage.ts`），经 `lifecycle.ts` 过滤无来源、自伤、击杀者缺失或已死、友军误伤。
- **策略切换复位**（`ai_bridge.ts` 的 `setOriginStrategy`）：`resident` / `fighter` / `hunter` 复位到 `spawnPoint`，`roamer` 复位到当前位置并重置 `originTimer`。
- **追击活动半径**（`state.ai.chaseLeashRadius`，默认 `DEFAULT_CHASE_LEASH_RADIUS`）：`chase` 每帧检查距 `ctx.origin` 的水平距离，超限即放弃战斗并进入 `combatReentryTimer` 冷却。`roamer` 战斗期冻结原点，四类策略均不会因追击漂移失效。

### 攻击检测箱（`attackDetectChecker`）

- 近战出招门控与追击停步共用武器声明的 `detectBoxes` 数组（`MeleeWeaponConfig.detectBoxes`），经 `combat/melee_executor.ts` 的 `testAttackDetect` 与目标受击箱 OBB 做 15 轴 SAT 相交（`combat/obb.ts`）。远程回退 `weapon.range` 圆形判定；`checker` 缺失（测试环境）时近战回退 `MELEE_FALLBACK_DETECT_RANGE`。
- 检测箱仅用于 AI 出招触发（橙色 debug 线框），与实际伤害用的攻击判定箱（红色 debug 线框）职责分离。
- `detectBoxes` 按武器 `reach`、`BodyForm.base.size` 与 `entity/character/combat/constants.ts` 的 `MELEE_*` 常量离线估算，由 `entity/character/combat/detect_box.test.ts` 锁定一致性；修改近战武器模型尺寸后须同步更新配置。
- **体形化**：感知眼高、体半径与受击箱半长统一经 `body_form/common/geometry.ts` 读取体形属性，禁止写死人形常量。

### 直接视线感知与瞄准

当实际发射点低于目标脚底时，AI 向目标上半身瞄准。上移量受高差、弹丸半径和目标中心离地高度共同限制，提前量使用同一瞄准高度。开火前仍检查发射点至目标中心的遮挡。

- 视线规则（球形距离、后方 90° 圆锥盲区、失视调查快照与 `lostSightTimer`、远程释放前遮挡复核）遵循根 `AGENTS.md` 高危红线；实现见 `ai/line_of_sight.ts` 与 `ai/machine.ts`（`AI_PERCEPTION_INTERVAL`、`AI_LOST_SIGHT_MEMORY`、`AI_TARGET_RELEASE_RANGE_FACTOR`、`AI_VISION_HALF_ANGLE_COS`）。
- 战斗期每 `COMBAT_RETARGET_INTERVAL` 做一次全向重选（跳过朝向门控，仍做距离与遮挡检查）；换目标时清理旧绕行方向。
- 远程 AI 仅在目标可见时预测其水平位移。普通弹丸以实际发射挂点、目标高差、基础弹速和重力迭代计算预计相遇点，提前时间受 `MAX_AIM_LEAD_TIME` 限制。上身瞄准后重采挂点，释放时仍复核实际挂点至目标当前位置的遮挡与射程。吐息保留独立瞄准流程。失视时清除发射用预测点。
- 远程 AI 默认面朝移动方向（逃跑 / 回撤不背身倒退），仅 `combatAimActive` 或 `attackActive` 期间由 `pose_step.ts` 锁向战斗目标。`aimAndFireAt` 在夹角 > `AIM_ALIGN_HALF_ANGLE` 时只站定转向不出手；开火受武器冷却与 `COMBAT_SHOT_INTERVAL` 双重节流。
- 调试视图仅绘制水平侦测范围圆与 270° 两条边界，不发起绘图射线查询。

### 反应式盾格挡与阵营语义

- **反应式盾格挡**（`ai/combat/shield_block.ts`）：仅 `activeFsm === 'combat'` 且装备盾、`guard > 0`、目标在 `AI_DEFEND_RANGE` 内正在 `attackActive` 且攻击方向点积 ≥ `AI_DEFEND_FACING_DOT` 时触发。举盾是限时窗口（`state.ai.aiBlockDuration`，默认 `DEFAULT_AI_BLOCK_DURATION`）+ 冷却（`state.ai.aiBlockCooldown`，默认 `DEFAULT_AI_BLOCK_COOLDOWN`），由 `updateAI` 末尾统一注入 `setInput(..., block)`。
- **阵营攻击倾向**（`character/faction.ts`）：`hostileAll`（含本阵营）、`hostileExceptSelf`（不含本阵营）、`hostileTo`（仅列表，含本阵营则打同阵营）、`hostileExcept`（除列表外全部，本阵营未排除则打同阵营）、`pacifist`（不攻击）。

### 水中行为

- AI 与玩家共用动作层状态机，流体中自动切入 `floating` / `swimming`，`swimLift` 恒为 `0`（竖直由浮力决定）。
- 导航排除 `area` 类别（不绕湖，直接游过）；nav 产出的障碍跳跃在水中解释为蹬水上浮。

## 陷阱

- **导航必须排除当前战斗目标**：导航传感器将其他角色视为墙绕行，而短近战武器检测箱前缘（如短剑 ≈0.68m）小于前向探测距离（`DEFAULT_CHECK_DISTANCE = 1.5m`）。`ai_bridge.ts` 必须每帧把当前战斗目标设为 `NavRunContext.ignoredMesh`（生产经 `rapier_queries.ts` 排除刚体 handle），否则 AI 会环绕目标、永不进入 `attack`。
- **竖直体形水中检测箱防抖**：绑定 `jointId: 'root'` 的检测箱在 `ai_bridge.ts` 中须传入纯偏航 `uprightRootPose`，忽略 `SWIM_PRONE_PITCH` 前倾，避免水中切换姿态时检测箱前后跳变。
- **卡死检测与自愈**（`machine.ts` 的 `updateStallDetection`）：包裹 `setInput` 记录过滤前意图方向。意图模长 ≥ `STALL_INPUT_EPS` 且相对锚点水平位移 ≤ `STALL_CHECK_TRAVEL` 持续超过 `STALL_TIMEOUT` 时触发恢复：和平态重掷路点；`flee` 旋转逃跑方向 ±60°~120°；其他战斗态先输出 `COMBAT_STALL_DETOUR_DURATION` 横向绕行脉冲，连续卡死达 `COMBAT_STALL_MAX_RETRIES` 才放弃战斗并置 `combatReentryTimer`。
- **卡死检测三项豁免**：攻击意图或 `attackActive`（面对面对峙）、`fluidFraction > 0`（游泳拖拽）、`ctx.nav.state === 'stuck'`（nav 逃逸脉冲位移不得重置锚点与重试计数）。
- **`nav stuck` 逃逸预算**（`nav/machine.ts`）：单次 stuck 最多输出 `STUCK_ESCAPE_MAX_RETRIES` 次 `STUCK_ESCAPE_DURATION` 反向跳跃脉冲，耗尽后交由决策层卡死检测接管，防止坑底 / 墙角无限连跳。
- **朝向由过滤前意图驱动**：`aiTargetDirs` 使用过滤前意图方向，避免被接触推挤闸门或 nav 清零后朝向冻结、与攻击检测箱门控互锁。
- **受击仇恨**（`notifyAIDamaged`）：被敌对攻击命中时清除 `combatReentryTimer` 并强制进 `combat` 锁定攻击者；友军误伤不强制开战，攻击者已死不锁定。
- **脱战距离滞回**（`COMBAT_LOSE_RANGE_FACTOR` = 2）：所有战斗状态（**含 `flee`**）的「超距 → `inactive`」守卫用 `detectionRange × 2`，但 `flee → attack` 仍用 `detectionRange`，防止怯懦 AI 在边界处 `flee ↔ peace` 逐帧抖动。
- **导航斜坡与角色分离**（`nav/sensor.ts`、`physics/separation.ts`、`physics/ground_contact.ts`）：
  - `NavRayCaster` 命中除 `area` / 基础地面外的一切场景几何，按世界空间法线 `ny >= WALKABLE_NORMAL_MIN_Y` 判定可走。
  - 坑洞探针未命中 mesh 时按隐式平面 `y = 0` 回退（`footY <= jumpHeight` 视为可走）；上坡时探针位于坡面内部 miss 但正前方命中可行走坡面，视为有地面。
  - `isForwardClear` 跳过侧向扫描，供绕行试探减载射线开销。
  - 角色间强制分离按支撑面法线做 Y 补偿（`SEPARATION_SLOPE_MIN_NY` 以上），速度踢维持低值以位置修正为主。
  - `buildGroundContacts` 排除 `character` 类别接触，避免对方胶囊侧面法线污染 `groundNormal` 导致翻滚弹头顶或站人。
- **反应式格挡必须限时**：状态机中 `blocking` 优先级高于 `attacking`，无窗口 / 冷却限制会导致持盾 AI 面对连续攻击永不出手。
- **近战追击与攻击原地停步**：冷却期仍输出前进分量会被分离力反复弹开，形成「靠近 → 弹开 → 再靠近」循环。
- **存档兼容**：`originStrategy` / `originInterval` / `chaseLeashRadius` / `aiBlockDuration` / `aiBlockCooldown` / `aiEnabled` 为可选字段，旧档缺失安全回退默认值。

## 扩展指南

- **新增战斗策略**：在 `src/character/ai_strategy/types.ts` 的 `COMBAT_SUB_STRATEGIES` 添加名称 → 在 `combat.ts` 的 `DEFAULT_COMBAT_CONFIGS` 补默认配置 → 补 `ai.test.ts` 用例。
- **新增战斗状态**：在 `src/entity/character/ai/combat/states/` 创建导出 `CombatStateHandler` 的文件 → 加入 `combat/types.ts` 的 `COMBAT_STATES` → 在 `combat/machine.ts` 的 `STATE_HANDLERS` 注册 → 在相关状态补 `transitions` → 补 `ai.test.ts` 用例。
- **新增和平策略**：在 `src/character/ai_strategy/types.ts` 的 `PEACE_SUB_STRATEGIES` 添加名称 → 在 `peace.ts` 的 `DEFAULT_PEACE_CONFIGS` 补默认配置 → 在 `src/entity/character/ai/peace/states/` 创建状态文件。

## 关联

- 角色领域与状态机：[`src/character/character.md`](../../../character/character.md)、[`src/character/state_machine/state_machine.md`](../../../character/state_machine/state_machine.md)
- 武器与战斗结算：[`src/character/weapon/weapon.md`](../../../character/weapon/weapon.md)、[`src/character/combat/combat.md`](../../../character/combat/combat.md)
- 角色物理装配与调试视图：[`src/entity/character/physics/physics.md`](../physics/physics.md)、[`src/entity/character/render/render.md`](../render/render.md)
- 存档契约：[`src/save_load/save_load.md`](../../../save_load/save_load.md)
