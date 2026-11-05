# 角色 AI 系统文档（寻路 / 索敌）

> 行为原点策略（居民 / 战斗者 / 狩猎者 / 漫游者）与可配置追击半径的设计背景见 [`docs/design/ai_origin_strategy.md`](../../../../docs/design/ai_origin_strategy.md)（已实现）。

## 约定

- 双层 FSM：AI 决策层（`machine.ts`：和平 FSM patrol/build + 战斗 FSM chase/approach/volley/kite/attack/flee/inactive）→ 角色物理层（`character/state_machine/`）。
- 决策策略类型在 `character/ai_strategy/`。

## 陷阱

- 战斗 AI 导航避障把「除自身外所有角色」视为墙绕行；短近战检测箱前缘（如短剑 ≈0.68m）小于导航前向探测 `DEFAULT_CHECK_DISTANCE = 1.5m`——必须把**当前 combat target 从导航感知排除**（`NavRunContext.ignoredMesh`，由 `world.ts` 每帧按 `activeFsm === 'combat' && combatTargetId` 设为目标 mesh），否则 AI 会环绕目标、永不进入 `attack`。
- **远程 AI 朝向策略**：默认跟随移动方向（逃跑/回撤时面朝移动方向，禁止背身放风筝）；仅 `combatAimActive`（站定瞄准）或 `attackActive`（射击动作）期间由 `world.ts` 锁到战斗目标。非 `kite` 状态的回身射击统一走 `ai/combat/aim.ts` 的 `aimAndFireAt`（站定 → 转身 → 攻击），未对准（夹角 > `AIM_ALIGN_HALF_ANGLE`）只站定不出手，开火受 `COMBAT_SHOT_INTERVAL` 节流。**`kite` 例外**：开火动作期间继续后撤（边退边射），未对准时也边后撤边转身，动作结束后保留 `KITE_RETREAT_WINDOW` 的跑步后撤窗口（详见 §3.5）。
- **弹道水平方向统一取瞄准方向**（`combat.attackDirX/Z`）：玩家 = 相机前方；AI = 战斗目标方向 + 目标移动提前量（`world.ts` 每帧经 `ai/combat/aim.ts` 的 `leadAimDirection` 写入）。**不再按武器骨骼实际朝向发射**（原 `combat.muzzleDirX/Z` 已移除：长弓等武器释放帧枪口相对身体朝向存在约 6° 固定偏差，会系统性打偏）；枪口 / 口部世界坐标只用于弹丸生成位置。

## 一、整体架构

AI 系统采用**双层有限状态机（FSM）**架构：

1. **角色动作状态机**（底层）— 10 个状态，负责移动/战斗的物理执行
2. **AI 决策状态机**（上层）— 又分为 **和平 FSM** 和 **战斗 FSM**，负责决策

```
AI 决策层（entity/character/ai/machine.ts）
  ├── 和平子 FSM: patrol / build
  └── 战斗子 FSM: chase / approach / volley / kite / attack / flee / inactive
        ↓ 设置输入 (dx, dz, attack)
角色动作层（character/state_machine/）
  └── idle / walking / jumping / falling / attacking / air_attacking / dying / rolling / flinching / interacting
        ↓ 操作物理体
  rapier3d-compat RigidBody
```

**关键：无传统寻路算法**。所有移动均为目标方向的直接向量移动，无障碍物避让。

> **AI 与空中攻击**：战斗 FSM 的 `attack` 状态只设置输入 `attack=true`，不区分角色是否离地。
> 角色动作层据此判定：离地（`jumping`/`falling`）时该输入触发 `air_attacking`（跳跃攻击，见 [`weapon/weapon.md`](../../../character/weapon/weapon.md) §3.8），
> 即 AI 在跳跃/下落的攻击窗口内也会施放空中攻击（远程武器无空中链则不起手）。

---

## 二、AI 决策状态机

### 2.1 顶级机

**文件**：`src/entity/character/ai/machine.ts`

**入口函数**：`updateAI(dt, ctx, character, allCharacters, setInput)` — 每帧由 `entity/character/physics/world.ts:655` 调用

**工作流程**：

1. 调用 `findNearestEnemy()` 检测敌人（三重门控：阵营敌对 + 在侦测半径内 + 身前 270° 扇形内 + 扇形扫描射线无遮挡）
2. 发现敌人 → 从 `peace` 切换到 `combat`，进入 `chase` 状态（`combatReentryTimer` 重新接敌冷却期内不进入，见 3.6）
3. 无敌人且战斗 FSM 进入 `inactive` → 切换回 `peace`
4. **怯懦角色**首次发现敌人且剩余 `attackBurstCount` 时，直接进入 `flee` 而非 `chase`
5. **静止自检**：每帧 FSM 执行后检查"有移动意图但无位移"，超时触发卡死恢复（见 3.6）
6. **定时重选目标**：战斗中每 `COMBAT_RETARGET_INTERVAL`（10s）做一次全向扫描（忽略朝向扇形）重新选择最近敌人，补上"朝向锁定目标导致背后敌人落入盲区"的缺口（见 3.5）

### 2.2 和平子 FSM

**目录**：`src/entity/character/ai/peace/`

| 状态 | 文件 | 行为 |
|------|------|------|
| `patrol` | `peace/states/patrol.ts` | 在出生点 `patrolRadius * 0.8` 半径内随机生成路径点，直线走向路点，到达后等待 |
| `build` | `peace/states/build.ts` | 在角色附近生成箱子，完成后立即返回巡逻 |

**状态转移**：

- `patrol → build`：`buildTimer <= 0` 且提供 `spawnBox` 回调（仅 `build` 策略）
- `build → patrol`：立即（无条件守卫）

### 2.3 战斗子 FSM

**目录**：`src/entity/character/ai/combat/`

| 状态 | 适用武器 | 行为 |
|------|----------|------|
| `chase` | 近战/远程 | 朝目标移动；**近战进入攻击检测箱后原地停步**（含冷却期），远程到理想距离停止 |
| `approach` | 仅远程 | 朝目标移动，到达射击范围后**站定转向瞄准 → 开火** |
| `volley` | 仅远程 | 围绕目标环形移动，两次射击之间走位、节流到点后站定瞄准射击 |
| `kite` | 仅远程 | 后撤拉开距离；射击动作期间边退边射，动作结束后保留整速后撤窗口（跑步） |
| `attack` | 近战/远程 | 面向目标并攻击；**近战原地出招**（移动输入为 0，仅传递目标方向作为攻击 / 朝向意图），远程站定转向瞄准后开火 |
| `flee` | 近战/远程 | 面朝移动方向逃跑（远程为「逃跑 / 站定回身射击」交替，见 §3.3） |
| `inactive` | — | 空操作终止状态，触发返回和平 FSM |

**战斗状态转移图**：

```
chase
  ├→ attack      (近战/aggressive 进入攻击范围)
  ├→ approach    (远程，在 idealRange 内)
  ├→ flee        (cowardly，敌人太近)
  ├→ inactive    (超时 或 敌人超出检测范围)
  └→ (自己)      继续追击

approach
  ├→ volley      (在 idealRange 内，非 aggressive)
  ├→ attack      (aggressive 策略)
  ├→ flee        (cowardly，敌人太近)
  ├→ chase       (超时 或 目标拉远)
  └→ inactive    (敌人超出范围)

volley
  ├→ kite        (敌人在 retreatRange 内)
  ├→ approach    (敌人超出 idealRange)
  ├→ flee        (cowardly)
  ├→ chase       (超时)
  └→ inactive    (敌人超出范围)

kite
  ├→ volley      (逃出 retreatRange * 1.5 外)
  ├→ attack      (超时，敌人在射程内)
  ├→ flee        (cowardly)
  ├→ chase       (超时，敌人不在射程)
  └→ inactive    (敌人超出范围)

attack
  ├→ chase       (超时 或 目标出攻击检测区域)
  ├→ flee        (cowardly，attackTimeout 后)
  └→ inactive    (敌人超出检测范围)

flee
  ├→ attack      (fleeDuration 结束，目标在 detectionRange 内，burst 未耗尽)
  ├→ inactive    (fleeDuration 结束，无目标 [脱战滞回范围外] 或 burst 耗尽)
  └→ inactive    (脱战滞回范围 [detectionRange × 2] 内无敌人)
```

