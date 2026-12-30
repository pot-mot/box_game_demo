# 游玩模式（play/）

第三人称游玩模式（启动屏第二个按钮「游玩模式」），共享主页渲染器与单 RAF 循环。`main.ts` 调用 `setupPlayMode(...)`（`src/modes/play/index.ts`），返回 `sampleInput` / `fixedUpdate` / `renderUpdate` 接入固定步调度。箱庭第三人称会话复用同一控制器。

## 约定

- 游玩会话开启玩家参与的近战顿帧，退出时清空待处理和剩余顿帧。只有相机和角色输入的展示控制器不会开启顿帧。

- 图鉴、背包和容器共用物品弹窗 `ItemDetail` 和 `ItemSilhouette`。物品视图在绑定时创建共享渲染器，最后一个视图解绑时释放。静态图标挂载后立即进入主循环绘制队列，解绑时取消未执行的绘制，可见项优先，按时间预算分批建模，同批图标共用一次正交渲染，绘制一次后退出队列。悬停旋转只用于详情。只有传入放置位置和旋转回调时才显示旋转按钮。
- 物品模型只提取装备新增或更换材质的网格，躯干不包含独立肢体。三档回复药按小、中、大排列，瓶高与燃烧瓶一致，绿色瓶身以轮廓和饰带区分。石块按掌心大小建模，钥匙全长约 0.12 格。

- 场景交互物要求角色处于近身范围并面向目标，动作生效时复核角色朝向和距离，镜头方向仅用于推荐掉落物。已展开的梯子可以从梯身中途挂上，攀爬时按交互键松手并恢复重力。掉落物保留原有拾取距离和选中规则。

- 背包按钮、双击与快捷栏共用饮用请求。独立 `drinking` 状态于 0.55 秒结算并消耗所选堆的一瓶，受击、离地、入水或切换主控取消未结算的请求。小、中、大回复药分别恢复 10、20、40 点生命。敌人死亡时，药水装入战利品箱，其余战利品沿用原掉落方式。

- 相机按角色真实支撑采样的腾空状态处理跳跃跟随，自动跨低台阶沿用地面跟随。

- 消耗品可以拖入快捷槽，或在详情中选择「携带」，优先使用当前空槽，其次使用首个空槽。也可选中消耗品后点击指定槽位替换。同类消耗品按定义绑定一次，重新拖放会移动绑定。「取消」或右键只解除绑定。快捷槽不显示编号或数量，堆叠数仍在背包网格和详情中显示。HUD 将前一槽、使用、后一槽的按键分别置于左边、下边、右边的中点。
- 当前玩家 HUD 通过本场景的控制器提供快捷栏挂载点。背包和 HUD 共用 `ConsumableSlot`，装备预览右侧竖排八个消耗品槽，其后是属性栏和背包物品网格。属性栏显示生命、体力、韧性、负重、物攻、魔攻、物防、魔防、跳跃力、移动与奔跑速度。`refreshStats` 在打开时和可见的每个渲染帧读取主控，数据不变则复用快照，不重置选中项和拖动状态。收起武器时取下次拔出的主武器，攻击力计入对应类型的武器伤害与角色加成，不计招式和目标防御。物品详情列出单件重量和背包占格数。世界掉落物的传感器尺寸取自模型包围盒。拖放和详情按钮均按当前主控的负重上限预检。

- 玩家 HUD、调试 HUD 和交互提示通过 `ref` 发布显示数据。调试 HUD 隐藏时只保留最近一次数据，重新显示时立即使用该值。

- **固定步时序与浮动原点**：
  - `sampleInput()` 每渲染帧采集输入并解析交互目标、锁存 `interact` 按下边沿；`fixedUpdate(FIXED_TIME_STEP)` 每物理步推进交互与区域演化，并在首个物理步消费一次边沿（须早于 `characterSystem.update`）；`renderUpdate(delta)` 在插值同步后更新相机、锁定标记、命中震动、血条与 HUD。
  - 普通游玩与箱庭游玩由 `createSceneOrigin` 装配每个世界独立的 `worldOrigin`（平台和乘客移动后、Rapier 步进前取玩家刚体位置，无玩家时用自由相机）；渲染根按父子关系去重，角色与交互物经系统端口迁移内部状态。编辑与展示模式不启用。
