# 角色物理（entity/character/physics/）模块约定

`shiftOrigin` 转发到角色状态、AI、输入和攻击执行器。默认地面和无刚体锚点使用绝对坐标，其他支撑体上的锁脚锚点保留局部坐标。梯子入口、出口、过渡端点和受击块中心同步迁移。

## 约定

- `setDormant` 在固定步边界禁用非玩家角色的刚体、外观和独立盾牌传感器，休眠期间跳过平台携带、角色逻辑、姿态预算和渲染插值。恢复时同步盾牌并重置插值，保持原身份和状态。存档、换原点仍遍历全部角色。

- `world.ts` 每物理步：`checkGround` → `stateMachine.update(dt, entity)`（状态直接操作 `entity.body`，如 `setLinvel`）→ 动画 / 朝向 / `syncCollidersFromNodes`；渲染帧 `syncPositions(alpha)` 按滞后一拍插值写 mesh / 外观根。
- **真实变换与渲染变换分离**：`syncTrueTransforms()` 每物理步把 body 真实位置写到 `mesh` / `appearanceGroup`（碰撞体同步必须用真实位置）；`captureRenderState()` 在步末记录可视节点变换；渲染帧 `syncPositions(alpha)` 用 `render_interpolation.ts` 写插值。相机 / HUD 取 `getPlayerRenderPosition()`（插值后的身体中心），不得直接读 `body.translation()`。
- 输入注入链路：`input/` 注册表动作抽象 → `modes/control/player_control.ts` 的 `move()` 每渲染帧读取并调用 `characterSystem.setPlayerMove()` → `player_input.ts` 转成 `stateMachine.setInput()`，不直接调 move/jump。游泳竖直意图 `swimLift`（镜头前向垂直分量 × 前后输入）同链路透传。跳跃 / 翻滚是渲染帧采样的边沿，`setPlayerMove` 内**锁存 OR** 到下一个物理步消费（高刷下存在 0 步渲染帧）。

## 装配与职责

`world.ts` 保留 `CharacterEntitySystem`、`setupCharacterEntities` 和物理步顺序。每个世界只装配一次各子系统，依赖经 `Pick` 限定。跨模块直接调用，模块不反向导入入口。

| 模块 | 内容 |
|---|---|
| `character_registry.ts` | 场景与物理句柄、角色索引、外观与调试资源、接触跟踪和列表。各模块复用同一批引用 |
| `lifecycle.ts` | 生成、读档、删除。删除通知先于资源释放，监听器可重新选中其他角色 |
| `configuration.ts` | 变换、属性、装备与攻击模组编辑、体形热切换，缩放与换体形共用线框刷新 |
| `player_input.ts` | 玩家输入采样、盾键和蓄力路由、状态机注入、步末脉冲复位 |
| `ai_bridge.ts` | AI 激活与策略、导航及视线感知、意图过滤，玩家锁敌复用视线检查器，视野绘图不执行射线查询 |
| `ground_contact.ts` | 步前移动支撑携带、地面接触、环境场与步末水平分离 |
| `collider_sync.ts` | 基础及装备碰撞体重建、节点同步、受击块世界化 |
| `combat_step.ts` | 顿帧、计时、翻滚伤害、动画命中事件、执行器和弹丸推进。执行器按世界隔离，攻击记录按角色关联到实际启动的执行器。AI 远程释放时复核三维射程、俯仰角和发射路径遮挡 |
| `pose_step.ts` | 动画参数与采样、朝向与根姿态、碰撞同步、枪口和刀光采样 |
| `render_sync.ts` | 真实位置与插值、选中状态、调试显示、玩家标记和列表刷新 |
| `equipment_runtime.ts` | 武器槽解析 / 武器运行时 / 装备扩展碰撞体与受击箱收集 / 装备外观同步（纯函数） |
| `collider_desc.ts` | 体形碰撞布局与装备扩展的 Rapier `ColliderDesc`、`originToCenterY`（纯函数） |
| `panel_labels.ts` | 列表行 / 状态 / 阵营徽标文案（AI 上下文由调用方传入） |
| `shield_collider.ts` | `createShieldColliders(world, getYaw)`：盾遮挡体 sensor 与 handle→持盾角色反查 |