### 2.4 状态机类型定义

**AI 顶级类型**：`src/entity/character/ai/types.ts`

```ts
activeFsm: 'peace' | 'combat'
characterId, spawnPoint, losChecker, spawnBox

// 行为原点（巡逻范围 / 逃跑兜底 / 追击半径判定共用）
origin, originStrategy, originConfig, originTimer  // spawnPoint 为不可变初始锚点

// 战斗字段
combatState, combatStateTime, combatTargetId
combatStrafeDir, combatStrafeTimer, combatFleeDir, combatKiteMinDist
combatBurstAttackCount, combatStrategy, combatConfig

// 和平字段
peaceState, peaceStateTime, peaceConfig
waypoint, waitTimer, buildTimer
```

**和平 FSM 类型**：`src/entity/character/ai/peace/types.ts`

```ts
const PEACE_STATES = ['patrol', 'build'] as const
type PeaceState = typeof PEACE_STATES[number]

interface PeaceStateHandler {
    enter(ctx, entity): void
    update(dt, ctx, entity, input): void
    exit(ctx, entity): void
    transitions: readonly PeaceTransition[]
}
```

**战斗 FSM 类型**：`src/entity/character/ai/combat/types.ts`

```ts
const COMBAT_STATES = ['chase', 'approach', 'volley', 'kite', 'attack', 'flee', 'inactive'] as const
type CombatState = typeof COMBAT_STATES[number]

interface CombatStateHandler {
    enter(ctx, entity): void
    update(dt, ctx, entity, input): void
    exit(ctx, entity): void
    transitions: readonly CombatTransition[]
}
```

### 2.5 攻击检测箱（attackDetectChecker）

AI 出招门控不用圆形距离判定（`dist <= weapon.range`），而是用**攻击检测箱数组**——每项绑定骨骼节点 + 局部偏移 + 旋转，由近战武器配置的 `detectBoxes` 显式驱动（**逐武器按动作模组离线估算**，非统一值）：

```ts
/** 攻击检测箱检查器：目标是否在角色的攻击检测箱内（缺失时 AI 回退圆形距离判定） */
export type AttackDetectChecker = (character: CharacterEntity, target: CharacterEntity) => boolean
```

- **几何**：`entity/character/combat/melee_executor.ts` 导出 `attackDetectOBBFromJoint(joint, detectBox, scale)` 与 `testAttackDetect(jointGroups, detectBoxes, …)`：
    - `detectBoxes` 为 `MeleeWeaponConfig.detectBoxes`（`character/weapon/melee_weapon.ts` `MeleeDetectBoxSpec[]`）：每项含 `jointId`、`size{x,y,z}`、`offset{x,y,z}`、`rotation{x,y,z}`；任一项与目标受击箱相交即视为在范围内
    - 半长 = `size / 2 × scale`；盒中心 = 身体位置 + `offset × scale` 绕 yaw 旋转（局部 +Z → (sin, 0, cos)），主体覆盖角色前方与两侧，身后覆盖由 `offset.z - size.z / 2` 决定（预设保留少量贴背余量）
- **判定**：`testAttackDetect()` 用检测箱 OBB 与目标受击箱 OBB（与碰撞箱同尺寸的竖直胶囊包围盒，随目标朝向旋转）做 15 轴 SAT 相交（`combat/obb.ts`）。
- **注入链路**：`world.ts` `activateAI` 创建 AI 时传入闭包——近战取当前武器 `detectBoxes` 与模型关节世界矩阵走 `testAttackDetect`；远程回退 `Math.hypot <= weapon.range` 圆形判定（edit debug 以橙色射程圆环显示，半径 = `weapon.range`）。近战武器配置已无 `range` 字段，攻击触发判定完全由武器 `detectBoxes` 驱动。
- **体形化（生物）**：AI 的感知与出招几何一律经 `entity/character/body_form/common/geometry.ts` 读**体形属性**——眼部高度 `formEyeHeight`（`BodyForm.base.eyeHeight`）、目标体半径 `formBodyRadius`、目标受击箱半长 `formHurtHalf`（`BodyForm.base.size`）；**禁止**再写死人形常量。索敌半径仍取武器 `detectionRange`（因此生物天然武器的 `detectionRange` 必须在其 `body_form/<form>/equipment/weapons.ts` 中按体形语义调对，不能沿用人体近战的 6–10 或天然武器的 2.x）。生物天然武器可经 `mountJointId` 挂到正确关节（马踢击 / 飞龙爪击），命中盒由 `weapon_mesh.ts` 的 `genNone` 给出（覆盖打击区）。
- **生效点**（仅近战）：`attack.update` 出招门控、`attack → chase`（出箱）guard、`chase → attack`（入箱）guard、**`chase.update` 入箱停步**（冷却期也不得继续前进）、`kite` 射程内判定；`detectionRange`（索敌感知半径）语义不变。`chase` / `attack` 共用 `combat/range.ts` 的 `inMeleeAttackRegion`，保证「停步距离」与「出招距离」同源。
- **回退**：checker 缺失（测试环境）时回退圆形距离判定（近战用 `MELEE_FALLBACK_DETECT_RANGE`，远程用 `weapon.range`），保证无装配环境下 AI 行为不变。
- **与伤害判定的边界**：攻击检测箱仅用于 AI 出招触发（橙色 debug 线框）；实际伤害由**攻击判定箱**（武器本地盒随 `weaponGroup.matrixWorld` 变换的世界 OBB，红色 debug 线框）与受击箱 SAT 相交决定，两者职责分离、几何不同。

#### 2.5.1 detectBox 估算方法（逐武器）

`detectBox` 不在运行时推导：它按武器**动作模组**的几何结构离线估算后写入 `character/weapon/melee_weapon.ts`，再由 `entity/character/combat/detect_box.test.ts` 锁定「配置 = 估算公式」。估算只用现有代码数据（武器命中箱 `reach` + 角色基准尺寸 + 固定臂前伸量），不模拟逐帧姿态——目的是让不同近战武器的攻击范围与其长度一致，而非精确复现挥砍体积。

输入：武器命中箱 `reach`（`WeaponLocalHitBox.reach` = 本地盒前缘相对握把的前伸量；本地盒由武器 `gen` 显式声明并包裹整把武器含柄，随武器模型变化；见 `weapon.md` 5.1）。常量在 `entity/character/combat/constants.ts`：

| 常量 | 值 | 含义 |
|------|----|------|
| `MELEE_ARM_FORWARD_REACH` | 0.5 | 持械臂完全前伸量（上臂 + 前臂 `bodyH=0.36` + 躯干前侧/刺击探身余量） |
| `MELEE_DETECT_SIDE_MARGIN` | 0.1 | 侧向相对身体碰撞箱外扩半长 |
| `MELEE_DETECT_HEIGHT_MARGIN` | 0.05 | 竖直相对身体碰撞箱外扩半高 |
| `MELEE_DETECT_BACK_MARGIN` | 0.1 | 向身后延伸量（覆盖贴背目标） |
| `MELEE_DETECT_MARGIN` | 0.05 | detectBox 相对估算盒的每轴外扩余量 |
| `MELEE_DETECT_FORWARD_SCALE` | 0.8 | 前向探测收缩系数（仅在朝向方向收短，避免 AI 对过远目标提前出招） |

估算攻击范围盒（scale=1，身体局部，+Z=朝向）：