- **玩家主控与复用**：`setupPlayPlayer` 在游玩模式与展示模式（背包/交互物场景）间共用，统一接入输入、攻击模组、蓄力、锁定、交互、命中震动与状态条（展示退出经 `AbortSignal` 释放）。跨系统依赖（`EntityInfoSource[]`、`BuildingGeneratorContext`、交互物系统）由 `main.ts` 注入。
- **相机与远程蓄力**：
  - 有玩家时使用 `createPlayerControl` 第三人称环绕相机，跟随点位于画面左下方（横向 40%、纵向 70%），取渲染插值后的玩家身体中心 `getPlayerRenderPosition()`，构图见[操作方案](../control/control.md)；无玩家时回退 `applyFreeFlightMovement`。
  - 默认左键拖拽旋转视角、松开轻击，右键松开重击（无右键平移），滚轮缩放；拖拽超过点击阈值时不触发攻击。
  - 弓 / 投掷类左键按住蓄力（HUD 显示 `CHARGE` 条）、松开出手，按住后拖拽旋转或失焦取消；连弩/霰弹枪/法杖/魔杖不支持蓄力。
  - 战斗构图只读取主控的 `combat.engagementRemaining`，不自行扫描 AI 或比较生命值。单纯锁定不触发。`occlusion.ts` 仅检查箱子、掉落物与交互物的可见网格，临时复制命中的不透明材质，淡至 50% 不透明度，解除或退出时恢复和释放。建筑体块、地形和角色不参与淡出。角色镜头沿环绕轨迹检测建筑并在墙外止转，建筑不触发镜头缩放，物理遮挡、AI 视线不变。
  - 仅涉及主控的近战命中触发短促相机震动（`applyHitShake`）。不创建独立 `camera-info` 面板，偏航/俯仰由调试 HUD 显示。
- **移动、体力与攻击模组切换**：
  - `WASD` 移动、空格跳跃（允许飞行时双击切换，`Z`/`X` 升降）、`Shift` 短按翻滚/长按跑步。地面探索跑步免费，战斗跑步与飞行按秒扣费，格挡受击按次扣费。攻击、翻滚、跳跃进入时消耗。
  - `cycle_attack_module`（默认单按 Ctrl，受最长组合遮蔽避免与 Ctrl+S / Ctrl+O 冲突）按角色全部武器槽解析结果环切，由 `world.ts` 的 `setAttackModule` 同步攻击链、冷却与副手挂点。
- **镜头锁定**：默认鼠标中键（可改绑键盘）切换锁定；手动拖拽超 5 px 解除。
  - 发起锁定（`lock_on.ts` 的 `selectLockOnTarget`）：以相机世界位置为顶点、画面中心反投影的三维射线为轴，接受偏角 ≤ 60°、距玩家身体中心 ≤ `LOCK_ON_RADIUS`（10 m）且视线无遮挡的锁定点，取空间偏角最小者（同角取近）。
  - 锁定点（`src/character/lock_point.ts`）：下标 0 恒为身体中心，额外点绑定关节本地偏移。
  - 保持锁定：当前点被遮挡或超 `LOCK_ON_RELEASE_RADIUS`（12 m）时自动切至同目标下一个可见点，无可见点/目标死亡/移除则解除（120° 圆锥仅用于发起）。
  - 表现：镜头独立按死区取景，角色按锁定点转身，`lock_marker.ts` 绘制白色圆点。
- **交互、地图、传送与脱困**：
  - `interaction/` 合并范围内可主动交互物与掉落物，默认优先镜头前方最近项；多目标时接管画布滚轮或上下键循环选择，按交互键锁存并仅激活选中目标。掉落丢弃/拾取由 `world_items.ts` 与展示模式共用。
  - `hakoniwa.ts` 装配背包、装备、地图、传送与脱困（输入事件开关面板，可见时随渲染帧同步）。输入动作：`interact`（F）、`open_inventory`（B / Tab）、`open_equipment`（E）、`open_map`（M）。
  - `map_ui/` 用 2D `<canvas>` 绘制建筑体素 bounds、玩家朝向、已知传送点与存档点。`TeleportRegistry` 维护 `known`（`modeInfo.play.teleports`）；存档点激活回满血、写 `box_demo_respawn` 并 `cacheSaveData`。
  - 脱困走设置菜单「传送至最近存档点」，优先最近已点燃存档点，其次已解锁传送点；目标与候选点经物理步刷新后的向下射线和主碰撞体校验承托/坡度/净空，均不可用时保留原位。
