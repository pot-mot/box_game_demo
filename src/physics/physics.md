# 物理（physics/）

共享物理世界、固定步时钟、渲染插值、射线/镜头碰撞查询与碰撞类别定义。

## 约定

- **共享世界与步进器**：物理世界由 `world.ts` 的 `SharedWorld` 承载；独立持世界一律经 `fixed_step.ts` 的 `createFixedStepStepper` 步进（每子步结束自动清力）。
- **固定步时钟**：`fixed_step.ts` 的 `createFixedStepClock` 以 `FIXED_TIME_STEP = 1/60` 累加真实 `delta`，单渲染帧步数上限 `MAX_SUB_STEPS = 3`（`MAX_DT = 0.05` 保证 3 步上限可达）；**不追赶**，超出上限的欠账丢弃（时间膨胀），避免死亡螺旋。`main.ts` 的 play 模式与展示模式共用同一时钟语义。
- **滞后一拍渲染插值**：`render_interpolation.ts` 以 `WeakMap` 保存渲染对象两帧位姿（逐帧零分配）。每物理步末 `captureRenderState` 记录真实变换（角色 / 箱子 / 碎片含四元数 `slerp`），渲染帧 `syncPositions(alpha)` 写入 `lerp(prev, curr, alpha)`；单步位移超过 `SNAP_DISTANCE`（`1.0` m）视为传送，直接吸附。静态地形与建筑不插值。
- **各动态对象插值范围**：
  - 角色、箱子、碎片：位置与四元数统一插值；角色血条锚点取渲染位置，锁定瞄准点取物理真实位置（相差一个物理步，已知可接受）。
  - 运动平台：交互物按固定具名子节点（`platform` / `gate` / `door` / `doorLeft` / `doorRight` / `lid` / `lever` / `ring`）逐物理步捕获；`flame` / `glow` 不参与插值（前者累加旋转、后者仅改缩放，写回会污染相位）。
  - 掉落物：物理体为 fixed sensor，浮动相位使用 `performance.now()`，自转在实体内部累加，浮动后的可视位姿参与插值。
- **游戏时间轴与输入锁存**：play / 展示模式的状态机、计时器、动画、弹丸与 VFX 均按 `FIXED_TIME_STEP` 推进（编辑模式持续执行沿用变速步进）。高刷下的 0 物理步帧依赖边沿锁存：`jump` / `roll` 在 `setPlayerMove` 锁存 OR 并于 `characterSystem.update` 消费后清零；交互边沿在 `sampleInput()` 锁存并于首个物理步 `fixedUpdate()` 消费一次。
- **换原点平移**：`shift_origin.ts` 的 `shiftPhysicsOrigin` 仅由模式层换原点端口调用，平移刚体、按位置控制的运动学目标和无父碰撞体，保留睡眠与速度（附着碰撞体由 Rapier 同步）；步进完成后再做查询。绝对坐标可视根同步调用 `shiftRenderHistory` 平移两帧插值历史（不触发传送吸附）。
- **场景射线查询**：统一走 `raycast.ts` 的 `createRapierRayCaster`（`castOne`，基于 Rapier BVH），排除传感器，按 `RayQueryFilter` 的类别掩码（`collision_category.ts` 的 `collisionCategoryMask`）与排除刚体 handle 过滤；禁止用 `THREE.Raycaster` 对大 trimesh 网格逐帧查询。
- **第三人称镜头防穿模**：`camera_collision.ts` 的 `createCameraCollisionResolver` 以 `castShape(Ball(CAMERA_COLLISION_PROBE_RADIUS))`（零分配、`stopAtPenetration = false`、`EXCLUDE_SENSORS`）默认探测 `ground | terrain | building | box | interactable`，指定 `obstacles: 'terrain'` 后球扫和射线均只探测 `ground | terrain`。环绕轨迹使用 `obstacles: 'building'`，仅检测建筑，起点在镜头处，近距离碰撞也直接采用球扫结果，返回 `[0, maxDistance]`。`stopAtPenetration = false` 避免角色贴墙向外看时被误夹紧至 `toi = 0`。
- **碰撞类别与盾遮挡体**：新增碰撞体须显式调用 `setCollisionGroups` 并经 `collision_category.ts` 的 `categoryCollisionGroups(group, mask, category)` 标注类别（`ground` / `box` / `fragment` / `area` / `terrain` / `character` / `building` / `interactable` / `item` / `shield`）。`'shield'`（位 `1 << 14`）为无父刚体的 parentless sensor，membership 仅含盾位、mask 0，仅供子弹 `castShape` 识别，`isBlockingGeometry` 对其返回 `true` 兜底阻挡。
- **魔法数集中**：步长、碰撞组与镜头探测常量统一定义在 `constants.ts`。

- 支撑探针通过 Rapier 查询组筛选启用碰撞的可站立场景实体，排除传感器与自身，结果在下一次调用时复用。接触跟踪按双方碰撞体建立索引，结束事件和失效清理同步删除两端记录。

## 陷阱

- **禁止无历史更新直接调 `syncPositions()`**：`syncPositions()` 在存在插值历史时只写 `lerp(prev, curr, alpha)`，不会读取刚体当前位置。编辑模式 / 单步 / 自建循环等非固定插值路径必须按 `syncTrueTransforms()` → 游戏逻辑 `fixedUpdate` / `update` → `captureRenderState()` → `syncPositions()` 顺序执行，否则模型停在旧位姿。
- **施力为每物理步瞬态**：Rapier `addForce` 不在 `step` 后自动清除；自建 `SharedWorld` 必须经 `createFixedStepStepper` 逐子步清力，禁止手写 `world.step` / `eventBus.drain` 子步循环。
- **休眠 body 忽略速度写入**：操作速度前须 `body.wakeUp()`，`setLinvel(vel, true)` 第二参数统一传 `true`。
- **碰撞体与地形约束**：角色主碰撞体必须是胶囊（禁用平底 cuboid 触地，避免 trimesh 棱线幽灵法线）；地形一律 `RAPIER.ColliderDesc.trimesh`，禁用 `heightfield` 与 `FIX_INTERNAL_EDGES`。详情见根 `AGENTS.md` 高危红线。
- **地面接触法线**：必须经 `contact_tracking.ts` 的 `queryColliderContacts` 读取，禁止直接用 `Collider.contactCollider`（多接触时会返回被污染法线或 speculative 接触）。
- **未标注碰撞组会 fail-closed**：membership 默认全 1 会被解析为 `ground` 并挡下子弹；类别位从 membership 第 5 位起，不参与物理交互。
- **已知限制**：骨骼动画仍按 60Hz 物理步推进，高刷显示器上肢体动作存在 60Hz 台阶（整体位置已插值）；`HORIZONTAL_SPEED_SMOOTHING` 未接线（步频平滑不属于整体位置插值）。

## 关联

- 角色物理与盾遮挡同步：[`src/entity/character/physics/physics.md`](../entity/character/physics/physics.md)
- 游玩模式固定步接入：[`src/modes/play/play.md`](../modes/play/play.md)
- 地形碰撞限制：[`src/entity/terrain/terrain.md`](../entity/terrain/terrain.md)