角色系统的 `setDebugFocusedOnly` 将已启用的调试类别限制到当前选中角色。新建、切换选择与变更开关时共用同一可见性规则，选中线框与调试类别独立。

### 物理步顺序

1. 步前由宿主调用 `applySupportCarry`。物理步进后同步真实位置，再调 `fixedUpdate`（与编辑模式 `update` 指向同一实现）。
2. 计算顿帧后的逻辑步长，清理接触对并重建射线查询索引。
3. 逐个存活角色推进计时与地面检测，按玩家优先选择输入源。状态机更新后叠加环境速度，再处理翻滚、姿态、受击块与碰撞节点。盾遮挡体须在攻击执行器之前同步。
4. 全部角色更新后分离重叠角色、清除输入脉冲、推进弹丸、倒序移除死亡角色，最后刷新列表。由宿主捕获插值历史。

`world.test.ts` 通过公开接口验证跨步输入、删除回调与选中状态、缩放和体形切换后的物理与渲染同步。`clear_bullets.test.ts` 同时创建两套场景与物理世界，验证后建世界不会接管原世界的攻击、弹丸或清理操作。

## 碰撞箱与受击子块

体形与装备扩展碰撞体统一使用零摩擦并按较小值合并（`Min`）。默认平均规则会引入墙面摩擦，使持续顶墙的角色在空中下落变慢。此设置也适用于地面和斜坡，移动平台仍由 `applySupportCarry` 携带角色。

- 角色物理碰撞体由**体形骨架**（`BodyForm.skeleton.colliderLayout`）声明：人形 = 上/下半身两个半胶囊（竖直拼接等价原单胶囊），均 density 0、类别 `character`。实体持有 `colliders: RAPIER.Collider[]`（`mainCollider = colliders[0]`，接地汇总首个及 `groundSupport` 胶囊，角色分离按角色对去重）；改 scale 或换体形时按 `skeleton.colliderLayout` 重建。
- 每帧在动画 + 根姿态之后，`syncCollidersFromNodes(entity, model)` 用碰撞节点 `lowerBodyCollider` / `upperBodyCollider` **相对模型根**的变换（`inv(rootWorld)·nodeWorld`，排除展示根姿势，再施加游戏偏航并抵消刚体已有旋转，静止与竖直拼接等价、随动画联动、不与翻滚/倒地耦合）写 `collider.setTranslationWrtParent/setRotationWrtParent`；俯卧游泳时由 `pose_step.ts` 让两节点前倾 → 碰撞箱俯卧；该前倾只对 `uprightRoot !== false` 的竖直体形施加，俯卧体形（狼 / 马 / 飞龙）跳过。
- **受击子块**（纯数学，不建物理体）：`refreshHurtBlocks` 按 `BodyForm.skeleton.hurtProfile`（人形 12 块）只用关节矩阵 + 骨架声明的 `shape.half` / `offsetLocal` 世界化到 `entity.hurtBlocks`；**不读取 appearance 部件几何**，保证外观不能反向影响判定。供近战 OBB / 远程点 / 爆炸球检定（见 [`../../combat/combat.md`](../../../character/combat/combat.md)）。
- 区域（area）重叠采样取刚体全部碰撞体的世界 AABB 并集（兼容多碰撞体）。

## 盾牌：输入路由与遮挡体同步