```text
前缘 = (MELEE_ARM_FORWARD_REACH + 武器 reach) × MELEE_DETECT_FORWARD_SCALE   // 前向收短
估算 size.x = HUMANOID_BODY_FORM.state.size.width  + 2 × MELEE_DETECT_SIDE_MARGIN
估算 size.y = HUMANOID_BODY_FORM.state.size.height + 2 × MELEE_DETECT_HEIGHT_MARGIN
估算 size.z = 前缘 + MELEE_DETECT_BACK_MARGIN
估算 offset.z = (前缘 − MELEE_DETECT_BACK_MARGIN) / 2      // 身后贴背余量固定
detectBox.size[轴] = 估算 size[轴] + MELEE_DETECT_MARGIN      // 略大于估算盒
detectBox.offset   = 估算 offset
```

当前生产预设（`reach` 为武器显式命中盒实测值、`前缘` 已乘 0.8，单位 m，scale=1）：

| 武器 | reach | 前缘 | size.x | size.y | size.z | offset.z |
|------|------:|-----:|-------:|-------:|-------:|---------:|
| 短剑 `short_sword` | 0.3125 | 0.65 | 0.5 | 1.15 | 0.8 | 0.275 |
| 长剑 `long_sword` | 0.4875 | 0.79 | 0.5 | 1.15 | 0.94 | 0.345 |
| 巨剑 `heavy_sword` | 0.6025 | 0.882 | 0.5 | 1.15 | 1.032 | 0.391 |
| 长枪 `spear` | 1.17 | 1.336 | 0.5 | 1.15 | 1.486 | 0.618 |
| 战斧 `dual_axe` | 0.4193 | 0.73544 | 0.5 | 1.15 | 0.88544 | 0.31772 |
| 战锤 `war_hammer` | 0.4875 | 0.79 | 0.5 | 1.15 | 0.94 | 0.345 |

> 修改任一近战武器模型（长度等）后必须重算对应 `detectBox`：`detect_box.test.ts` 会用上表公式重算并断言配置一致，防止范围漂移。`test_weapon`（`character/combat/test_weapon.ts`）为测试夹具，不参与本表。

---

## 三、寻路与移动机制

### 3.1 巡逻寻路（`patrol.ts`）

- 在出生点 `patrolRadius * 0.8` 范围内**随机生成路点**
- 直接朝路点移动（调用 `stateMachine.setInput(dx, 0, dz, false)`），无避障
- 距路点 0.3 单位内视为到达，等待 `[waitTimeMin, waitTimeMax]` 秒后选择新路点
- 路点不可达时由静止检测（见 3.6）超时重掷，不会永远朝不可达路点挤

### 3.2 追击移动（`chase.ts` / `approach.ts`）

- 计算角色 → 目标的水平方向向量（y=0）
- 设置 `dx`/`dz` 为归一化方向向量
- 远程角色在最佳距离（`idealRange`）时停止移动
- Aggressive 策略持续逼近到 `skillRange` 距离
- **近战进入攻击检测箱即停步**（`inMeleeAttackRegion`，与出招门控同源；即使攻击仍在冷却）：移动输入归零，只把目标方向作为朝向 / 攻击意图。若冷却期仍输出前进分量，角色会持续顶向对方，被分离力弹开后又继续追，形成两近战「靠近 → 弹开 → 再靠近」的循环。
- **近战 `attack` 同样原地出招**：`setInput(0, 0, true, adx, adz)`——移动分量为 0，目标方向仅用于攻击方向与站定朝向。禁止在攻击状态继续输出移动分量。

### 3.3 逃跑移动（`flee.ts`）

- 逃跑方向 = 远离最近敌人 → 朝出生点；进入时随机偏移 ±30°，每 1.5 秒更换方向；纯方向性逃跑，无避障
- **逃跑 / 回身射击交替**（远程武器）：射击相位的**瞄准目标 = 当前战斗目标**（`combatTargetId`，与 `world.ts` 朝向锁定一致），避免「面向 A、却按最近的背后敌人 B 判定瞄准」导致静默不开火；进入射击相位需「武器起手就绪（冷却）且远程开火节流 `combatShotTimer` 到点、目标在射程内」，随后走 §3.5 的**站定 → 转身 → 攻击**流程，开火后把节流重置为 `COMBAT_SHOT_INTERVAL`。**逃跑相位不锁定朝向，面朝逃跑（移动）方向**；射击动作进行中原地不动。近战武器无射击相位。

### 3.4 环形移动（`volley.ts`）

- 每 2 秒随机切换侧向方向（左/右）
- 攻击动作期间横向绕走（朝向锁目标）；两次射击之间（`combatShotTimer` > 0）继续绕走，节流到点后站定转身瞄准再开火，形成「绕圈 → 停下瞄射」节奏

### 3.5 远程转向与瞄准（`combat/aim.ts`）

远程 AI 的弹道**不再取武器实际朝向**，而是取 `combat.attackDirX/Z`（瞄准方向）；`world.ts` 在有存活战斗目标且武器为远程时每帧用 `leadAimDirection` 写入该方向（目标方向 + 提前量）。出招前仍需把身体转向目标，使释放帧姿态与弹道方向一致。规则：

- **朝向策略（移动面朝移动方向 / 瞄准时锁目标）**：远程武器 AI 默认朝向跟随移动方向——**需要逃跑或回撤时面朝移动方向**（不再背对移动方向、面朝目标倒退）。只有当 AI 进入「站定转身瞄准」流程（`combatAimActive`）或射击动作进行中（`attackActive`）时，`world.ts` 才把朝向锁到当前战斗目标。`updateAI` 每帧清零 `combatAimActive`，由战斗状态按需重新置位。
- **弹道提前量**（`leadAimDirection`）：按「目标当前位置 + 目标水平速度 × 弹丸飞行时间」求瞄准方向；飞行时间 = `距离 / (projectileSpeed × cos(throwAngle))`，并受 `MAX_AIM_LEAD_TIME` 上限保护。目标静止 / 与射手重合时退化为直线指向目标；水平速度无效时同样安全退化。
- **回身射击完整流程**（`aimAndFireAt`，`combat/aim.ts`）：**寻找目标**（由状态解析 `combatTargetId`）→ **站定**（移动输入清零）→ **转身**（未对准时保持站定、由朝向系统转向）→ **攻击**（对准后原地开火）。`attack` / `approach` / `volley` / `flee` 的远程开火统一走该流程；未对准不发起攻击（`isAimingAtTarget`，`AIM_ALIGN_HALF_ANGLE` ≈ 20°）。近战不受影响（攻击判定箱随武器模型）。
- **`kite` 的边退边射例外**：远程攻击动作（长弓约 1.6s）远长于 `COMBAT_SHOT_INTERVAL`，若按 `aimAndFireAt` 站定开火会占满整个风筝周期、AI 原地不动。因此 `kite` 自己实现瞄准：未对准时**边后撤边转身**（不清零移动），对准后**边后撤边开火**（`setInput(-adx, -adz, true, adx, adz)`，朝向锁目标）；`attackActive` 期间同样持续后撤，并把 `combatShotTimer` 至少抬到 `KITE_RETREAT_WINDOW`，保证动作结束后有一段**跑步整速后撤**。
- **风筝超时不再按时间强行打断**：`combatKiteMinDist` 记录本次 `kite` 期间的目标最近距离，只有**从最近接近点算起**未拉开 `KITE_PROGRESS_EPS` 且超过 `kiteTimeout` 时才转 `attack`（目标在射程内）或 `chase`（射程外）；持续拉开距离时会一直风筝，直到 `dist > retreatRange × 1.5` 转入 `volley`。
- **远程开火节流**（`COMBAT_SHOT_INTERVAL`，`combatShotTimer`）：与武器起手就绪（冷却）共同节流。`volley` / `approach` / `attack` 据此在两次射击之间恢复走位；`flee` 据此形成「逃跑 → 站定回身射击」交替；`kite` 见上。
- **战斗期定时全向重选目标**（`COMBAT_RETARGET_INTERVAL` = 10s）：朝向锁定目标期间背后敌人落入扇形盲区，远超时不会自动换目标。因此战斗中每 10s 用 `findNearestEnemy(..., ignoreFacing)` 做一次**全向**扫描（跳过朝向扇形门控、改用直接视线射线并**排除目标自身网格**，仍受侦测半径约束），把目标换成当前最近敌人（目标未变则不动，换目标时清理旧目标的卡死绕行方向）。进入战斗 / 受击仇恨时重置计时。
- 与出手动画的 `draw` / `aim` 阶段叠加：阶段本身负责举枪/拉弓，朝向系统负责转身，二者共同保证 `release` 帧枪口指向目标附近；弹道按上述瞄准方向（含提前量）发射，不受枪口姿态偏差影响。