- **分片游玩、演化与归档端口**：
  - `streaming/live.ts`（`createLiveStream`）：预测玩家、视点、弹丸与平台速度走廊，保护乘客/交互/死亡动画/追击双方，必要碰撞未就绪整步等待；Worker 池处理 `freeze` / `mesh`（仅转移独占数组），场景端 `createStreamChunk` 在同一建筑根组和刚体上装卸网格与 trimesh。
  - `streaming/terrain.ts` 按模拟种子与绝对坐标装饰地形。每帧最多初始化一块，内部每 8 格插值顶点色，外沿逐点采样。远景保留全部边点和灌木锚点，每地形最多 1024 株实例。雾从 96 m 开始，群系决定 256～384 m 的末端。整块越过雾末端 12 m 后隐藏并释放装饰，回到末端时恢复。换图与退出还原颜色、索引、阴影、背景和雾，作者高度与完整碰撞始终保留。
  - `streaming/simulation.ts` 在物理步前登记敌对出生键，步后推进游戏时钟并按可见性变化登记离屏。单地图以敌对出生点作为一次性巡逻营地候选，按群系固定一名守卫或狙击手，读档沿用成员表。须过视锥、距离、占用、地面、坡度、净空检查，新成员初始休眠，旧角色、Boss 和掉落不随营地恢复。每步最多处理一个远景区的一批事件。
  - `region_simulation.ts`（`commitRegionEvent`）：显式分片存档的死亡/掉落/清剿/节点 Boss/游戏时钟原子提交。
  - `region_content.ts`（`planDioramaNode` / `indexGeneratedEntities` / `freezeGeneratedWorld` / `splitGeneratedEntities` / `readRegionContent` / `restoreGeneratedWorld`）：显式生成结果的分区裁切、稳定出生键索引与跨区引用还原；世界层规则见 `src/world/world.md`。
  - `world_archive.ts`（`saveCheckpoint` / `loadCheckpoint` / `loadStoredRegion` / `migrateEntity` / `exportWorld` / `importWorld`）：基于 `WorldStore` 端口的检查点、损坏恢复、跨区动态实体原子迁移与归档导入导出；存储契约见 `src/save_load/save_load.md`。
- **HUD**：
  - 头顶状态条（`health_bar.ts` / `CharacterBars.vue`）：在镜头跟随、构图和震动后，把主控 5 米内其他存活角色的插值脚底位置加体形高度投影到屏幕。超出视锥、禁用或无主控时隐藏。按同时可见人数复用显示槽，固定屏幕尺寸，不拦截鼠标。与玩家 HUD 共用 `HudBar.vue` 显示生命、韧性、体力和可选格挡槽。
  - 玩家基础 HUD（`player_hud.ts`）：有玩家即显示生命 / 韧性 / 格挡 / 蓄力 / 体力。背包关闭时在状态栏下挂载快捷栏，居中显示选中消耗品，左右各显示一个相邻槽位，循环切换。
  - 调试 HUD（`player_debug_hud.ts`）：默认隐藏，`toggle_debug_hud`（`~`）切换，展示状态、装备、插值坐标、朝向、相机角与动作计时；隐藏时跳过计时构建。

## 陷阱

- **不要手动调用 `syncPositions()` 替代固定步运行器**：缺少 `captureRenderState` 会复用旧插值历史导致模型停住/失重/闪现（见 `src/physics/physics.md`）。
- **游玩模式不注册 Ctrl+S**：避免与 Ctrl 单按切换攻击模组冲突（保留绑定以遮蔽浏览器默认保存）；手动保存走设置菜单「保存世界」。
- **背包、容器与装备预览契约**：细节与懒创建约束统一见 [`src/inventory/inventory.md`](../../inventory/inventory.md)，不在本页重复。
- **跨区静态对象不使用 `migrateEntity`**：该函数仅用于动态实体迁移，调用方须先停止实体写入并在提交后使两区旧缓存失效。
- **单地图与分片存档分离**：现有手动保存、菜单与存档点保持单地图格式，显式分片接口由调用方传入 `WorldStore` 启用；差量中的世界演化记录不写入旧单地图格式。

## 关联

- 玩家主控与自由飞行：[`src/modes/control/control.md`](../control/control.md)
- 背包、容器与装备预览：[`src/inventory/inventory.md`](../../inventory/inventory.md)
- 世界规划、调度与浮动原点：[`src/world/world.md`](../../world/world.md)
- 存档格式与分片存储：[`src/save_load/save_load.md`](../../save_load/save_load.md)
- 交互物与建筑：[`src/entity/interactable/interactable.md`](../../entity/interactable/interactable.md) · [`src/entity/building_generator/building_generator.md`](../../entity/building_generator/building_generator.md)