- **按键路由**（`player_input.ts`）：`shieldHoldKeysOf(player)` 决定哪把攻击键长按格挡（主手盾 = 轻/重击键皆可，副手盾 = 仅重击键）。`beginPlayerAttackHold` 对盾键只记录按下时刻（不进蓄力）；`endPlayerAttackHold(key, held)`：已格挡 → 仅落盾；否则主手盾短按 `setPlayerAttack(key, held)` 出盾击，副手盾无攻击；`cancelPlayerAttackHold(key)` 按槽落盾。
- 展开时长累加 `playerShieldHoldTime`，`applyInput` 计算 `playerBlockHeld`（`block !== undefined && guard > 0 && !isDead && state !== 'guard_broken' && holdTime >= block.holdThreshold`）并作为 `block` 参数传给 `stateMachine.setInput(...)`；`machine.update` 每帧把它同步到 `entity.state.combat.blockHeld`（`world.ts` 不再直接写 `blockHeld`）。AI 经 `ai/machine.ts` 同样注入 `block`。
- **盾遮挡体**：`shields.sync(entity)` 在每实体执行器之前调用，懒创建**无父刚体的 parentless sensor**（`ColliderDesc.cuboid(cover/2)`、membership 仅 `categoryCollisionGroups(0,0,'shield')`、mask 0），仅 `blocking && guard > 0 && !isDead` 时 `setEnabled(true)`；位置 = `body 中心 − originToCenterY(scale) + cover 偏移`（`cover` 相对角色原点 / 脚底），朝向按 yaw 绕 Y 旋转并叠加 `offsetZ`。`remove()` 释放碰撞体并从 `shieldOwnerByHandle` 反查表移除。子弹经该表把 `collider.handle → 盾主 id`（见 [`projectile.md`](../projectile/projectile.md)）。


## 陷阱

- 物理 body 与 three mesh 位置同步在渲染帧 `syncPositions(alpha)` 中覆盖；手动移动 mesh 后要通过 `body.setTranslation` / `body.setRotation` 同步，并调用 `resetRenderState(id)`（或依赖插值器的传送吸附）避免从旧位置插值滑行。
- **每个角色必须拥有独立的 `config`**：`spawnEntity` 会克隆传入 config（含 `bodyState` / `stamina` 嵌套），调用方不得依赖传入对象保持不变。禁止把 `DEFAULT_CHARACTER_CONFIG` 或 reset / 读档快照 config 直接作为 `state.config` 引用——面板改体形 / 生命 / 飞行 / 体力会写 `state.config`，共享引用会污染默认模板与快照，表现为新建角色继承上个角色体形（生命 15/12/18 随人形 / 狼 / 龙变化）、重置后旧角色也变成龙。
- **编辑模式 / 非固定插值路径必须避开旧插值历史**：角色 `add()` / `setBodyForm()` / `setTransform()` 会初始化 `render_interpolation` 历史，若编辑执行时只调用 `syncPositions()` 而不 `captureRenderState()`，模型会停在初始化位姿，而刚体与骨骼继续运动（表现为失重 / 模型停住 / 闪现）。正确时序：物理步后 `syncTrueTransforms()` → `characterSystem.update(dt)` → `captureRenderState()` → `syncPositions()`（见 `src/main.ts` 编辑模式分支）。
- **移动平台载客走「物理接触 + 步进前位置携带」**：移动平台（闸门/升降梯/未来载具）用 `setTranslation` **瞬移**（**禁止 `setNextKinematicTranslation`**：多子步下运动学体会把整帧位移压进首个子步，顶到乘客产生冲量 → 抖动），并每帧按位置/四元数差分得到速度注册进 `SharedWorld.movingSupports`（静止写 0）；`checkGround` 记录**真实接触**的支撑刚体 handle（郊狼宽限不赋值），在 `world.step` **之前**由 `applySupportCarry(dt)` 按平台位移/`ω·dt` 平移乘客位姿（**位置携带，不叠加速度**），对**所有被支撑角色（含 AI）**生效。**禁止**用 `config.size` 几何 / `PlayerAccess` 判定是否站在平台上。
- 地面接触法线必须经 `physics/contact_tracking.ts` 的 `queryColliderContacts` 取，禁止直接用 `Collider.contactCollider`（详见 `src/physics/physics.md`）。

## 运行时支撑

`pose_step.ts` 在动画前恢复基础姿态，完成朝向后求身体适配，再同步碰撞、受击块和枪口。盾牌、攻击和弹丸使用游戏姿态。`world.ts` 在角色分离、弹丸之后求视觉肢体并还原游戏姿态。渲染插值只读取前后两步的可视关节，传送、换形和缩放时销毁历史。详见[姿态处理](../pose_processing/pose_processing.md)。