### 3.6 卡死检测与自愈（静止检测）

AI 的移动输入在到达动作层前要经过两道"清零闸门"：**接触推挤阻断**（与另一角色物理接触且输入指向对方时清零，`world.ts` setInput 闭包）与 **nav stuck**（前方受阻且两侧无通路）。清零后决策层若不自检，会永远站桩在 `idle|combat:chase`、`falling|peace:patrol` 等状态。静止检测就是决策层的兜底：

**检测**（`machine.ts` `updateStallDetection`）：包装 `setInput` 记录每帧**意图方向**（过滤前）。意图模长 ≥ `STALL_INPUT_EPS` 且相对锚点的水平位移不超过 `STALL_CHECK_TRAVEL` 时累积 `stallTimer`，超过 `STALL_TIMEOUT` 触发恢复；无意图（路点等待/射程内站桩）或确认在动时重置锚点与计时。**交火豁免**：有攻击意图或攻击动作进行中（`attackActive`）视为有效战斗行为并重置基准——面对面对峙位移为零属正常，不得误判为卡死而中断战斗。

**恢复动作**（`recoverFromStall`，按活跃 FSM 分发）：

| 场景 | 恢复动作 |
|------|----------|
| peace（patrol/build） | 重掷路点（`patrol.ts` 的 `rerollWaypoint`） |
| combat `flee` | 逃跑方向旋转 ±60°〜120° 换被堵轴（不放弃战斗） |
| combat 其他状态 | 先横向绕行重试（朝目标偏转 ±60°〜120° 输出 `COMBAT_STALL_DETOUR_DURATION` 绕行脉冲，重置为 chase），连续卡死达 `COMBAT_STALL_MAX_RETRIES` 才放弃：回 peace/patrol 并置 `combatReentryTimer`。重试计数在确认移动/重新接敌时重置 |

绕行重试的侧向移动可脱离接触推挤闸门的正面清零，打破贴脸顶牛/正面被堵；避免对峙一卡就退战。

**重新接敌冷却**（`combatReentryTimer`）：卡死放弃战斗后，冷却（`COMBAT_REENTRY_COOLDOWN`）耗尽前即使检测到敌人也不进入 combat，同时根治"超时 → peace → 下帧立刻回 chase"的空转循环。aggressive 的 `chaseTimeout = 0`（永不放弃追击）依赖此兜底而不会死锁。

**追击活动半径**（角色属性 `state.ai.chaseLeashRadius`，默认常量 `DEFAULT_CHASE_LEASH_RADIUS`）：`chase` 状态下每帧检查距**行为原点**（`ctx.origin`）的水平距离，超出半径即放弃战斗并进入接敌冷却。防止同速目标永远追不上时把角色拖向无限远（平行走到天边的根因之一）。半径支持编辑面板逐角色配置与存档持久化。

**行为原点策略**（`OriginSubStrategy`，`character/ai_strategy/`：`types.ts` / `origin.ts`；运行时 `ai/origin.ts`）：原点（`ctx.origin`）是巡逻范围、逃跑兜底方向、追击半径判定的中心，由角色属性 `originStrategy` 决定其迁移规则，独立于和平 / 战斗策略：

| 策略 | 原点迁移规则 | 触发时机 |
|------|------|------|
| `resident`（居民，默认） | 恒为初始锚点 `spawnPoint`，不迁移 | — |
| `fighter`（战斗者） | 击杀瞬间取**击杀者自身**脚底位置（`notifyAIKill`） | 每次成功击杀 |
| `hunter`（狩猎者） | 击杀瞬间取**被击杀者**脚底位置 | 每次成功击杀 |
| `roamer`（漫游者） | 取当前位置 | 脱战后首个和平帧（`originTimer` 到期时；战斗期冻结） |

漫游者的 `originTimer` 在和平与战斗期**都持续倒数**，但原点写入只在 `activeFsm === 'peace'` 时发生：若战斗期间到期，脱战后首个和平帧立即以当前位置更新原点（间隔取自 `state.ai.originInterval`）。击杀钩子经伤害链路的 `onDeath(sourceId)` 触发（`character/combat/damage.ts` 仅在存活 → 死亡跳变时回调一次），由 `world.ts` 校验来源（非伤害来源 / 自伤 / 击杀者已死 / 友军误伤均跳过）。切换原点策略时按规则复位原点（`world.setOriginStrategy`：resident/fighter/hunter → `spawnPoint`，roamer → 当前位置）。编辑面板中「原点策略」下拉与「更新间隔」输入同排展示（间隔仅 roamer 可见），其下方只读展示当前行为原点坐标（经 `CharacterEntitySystem.getOrigin` 读取，随策略迁移实时刷新）。

**受击转战斗（仇恨）**（`notifyAIDamaged`，由 `world.ts` 的 `onDamageTaken` 回调调用）：被击中时清除接敌冷却并强制进入 combat 锁定攻击者，解决和平态被背后/视野外攻击不还手、冷却期内挨打不反应的问题。友军误伤（`attackTendency` 为 false）不强制开战；攻击者已死亡时不锁定（冷却仍被清除）。伤害回调签名透传 `DamageEvent`（`onDamageTaken(amount, event)`，`character/combat/damage.ts`）。

**脱战距离滞回**（`COMBAT_LOSE_RANGE_FACTOR`）：各战斗状态（chase/approach/attack/kite/volley，以及 **flee**）的"目标超距 → inactive"守卫阈值为 `detectionRange × 2`，与进入战斗用的 `detectionRange` 形成滞回：防止边界抖动、以及受击仇恨目标在侦测半径外（如远程狙击）时 combat 一闪即灭（表现为"被打仍处 peace"）。目标死亡/消失仍立即退出。

> **flee 的滞回**：`flee` 的"无目标 → 放弃"退出（含 `fleeDuration` 到期后的目标判定）用 `detectionRange × 2`；但 `flee → attack`（回头还击）仍用 `detectionRange`。否则怯懦 AI 逃到刚过 `detectionRange` 就被判"无敌人"退出战斗，和平巡逻下一帧又迈回半径内重新接敌，形成 **flee↔peace 逐帧抖动**（视觉上原地抖）。滞回后 AI 会持续逃跑直到目标超出 `detectionRange × 2` 或被追上进入 `detectionRange` 才回头还击。

**相关常量**（`ai/constants.ts`）：

| 常量 | 值 | 说明 |
|------|-----|------|
| `STALL_INPUT_EPS` | `0.001` | 有移动意图的最小输入模长 |
| `STALL_CHECK_TRAVEL` | `0.5` | 视为"在动"的位移阈值（m） |
| `STALL_TIMEOUT` | `2.0` | 静止恢复触发时长（秒） |
| `COMBAT_REENTRY_COOLDOWN` | `3.0` | 战斗放弃后重新接敌冷却（秒） |
| `DEFAULT_CHASE_LEASH_RADIUS` | `20` | 追击活动半径默认值（m），距行为原点超出则放弃追击；可被角色属性 `chaseLeashRadius` 覆盖 |
| `COMBAT_STALL_MAX_RETRIES` | `3` | combat 卡死横向绕行重试上限，达上限才放弃战斗 |
| `COMBAT_STALL_DETOUR_DURATION` | `1.0` | 卡死重试绕行脉冲时长（秒） |
| `COMBAT_LOSE_RANGE_FACTOR` | `2` | 脱战距离滞回系数（放弃阈值 = detectionRange × 系数） |
| `AIM_ALIGN_HALF_ANGLE` | `π/9`（20°） | 远程出招前允许的瞄准角误差；未对准先转向 |
| `COMBAT_RETARGET_INTERVAL` | `10` | 战斗期全向重选目标的尝试间隔（秒） |
| `COMBAT_SHOT_INTERVAL` | `1.0` | 远程 AI 两次开火的最小间隔（秒），与武器冷却共同节流 |
| `KITE_RETREAT_WINDOW` | `2.5` | 风筝动作结束后的整速后撤窗口（秒）：`kite` 在射击动作期间持续后撤，并把开火节流至少抬到该值 |
| `KITE_PROGRESS_EPS` | `0.5` | 风筝有效进展阈值（m）：从本次最近接近点拉开不足该值时，超时才转攻击 / 追击 |
| `MAX_AIM_LEAD_TIME` | `1.2` | 远程 AI 瞄准提前量的飞行时间上限（秒），防止低速弹丸对远处目标外推过远 |

**nav stuck 倒退逃逸**（`nav/machine.ts`）：stuck 状态累计超过 `config.stuckTimeout` 后，输出 `STUCK_ESCAPE_DURATION`（0.5s）的"意图反向倒退 + 跳跃"逃逸脉冲尝试物理挣脱（对墙/坑均安全），随后重新评估路径。**逃逸脉冲受预算上限约束**（`STUCK_ESCAPE_MAX_RETRIES`，单次 stuck episode 内 2 次）：耗尽后停止原地重复反向跳，交由决策层静止检测兜底（绕行/重掷/放弃战斗）——否则坑底/墙角会陷入 `idle → jumping → falling → idle` 的无限向后连跳。与决策层静止检测构成两级防线：先倒退挣脱，仍无效才重掷路点/放弃目标。

**静止检测的逃逸位移豁免**：`updateStallDetection` 判定"确认在动"时排除 nav stuck 期间的位移（`ctx.nav.state !== 'stuck'` 才重置锚点与 `combatStallRetries`）。逃逸脉冲的倒退跳跃位移不解决卡死，若计入会持续重置卡死重试计数，导致永不放弃战斗。

**朝向规则**：AI 朝向由意图方向（过滤前）驱动（`world.ts` `aiTargetDirs`），被清零闸门拦住时仍持续转向目标/路点，保证攻击检测箱门控可用（若用过滤后方向，被卡住时朝向冻结会与检测箱门控互锁）。**例外**：远程 AI 仅在「站定转身瞄准 / 射击动作」期间（`combatAimActive` / `attackActive`）朝向锁到战斗目标；其余战斗移动（含逃跑/回撤）朝移动方向（见 §3.5）。远程弹道取 `combat.attackDir`（含提前量），不依赖朝向。

---

## 四、配置项汇总

### 4.1 动作状态机常量

**文件**：`src/character/state_machine/constants.ts`

| 常量 | 值 | 说明 |
|------|-----|------|
| `GROUND_DAMPING` | `0.85` | 地面摩擦 |
| `AIR_DAMPING` | `0.95` | 空中摩擦 |
| `AIR_CONTROL_FACTOR` | `0.15` | 空中操控系数 |
| `ROLL_SPEED_MULTIPLIER` | `1.8` | 翻滚位移速度倍率 |
| `SLOPE_WALK_THRESHOLD` | `0.06` | 站立所需最小法线 Y（≈86.6°） |
| `SLOPE_TRANSIENT_MIN_NY` | `0.01` | 行走瞬态棱法线容忍下限（胶囊跨 trimesh 棱线时的限速投影，防甩离墙面） |
| `SLOPE_RECOVER_THRESHOLD` | `0.08` | 从下落恢复所需最小法线 Y |
| `GROUND_KEEP_TIME` | `0.3` | 土狼时间（秒） |
| `SLOPE_SINK_SPEED` | `3` | 斜坡重附着速度 |
| `FALL_SLIDE_MIN_NY` | `0.3` | 陡坡滑落最小法线 Y |
| `FALL_MAX_SPEED_MULTIPLIER` | `2` | 最大下落速度 = 速度 × 2 |
| `STATE_FLIP_MIN_TIME` | `0.15` | 防抖动最小状态时间 |

**额外常量**：

| 常量 | 值 | 位置 |
|------|-----|------|
| `DYING_DURATION` | `0.6` | `src/character/state_machine/states/dying.ts` |
| `speed` | `3` | `src/entity/character/constants.ts` |
| `jumpHeight` | `2` | `src/entity/character/constants.ts` |
| `scale` | `1` | `src/entity/character/constants.ts` |

### 4.2 和平策略默认配置

**文件**：`src/character/ai_strategy/peace.ts`

**巡逻（patrol）**：

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `patrolRadius` | `5` | 最大巡逻半径 |
| `waitTimeMin` | `0.5` | 路点最短等待（秒） |
| `waitTimeMax` | `2.5` | 路点最长等待（秒） |

**建造（build）**：

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `buildInterval` | `3` | 建造间隔（秒） |
| 箱子宽度 `minWidth` / `maxWidth` | `0.5` / `2` | — |
| 箱子高度 `minHeight` / `maxHeight` | `0.5` / `2` | — |
| 箱子深度 `minDepth` / `maxDepth` | `0.5` / `2` | — |
| `mass` | `1` | 质量系数 |
| `friction` | `0.3` | 摩擦系数 |

### 4.3 战斗策略默认配置

**文件**：`src/character/ai_strategy/combat.ts`

| 参数 | tactical | aggressive | cowardly | 说明 |
|------|----------|------------|----------|------|
| `chaseTimeout` | **10** | **0** (永不过期) | **1.5** | 追击超时（秒） |
| `approachTimeout` | **4** | **0** (永不过期) | **1** | 接近超时（秒） |
| `volleyTimeout` | **8** | **4** | **1.5** | 齐射超时（秒） |
| `kiteTimeout` | **3** | **1.5** | **1** | 风筝超时（秒） |
| `attackTimeout` | **3** | **4** | **1.5** | 攻击超时（秒） |
| `fleeDuration` | **0** | **0** | **2.5** | 逃跑持续时间（秒） |
| `attackBurstCount` | **0** | **0** | **2** | 逃跑后攻击爆发次数 |

> 值为 `0` 表示"永不过期"（如 aggressive 的 chase/approach 永不超时），卡死兜底由静止检测承担（见 3.6）。

### 4.4 近战武器 AI 配置

**文件**：`src/character/weapon/melee_weapon.ts`

| 武器 | detectionRange | 攻击距离 | 伤害 | 冷却 | 持续时间 |
|------|----------------|----------|------|------|----------|
| short_sword | **6** | 1.2 | 2 | 0.25 | 0.15 |
| long_sword | **8** | 1.5 | 3 | 0.5 | 0.3 |
| heavy_sword | **10** | 2.0 | 8 | 1.2 | 0.5 |
| spear | **10** | 2.5 | 5 | 0.7 | 0.35 |
| dual_axe | **7** | 1.3 | 6 | 0.6 | 0.4 |
| war_hammer | **8** | 1.8 | 10 | 1.5 | 0.6 |

### 4.5 远程武器 AI 配置

**文件**：`src/character/weapon/ranged_weapon.ts`

| 武器 | detectionRange | 射程 | idealRange | retreatRange | 伤害 | 冷却 |
|------|----------------|------|------------|--------------|------|------|
| longbow | **20** | 10 | **7** | **4** | 2 | 0.8 |
| crossbow | **15** | 8 | **5** | **3** | 5 | 1.2 |
| shotgun | **10** | 6 | **3** | **2** | 1 | 1.0 |
| staff | **18** | 8 | **5** | **3** | 3 | 1.0 |
| magic_wand | **16** | 10 | **6** | **4** | 1.5 | 0.6 |
| throwing_axe | **12** | 10 | **6** | **3** | 6 | 0.9 |
| grenade | **14** | 10 | **6** | **3** | 4 | 2.0 |
| molotov | **12** | 10 | **6** | **3** | 2 | 1.8 |
| throwing_dart | **16** | 12 | **8** | **4** | 1.5 | 0.2 |

**距离参数解释**：

- `detectionRange`：发现敌人的最大距离
- `range`：武器攻击的最大射程
- `idealRange`：远程角色维持的最佳攻击距离
- `retreatRange`：触发后退/风筝的距离阈值（敌人进入此范围则后撤）

### 4.6 反应式盾格挡（AI）

**文件**：`ai/combat/shield_block.ts`（`shouldReactiveBlock(ctx, character, allCharacters)`）+ `ai/constants.ts`

持盾 AI 在满足条件时把 `block` 注入状态机（`ai/machine.ts` 在 `updateAI` 末尾统一 `setInput(..., block)`；`trackedSetInput` 缓存当帧参数，避免重复触发世界接触 / 导航处理）：

| 常量 / 角色属性 | 默认 | 含义 |
|------|------|------|
| `AI_DEFEND_RANGE` | 3.5 | 进入威胁范围（目标在此距离内才考虑格挡） |
| `AI_DEFEND_FACING_DOT` | 0.3 | 目标攻击方向与「目标 → 自身」朝向的最小点积（判定来袭是否朝向自己） |
| `DEFAULT_AI_BLOCK_DURATION` / `state.ai.aiBlockDuration` | 0.4 | 单次举盾窗口（秒）：举满即落盾；逐角色可配（面板「举盾窗口」） |
| `DEFAULT_AI_BLOCK_COOLDOWN` / `state.ai.aiBlockCooldown` | 1.2 | 两次举盾之间的最短间隔（秒）；逐角色可配（面板「举盾冷却」） |

生效条件（全部满足）：自身装备盾（`combat.block !== undefined`）、`guard > 0`、未死亡、存在 `combatTargetId`、目标未死亡且 `attackActive`、目标距离 ≤ `AI_DEFEND_RANGE`、目标攻击方向与来袭方向点积 ≥ `AI_DEFEND_FACING_DOT`；仅在 `activeFsm === 'combat'` 时注入，其余帧注入 `block = false`。签发按钮不做别的处理（沿用玩家同一 `setInput` 通路）。

**举盾是限时反应而非持续姿态**：威胁成立即按 `character.state.ai.aiBlockDuration` 开启窗口（窗口内持续举盾，即使威胁中途消失）；窗口结束进入 `character.state.ai.aiBlockCooldown` 冷却，冷却期内不发起新举盾。`combatBlockTimer` / `combatBlockCooldownTimer` 由 `updateAI` 逐帧递减。**必须限时**：`blocking` 在状态机中优先级高于 `attacking`（`idle`/`walking` 的转换顺序），若无窗口/冷却，持盾 AI 面对连续出手的敌人会永远举盾、从不出手（表现为"持盾不攻击"）。

> 窗口时长与冷却为**逐角色属性**（与 `chaseLeashRadius` / `originInterval` 同性质）：`state.ai.aiBlockDuration` / `aiBlockCooldown`，编辑面板可改、存档持久化（可选字段，旧档安全回退常量默认）。

**逐角色 AI 开关**：`state.ai.aiEnabled`（默认 `true`，编辑面板「关闭 AI」反向勾选、存档持久化）。`world.ts` 仅在全局 AI 开启且该角色 `aiEnabled === true` 时调用 `updateAI`；关闭时每个物理步清零状态机输入，角色原地保持，不会沿用关闭前的移动 / 攻击意图。`CharacterEntitySystem.setCharacterAIEnabled(id, enabled)` 为运行时入口，与全局 `setAIEnabled` 互不影响。

---

## 五、关键类型定义

### 5.1 `CharacterState.ai` / `CharacterState.combat`

**文件**：`src/character/state/types.ts`

```ts
// CharacterState.ai
peaceStrategy: PeaceSubStrategy     // 'patrol' | 'build'
combatStrategy: CombatSubStrategy   // 'tactical' | 'aggressive' | 'cowardly'
originStrategy: OriginSubStrategy   // 'resident' | 'fighter' | 'hunter' | 'roamer'
originInterval: number              // 漫游者原点更新间隔（秒，默认 20）
chaseLeashRadius: number            // 追击活动半径（m，默认 20）
aiBlockDuration: number             // 反应式举盾窗口（秒，默认 0.4）
aiBlockCooldown: number             // 反应式举盾冷却（秒，默认 1.2）

// CharacterState.combat
combat: CombatComponent             // 阵营、技能、血量等
// 状态机逻辑对象在 CharacterRuntime.stateMachine，不在 state
```

### 5.2 `CombatComponent`

**文件**：`src/character/combat/types.ts`

- `weapon: WeaponConfig` / `attacks: WeaponAttacks` — 当前武器（含数值覆写）与其攻击链（段定义由武器模组拥有；AI 侦测范围/射程等一律读 `weapon.*`）
- `segmentCooldowns / activeSegment / bufferedSegment / attackTimer / phaseIndex / phaseTimer` — 攻击段运行时（起手可用性判定用 `canStartAttack(combat, {dx, dz, holdDuration, attackKey})`）
- `attackTendency: AttackTendency` — `(selfFaction, targetFaction) => boolean`
- `faction: Faction` — 数值型阵营
- `health / maxHealth / isDead`
- `attackActive / attackedTargets`

### 5.3 `CombatConfig`

**文件**：`src/character/ai_strategy/combat.ts`

```ts
interface CombatConfig {
    chaseTimeout: number
    approachTimeout: number
    volleyTimeout: number
    kiteTimeout: number
    attackTimeout: number
    fleeDuration: number
    attackBurstCount: number
}
```

### 5.4 子策略类型

**文件**：`src/character/ai_strategy/types.ts`

```ts
const PEACE_SUB_STRATEGIES = ['patrol', 'build'] as const
const COMBAT_SUB_STRATEGIES = ['tactical', 'aggressive', 'cowardly'] as const
/* 可建造箱型 = 全部箱子特性预设（src/types/boxPreset.ts 的 BOX_PRESET_IDS） */
/* 建造条目按预设决定特性：{preset, probability, 尺寸范围, mass, friction} */
interface BoxSpawnEntry { preset: BoxPresetId; probability: number; /* ...尺寸/质量/摩擦 */ }
```

### 5.5 `LineOfSightChecker` 与视线扇形

**文件**：`src/entity/character/ai/line_of_sight.ts`

```ts
interface LineOfSightChecker {
    hasLOS(fromX, fromY, fromZ, toX, toY, toZ, ignoreMesh?, selfMesh?): boolean
    /** 扇形扫描：向 yaw ±半角内发射 VISION_FAN_RAY_COUNT 条水平射线（每 10° 一条），
     * 把每条射线最近遮挡物距离写入 out（无遮挡写 maxDist） */
    castFan(fromX, fromY, fromZ, yaw, maxDist, out: Float32Array, selfMesh?): void
    collectBlockers(): void
    hasLOSPrepared(fromX..toZ, ignoreMesh?, selfMesh?): boolean
}
```

**射线来源统一走 Rapier 碰撞体 BVH**（`physics/raycast.ts` 的 `castRay` / `castRayAndGetNormal`），不再用 Three.js `Raycaster` 扫渲染 mesh：地形 / 建筑 trimesh 三角形再多也不影响单次查询成本（曾因 64×64 地形 + 23 个 AI 每帧 ~5M 次射线-三角形求交而完全卡死；改用 `castRay` 后同一场景主循环步从 ~187ms 降到 ~7ms）。扫描射线起点取眼部高度（`height × scale × 0.4`，与 debug 可视化同源）。

**自身必须排除**：Rapier `castRay` 的 `solid=true` 会让起点落在自身体内的射线 toi=0 自遮挡，故接口新增 `selfMesh`（经 `world.ts` 的 `meshBodyHandle` 映射到刚体 handle 过滤）；`findNearestEnemy` / debug 可视化传 `character.mesh`，目标候选仍靠 `d - 胶囊半径 - 0.05` 容差处理自遮挡。

**270° 扇形扫描（稀疏 + 节流 + 旋转采样）**（`machine.ts` `findNearestEnemy`）：索敌不用单条目标射线，而是用覆盖扇形的扫描射线。为降低每帧射线开销，采用**稀疏 7 条射线（步长 45°）+ 每 `VISION_FAN_RECAST_INTERVAL`（6）帧才重扫一次 + 每次重扫整扇旋转 `VISION_FAN_ROTATE_STEP`（5°）**：帧间复用缓存距离，多次重扫的旋转偏移逐步填补 45° 角度空隙（9 次重扫覆盖一个步长）。

1. **角度门控**：目标方位角 `atan2(dx, dz)` 与角色朝向角（`ctx.getFacingAngle()`，由 `world.ts` 的 `facingAngles` 注入）的归一化角差超出 ±`VISION_FAN_HALF_ANGLE`（135°）则不可见，即正后方 90° 为盲区。
2. **射线遮挡**：`castFan` 懒投射（有候选且 `visionFanCooldown ≤ 0` 才重扫一次），取相对**缓存扇形中心** `visionFanYaw` 最接近目标方位角的射线（量化到 45° 网格，含旋转偏移）；命中点早于目标体表（`d - 胶囊半径 - 0.05` 容差）才判遮挡——射线会命中目标自身网格，不加容差会把目标自遮挡误判为不可见。缓存状态挂在 `AIContext`（`visionFanDists` / `visionFanYaw` / `visionFanValid` / `visionFanCooldown` / `visionFanRotation`）。

> 代价：稀疏 + 节流使遮挡判定**瞬时角分辨率降为 45°、结果最多滞后 6 帧**，薄障碍后方的目标可能被短暂判为可见；作为补偿靠逐次旋转采样在约 54 帧内覆盖 5° 网格。这是刻意的性能/精度取舍（贴身混战场景下 LOS 射线开销降约 20×）。

常量在 `src/entity/character/ai/constants.ts`：

| 常量 | 值 | 说明 |
|------|-----|------|
| `VISION_FAN_ANGLE` | `π × 1.5` | 视线扇形总角（270°） |
| `VISION_FAN_HALF_ANGLE` | `3π / 4` | 半角（±135°） |
| `VISION_FAN_RAY_COUNT` | `7` | 扫描射线数（稀疏） |
| `VISION_FAN_RAY_STEP` | `π / 4` | 射线步长（270°/(7−1) = 45°） |
| `VISION_FAN_RECAST_INTERVAL` | `6` | 重扫间隔（帧） |
| `VISION_FAN_ROTATE_STEP` | `π / 36` | 每次重扫整扇旋转（5°） |

edit 模式 debug 可视化（蓝色线条，`combat_vfx/hitbox_debug.ts`）：眼部高度处画全部 7 条扫描射线（与判定同源 castFan，**截断到遮挡点**），存在索敌目标时额外画到目标的连线。

### 5.6 导航传感器（斜坡处理）

**文件**：`src/entity/character/ai/nav/sensor.ts`

| 机制 | 说明 |
|------|------|
| 射线后端（Rapier castRay） | 导航 `cast` 抽象为 `NavRayCaster`（`nav/raycast.ts`）：生产用 `createRapierNavRayCaster`（碰撞体 BVH 查询，`rapier_queries.ts`），单测用 `createMeshNavRayCaster`（three mesh）。命中目标 = 除**水域（area）与隐式基础地面（ground）**外的一切场景几何（与旧障碍/地面 mesh 列表一致）；过滤自身与当前战斗目标经 `world.ts` 的 `meshBodyHandle` 映射到刚体 handle |
| 世界空间法线过滤 | 命中面法线经 `normalMatrix` 转世界空间后判定可行性（`ny ≥ WALKABLE_NORMAL_MIN_Y`），地形/箱子带旋转时不会误判（Rapier 后端直接取 `castRayAndGetNormal` 的世界系法线） |
| 坑洞探针 | 从脚底高度向下探测 `checkDistance` 处地面，落差超过 `jumpHeight` 判为 `blocked_pit` |
| 隐式平面回退 | 探针完全未命中任何 mesh 时，下方只剩隐式无限平面 y=0（物理地面非 mesh）：脚底到平面距离 `footY ≤ jumpHeight` 即视为可走（角色在 y=0 基础平面上不误判坑洞），超出则为真实落差（悬崖/深坑）。与旧实现（仅 `grounds.length === 0` 时回退）的区别：有地形 mesh 存在时基础平面同样可见，修复"从 terrain 跌落到 y=0 后所有方向都被判 blocked_pit"的卡死 |
| 上坡兜底 | 上坡时探针起点位于坡面内部必然 miss，此时若正前方（hAngle=0）射线命中可行走坡面，说明地形持续向上延伸 → 视为有地面，避免误判 `blocked_pit` 导致 AI 在斜坡上无限绕行（持续 walking 不前进） |
| 绕行候选轻量探测 | `NavSensor.isForwardClear`（前向扇面 + 坑洞探针，**不含侧向扫描**）供 `findSteerAngle` 试探候选方向：侧向扫描只影响 `left/rightClear`、不影响 `result`，故 `isForwardClear === (sense 结果 === 'clear')` 但少 4 条侧向射线；贴身混战（大量绕行）时导航射线开销约降 25% |
| 角色分离坡面补偿 | `separation.ts` 的 `separationSlopeDy()`：角色间强制分离的水平瞬移按支撑面平面方程补偿 Y（`SEPARATION_SLOPE_MIN_NY = 0.5` 以下不补偿），防止斜坡上纯水平平移把碰撞体埋进坡面（穿模 + 物理暴力弹出） |
| 角色分离速度踢 | `CHARACTER_SEPARATION_SPEED = 8`（每边 4 m/s）：分离以 `computeSeparation()` 的位置修正为主，速度踢仅辅助防回穿；过大（旧值 24）会把对方弹飞很远 |
| 地面检测排除角色 | `world.ts` 的 `buildGroundContacts()` 按碰撞类别过滤掉 `character` 接触（`collisionCategoryOf`）：对方竖直胶囊的近水平侧面法线若进入 `groundNormal`，瞬态坡面投影会把水平速度转成垂直速度（翻滚撞人表现为「跳到对方头顶」），也会误判为着地而站在对方身上 |
| 战斗目标排除 | 导航传感器把「除自己以外所有角色 mesh」视为 `blocked_wall` 并绕行（用于和平态/非目标角色的互相避让）；但**当前 combat target 必须排除**，否则 AI 在贴脸前（短近战武器攻击检测箱前缘如短剑 ≈0.68m，小于导航前向探测距离 1.5m）就被自己的目标判为墙而绕行，表现为原地环绕目标、永不进入 `attack`（两个近战 AI 会互相绕圈直到 `chaseTimeout`）。实现：`NavRunContext.ignoredMesh`（`NavSensor.sense` 第 5 参）在 `world.ts` 每帧按 `activeFsm === 'combat' && combatTargetId` 设为目标 mesh，传感器经 `setExcludes` 把自身与目标映射为刚体 handle 从射线查询中排除（mesh 后端按 mesh 身份排除）；目标重叠/推挤仍由接触推挤闸门与强制分离兜底 |

### 5.7 阵营与攻击倾向

**文件**：`src/character/faction.ts`

- `Faction` — 数值型阵营标识
- `AttackTendency` — `(selfFaction: Faction, targetFaction: Faction) => boolean`
- `TendencyConfig` — 攻击倾向配置。预设语义与面板文案必须一致：
    - `hostileAll`：敌对全部阵营，**含本阵营**（会攻击同阵营）；
    - `hostileExceptSelf`：敌对**非本阵营**（同阵营互不攻击）；
    - `hostileTo`：**仅**敌对 `targetFactions` 列表中的阵营（列表含本阵营时也会攻击同阵营）；
    - `hostileExcept`：敌对 `targetFactions` 列表以外的**所有**阵营（本阵营不在排除列表时会攻击同阵营）；
    - `pacifist`：不攻击任何阵营。
    - 面板 `hostileTo` 时输入框标签为「目标阵营」，`hostileExcept` 时为「排除阵营」。

---

## 六、新增 AI 功能指南

### 6.1 新增战斗策略

1. 在 `src/character/ai_strategy/types.ts` 的 `COMBAT_SUB_STRATEGIES` 中添加新策略名
2. 在 `src/character/ai_strategy/combat.ts` 的 `DEFAULT_COMBAT_CONFIGS` 中添加默认配置
3. 在 `ai.test.ts` 中添加对应的 FSM 转移测试

### 6.2 新增战斗状态

1. 在 `src/entity/character/ai/combat/states/` 下创建新状态文件，导出 `CombatStateHandler`
2. 在 `src/entity/character/ai/combat/types.ts` 的 `COMBAT_STATES` 中添加状态名
3. 在 `src/entity/character/ai/combat/machine.ts` 的 `STATE_HANDLERS` 中注册
4. 在相关现有状态中添加 `transitions` 条目指向新状态
5. 在 `ai.test.ts` 中添加对应的 FSM 转移测试

### 6.3 新增和平策略

1. 在 `src/character/ai_strategy/types.ts` 的 `PEACE_SUB_STRATEGIES` 中添加新策略名
2. 在 `src/character/ai_strategy/peace.ts` 的 `DEFAULT_PEACE_CONFIGS` 中添加默认配置
3. 在 `src/entity/character/ai/peace/states/` 下创建新状态文件

---

## 七、核心文件索引

| 层级 | 文件 | 内容 |
|------|------|------|
| AI 入口 | `src/entity/character/ai/machine.ts` | `createAIMachine()`, `updateAI()`, `findNearestEnemy()`（含 270° 扇形门控与扫描射线遮挡） |
| AI 常量 | `src/entity/character/ai/constants.ts` | `VISION_FAN_ANGLE` / `VISION_FAN_HALF_ANGLE` / `VISION_FAN_RAY_STEP` / `VISION_FAN_RAY_COUNT` |
| AI 类型 | `src/entity/character/ai/types.ts` | `AIContext` 接口、`AttackDetectChecker` |
| 视线检测 | `src/entity/character/ai/line_of_sight.ts` | `LineOfSightChecker`（`buildLineOfSight` + mesh / Rapier `LosRayCaster`；`hasLOS` + `castFan` 扇形扫描） |
| OBB 几何 | `src/entity/character/combat/obb.ts` | `yawOBB` / `obbFromTransform` / 15 轴 SAT `obbIntersect` |
| 攻击检测箱 | `src/entity/character/combat/melee_executor.ts` | `attackDetectOBBFromJoint` / `testAttackDetect`（几何由武器 `detectBoxes` 数组驱动） |
| Debug 可视化 | `src/entity/character/combat_vfx/hitbox_debug.ts` | 判定箱（红）/受击箱（青）/检测箱（橙）/射程圆环（橙，远程）/视线扇形（蓝） |
| 导航 FSM | `src/entity/character/ai/nav/machine.ts` | navigating/steering/jumping/stuck 子状态机（stuck 超时输出倒退逃逸脉冲） |
| 导航传感器 | `src/entity/character/ai/nav/sensor.ts` | `buildNavSensor` + mesh / Rapier `NavRayCaster`：前方扇面 + 侧向扫描 + 坑洞探针（斜坡感知） |
| 导航射线后端 | `src/entity/character/ai/nav/raycast.ts` | `NavRayCaster` 抽象 + mesh 后端（单测） |
| 共享射线工具 | `src/physics/raycast.ts` | `createRapierRayCaster`（`castRayAndGetNormal` / `intersectionsWithRay`，类别掩码 / 刚体排除） |
| Rapier 感知适配 | `src/entity/character/physics/rapier_queries.ts` | `createRapierNavRayCaster` / `createRapierLosRayCaster`（mesh→handle 排除，生产射线源） |
| 角色分离 | `src/entity/character/physics/separation.ts` | 重叠分离计算 + 斜坡 Y 补偿 |
| 和平 FSM | `src/entity/character/ai/peace/machine.ts` | 巡逻/建造子状态机 |
| 和平类型 | `src/entity/character/ai/peace/types.ts` | `PeaceState`, `PeaceStateHandler` |
| 巡逻状态 | `src/entity/character/ai/peace/states/patrol.ts` | 随机路点巡逻 |
| 建造状态 | `src/entity/character/ai/peace/states/build.ts` | 定时放置箱子 |
| 战斗 FSM | `src/entity/character/ai/combat/machine.ts` | 战斗子状态机 |
| 战斗类型 | `src/entity/character/ai/combat/types.ts` | `CombatState`, `CombatStateHandler` |
| 追击状态 | `src/entity/character/ai/combat/states/chase.ts` | 朝目标移动 |
| 接近状态 | `src/entity/character/ai/combat/states/approach.ts` | 接近并射击 |
| 齐射状态 | `src/entity/character/ai/combat/states/volley.ts` | 环形射击 |
| 风筝状态 | `src/entity/character/ai/combat/states/kite.ts` | 后撤射击 |
| 攻击状态 | `src/entity/character/ai/combat/states/attack.ts` | 执行攻击 |
| 逃跑状态 | `src/entity/character/ai/combat/states/flee.ts` | 逃跑 / 回身射击交替 |
| 远程瞄准 | `src/entity/character/ai/combat/aim.ts` | `facingAngleTo` / `isAimingAtTarget`（转向瞄准门控） |
| AI 策略配置 | `src/character/ai_strategy/types.ts` | 策略类型定义 |
| 和平默认配置 | `src/character/ai_strategy/peace.ts` | 巡逻/建造默认参数 |
| 战斗默认配置 | `src/character/ai_strategy/combat.ts` | 三种策略默认参数 |
| 武器配置 | `src/character/weapon/melee_weapon.ts` | 近战武器 AI 参数 |
| 武器配置 | `src/character/weapon/ranged_weapon.ts` | 远程武器 AI 参数 |
| 阵营系统 | `src/character/faction.ts` | 阵营与攻击倾向 |
| 角色动作 FSM | `src/character/state_machine/` | 8 状态动作层 FSM |
| 集成入口 | `src/entity/character/physics/world.ts` | AI 逐帧调用点 |
| AI 测试 | `src/entity/character/ai/ai.test.ts` | FSM 转移测试 |

## 水中行为（游泳 / 漂浮）

- AI 与玩家共用动作层状态机：`entity.environment.fluidFraction > 0`（area `float` 场写入）时，`idle`/`walking`/`falling` 自动转入 `floating`/`swimming`（见 [`state_machine.md`](../../../character/state_machine/state_machine.md)）——**AI 无需改动 `AISetInput` 即自动游泳**；其水平意图照常被 swimming 状态消费。
- AI 竖向无镜头：`swimLift` 恒为 0 → 竖直由浮力决定（上浮 / 下潜 / 悬浮），与玩家 floating 一致。
- **卡死豁免**：`updateStallDetection`（`ai/machine.ts`）在 `fluidFraction > 0` 时重置计时并跳过——游泳拖拽压低水平速度，避免被误判卡死而频繁重掷路点 / 绕行（镜像 `attacking` 豁免）。
- `nav` 仍排除 `area` 类别：AI 不绕湖、直接游过；nav 产出的障碍跳跃被 swimming 状态解释为蹬水上浮。
