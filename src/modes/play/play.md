# 游玩模式（第三人称）

入口：启动屏第二个按钮「游玩模式」（`src/modes/startup_screen.ts`）；与其它模式共享主页渲染器与单 RAF 循环，由 `main.ts` 调用 `setupPlayMode(...)`（`src/modes/play/index.ts`），返回 `sampleInput` / `fixedUpdate` / `renderUpdate` 接入固定步调度。

## 分片游玩接口

- 普通游玩和箱庭游玩共用 `streaming/live.ts`。固定步先根据玩家、视点、弹丸和上步注册的平台速度预测运动走廊，保护乘客、交互、死亡动画和追击双方，必要碰撞未就绪时整步等待。渲染帧更新远景、雾和分块网格，换图、退出和返回预览时复位。显式分片存档另有 `createPlayStream` 接口，现有单地图入口保留内存实体。
- 解压任务自动经 Worker 池调度。生成端可提交 `freeze` 和 `mesh`，后者需要含邻块的运行时材质索引网格。只转移新生成的独占数组。场景端通过 `createStreamChunk` 在同一建筑根组和刚体上装卸局部网格及 trimesh，碰撞可单独保留。远景和缓存级释放完整几何体。
- `migrateEntity` 以同一提交号读取两区，原子保存动态实体的源区删除、目标区定义和归属。调用方应先停止该实体写入，提交后使两区旧缓存失效。静态跨区引用不使用此入口。

## 区域演化与角色死亡

- `streaming/simulation.ts` 在物理步之前登记敌对角色出生键，步进后推进游戏时钟，按当前需求与上次可见集合的变化登记离屏。仅进入过的区域允许演化，每步最多处理一个远景区的一批到期事件，不扫描全部历史分片。换图和切回预览时重置，读档恢复时钟。
- 单地图默认以对玩家敌对的非玩家角色作为威胁，出生位置作为一次性巡逻营地候选。激活存档点建立安全标记。候选须通过视锥、玩家距离、占用、地面高度、坡度、净空检查，缺少有效地面时跳过。新营地默认一名独立巡逻守卫，初始休眠。旧角色、Boss 和原掉落表不会随营地恢复。
- `region_simulation.ts` 的 `commitRegionEvent` 处理显式分片存档。出生区记录死亡和清剿结果，当前区移除实体、生成稳定掉落，关联归属、节点 Boss 与游戏时钟一起提交。预取由调用者提供锚点复核和成员配置，可使用多成员营地。提交成功后才可加载成员，冲突后重读。节点任务与解锁按节点独立保存。

## 世界检查点与归档

`world_archive.ts` 由调用方注入同一世界的存储端口与世界坐标安全落点判定。玩家状态、装备、背包以可序列化数据传入，激活时仍由角色系统持有状态。存档点和菜单保持单地图入口。

- `saveCheckpoint` 同步截取完整世界和进度，按预期提交号仅写入变化键。世界头、时钟、玩家、装备、背包、锚点、传送点、节点、连接、共享边界、归属、各区目录、基础块与差量按键独立寻址。普通保存禁止遗漏旧区、倒退修订或改写同版基础。
- `loadCheckpoint` 遇到坏键先尝试整批恢复，返回 `recovered`。安全锚点必须通过调用方校验，位置不可用的玩家返回锚点。无法还原整档时可用 `loadStoredRegion` 在指定提交单独加载健康区。缺块或目录异常不得当作未生成区。
- `exportWorld` 用一次一致读取生成归档。`importWorld` 在内存校验清单、归属、引用与所有块后原子替换，连差量遮盖的旧块也校验。单个实体不合法时由 `restoreGeneratedWorld` 汇总跳过明细并提示，相关片段随定义跳过。

## 分片内容装配

`region_content.ts` 提供第二阶段的数据接口。传入世界坐标下的显式生成结果，保留单地图原有读写入口。

- `planDioramaNode` 将箱庭根及出口转换为规划节点，调用方提供实际水平范围。用 `indexGeneratedEntities` 从首次生成的位置、类型和归属提取稳定键。移动后沿用原键；同类同位置且归属相同的实例应由生成端显式提供不同的出生键。玩家与全局进度由调用方单独管理。
- `freezeGeneratedWorld` 将建筑按旋转后的体素中心裁切，保留原调色板、道具和局部块键。地形采样按变换后的位置分区。跨区对象的完整定义只放在锚点区，其他区按编号引用。额外的静态对象范围通过 `GeneratedEntity.bounds` 提供。
- `splitGeneratedEntities` 可单独为扩展批次生成记录。用 `readRegionContent` 读取当前区与被引用的定义，或用 `restoreGeneratedWorld` 将全部分片恢复为显式实体列表，接入现有读档器。差量里的世界演化记录由世界层保留，不写入旧单地图格式。

## 约定

- 普通游玩与箱庭游玩由 `createSceneOrigin` 装配每个世界独立的 `worldOrigin`。平台和乘客移动后、Rapier 步进前取玩家刚体位置，无玩家时用自由相机。渲染根按父子关系去重，角色和交互物通过系统端口迁移内部状态。地图、传送和交互距离在同一运行时坐标系中计算，调试 HUD 显示世界位置。编辑和展示模式不启用。

- 玩家主控（见 `src/modes/control/control.md`）：第三人称、状态机驱动、中键镜头锁定、交互 / 背包 / 装备 / 地图 / 脱困。
- 交互目标解析、提示与激活编排在 `interaction/`。范围内所有可主动交互的物体与掉落物合并为一个列表，按距离排列，默认优先镜头前方最近项，多目标时用滚轮或可改键的上下键循环选择，按交互键时锁存目标，激活只发给该目标所属系统。只有多目标时才接管游戏画布滚轮。丢弃与拾取由 `world_items.ts` 在游玩与展示间共用。背包 / 装备 / 地图 / 传送 / 脱困装配在 `hakoniwa.ts`（输入事件驱动，不占每帧 updater）。

## 陷阱

- **不要手动调用 `syncPositions()` 替代固定步运行器**：play 固定步分支按 `world.step → preSync → syncTrueTransforms → fixedUpdate/update → captureRenderState → syncPositions(alpha)` 执行。缺少 `captureRenderState` 会复用旧插值历史，出现模型停住 / 失重 / 闪现；渲染侧只做相机 / HUD（`renderUpdate`）。
- play 交互输入分两段：`sampleInput()` 每渲染帧捕获 `interact` 按下边沿并解析目标（高刷下存在 0 物理步帧，边沿必须锁存）；`fixedUpdate(FIXED_TIME_STEP)` 每物理步推进计时并**在首个物理步消费一次边沿**，且必须早于 `characterSystem.update(FIXED_TIME_STEP)`，否则交互脉冲晚一步、目标守卫失效。
- 脱困不设快捷键，走右上角设置菜单「传送至最近存档点」（`setupSettingsPanel` 第三参，`hakoniwa.teleportToNearestSavePoint()`）。
- **游玩模式不注册 Ctrl+S 存档**：Ctrl+S 会与「Ctrl 单独按下切换持握」冲突，故 `main.ts` 仅编辑模式注册 `save_world` 回调（绑定保留以继续遮蔽浏览器默认保存）。手动存档改走右上角设置菜单「保存世界」（`setupSettingsPanel` 第四参 → `exportSaveWorld`，编辑 / 游玩模式均可用）。
- 背包左侧为装备预览，右侧为网格。单击装备槽查看当前装备详情，在详情中卸下或切换人形武器的主副手。卸装时若没有可容纳装备的空位，标题栏提示空间不足，角色装备保持不变。单件物品省略数量，点击在物品网格上方打开属性窗，拖放预检与快捷装备共用背包领域规则。开箱时收起装备预览，改为左侧背包、右侧箱子。单击任一侧物品在该栏打开详情，可指定数量移出至另一栏，默认整堆。双击及按数量转移优先合并，跨栏拖到同类物品上优先补满该堆。余数自动寻位，放不下时留在来源栏。普通背包与开箱两栏的网格物品均可在详情中原位旋转。面板与展示模式共用，展示专用操作由展示 HUD 承担。
- 装备模型预览独立 `WebGLRenderer` 必须惰性创建，按角色已解析的装配状态绘制，并向背包面板提供挂点投影（见 `src/inventory/inventory.md`）。

- 物品缩略图（inventory_ui/item_view.ts）共用一个惰性离屏 WebGL 渲染器。格子、拖拽与装备槽只显示静态剪影，预览按体形初始化为 1 倍，缩放范围 0.5–1.5，旋转或缩放预览时槽位固定，仅挂点连线随模型更新。装备槽按槽位名、剪影、装备名自上而下排列。详情顶部的剪影在悬停时由主循环转动，移出时复位并释放模型。最后一个组件卸载时释放渲染器。

## 相机

- 游玩模式与展示模式的背包、交互物场景共用 `setupPlayPlayer`，统一接入玩家输入、攻击模组、蓄力、锁定、交互、命中震动和状态条。展示场景退出时通过 AbortSignal 释放监听、提示、状态条和锁定标记。
- 有玩家：第三人称环绕相机（`src/modes/control/player_control.ts` 的 `createPlayerControl`），跟随点取**渲染插值后的玩家身体中心**（`getPlayerRenderPosition()`，滞后一拍），**不再叠加跟随 EMA**——画面平滑由物理步 + 渲染插值负责；仅聚焦进出过渡保留平滑。攻击 / 锁定 / 交互与移动输入一并由该控制器编排（玩家主控方案）。
- 固定步时序：`sampleInput()` 每渲染帧采样输入；`fixedUpdate(FIXED_TIME_STEP)` 在每物理步推进交互；`renderUpdate(delta)` 在插值同步之后更新相机 / 锁定标记 / 命中震动 / 血条 / HUD。
- 「旋转视角」绑定（默认鼠标左键）拖拽旋转，「滚轮」缩放（`PLAYER_CAMERA_MIN_DISTANCE` ~ `PLAYER_CAMERA_MAX_DISTANCE`）；「轻击」绑定（默认左键松开）/「重击」绑定（默认右键松开）触发攻击，攻击携带按住时长供蓄力守卫区分点按/长按，拖拽视角时该次攻击不触发。旋转 / 轻击 / 重击 / 锁定目标均为可重绑的指针动作（操作设置面板「鼠标」分组）。**玩家主控不提供右键平移**（右键 = 重击）。
- **远程蓄力（弓 / 投掷类）**：左键**按住**进入蓄力（角色冻结在拉弓/后引姿态，HUD 显示 `CHARGE` 进度条），**松开**出手；力度决定弓的射程·速度·伤害、投掷物的远近·伤害。按住后拖拽旋转视角（或窗口失焦）会取消本次蓄力，不出手。连弩 / 霰弹枪 / 法杖 / 魔杖不支持蓄力，仍为松开即发。
- 无玩家（未标记玩家或玩家死亡）：相机回退自由飞行（`src/modes/control/free_flight.ts` 的 `applyFreeFlightMovement`，按住 `boost` 动作加速）。
- 近战命中触发短促相机震动（`index.ts` 的 `applyHitShake`，叠加在相机更新之后）。
- play 模式不创建独立 `camera-info` 面板（`main.ts` 跳过 `setupCameraInfo`），相机偏航 / 俯仰角改由调试 HUD 展示。

## 移动与翻滚（玩家主控方案）

- `WASD` 相对相机水平移动、空格跳跃、`Shift`（动作 `roll`）短按松开**翻滚**、按住超过阈值直接**跑步**（不触发翻滚）；窗口内双击空格切换**飞行**（角色需在面板开启「允许飞行」），飞行中 `Z` / `X` 升降。移动 / 翻滚 / 跳跃 / 飞行 / 跑步由 `createPlayerControl` 的 `move()` 统一读取并写入 `characterSystem.setPlayerMove`，应在角色状态机更新前调用。
- 体力：跑步、飞行、持盾格挡持续消耗；攻击、翻滚、跳跃进入时消耗；扣除后延迟恢复。玩家 HUD 常驻体力条，角色面板「体力」区可配置上限 / 各状态消耗 / 恢复速度与飞行开关，装备 / 武器可提供乘区修正。

## 攻击模组切换（「切换攻击模组」绑定，默认 Ctrl）

- 攻击模组按角色全部武器槽解析结果环切（人形持械仍为单持 → 双手共持 → 双持；生物为嘴 / 爪 / 蹄 / 吐息等）；`src/modes/control/player_control.ts` 的 `move()` 轮询输入动作 `cycle_attack_module` 后调用 `characterSystem.cyclePlayerAttackModule()`。
- 仅 Ctrl 单独按下时生效：`isActionActive('cycle_attack_module')` 走最长组合遮蔽，Ctrl+S / Ctrl+O 按下时该动作被 `save_world` / `load_world` 的绑定遮蔽，不会误触发切换（play 模式 `save_world` 无回调，见上文）。
- 切换由 `world.ts` 的 `setAttackModule` 统一处理（重解析攻击链、清段冷却与当前段、同步副手挂背/回手）；HUD 装备行显示当前武器与攻击模组。
- 各武器槽装备与攻击模组的显式选择在编辑模式角色面板「装备」区；存档字段为 `bodyState.attackModule` 与分层 `equipment.weapon`（v19）。

## 镜头锁定（「锁定目标」绑定，默认鼠标中键）

- 按下切换：已锁定 → 解除；未锁定 → 搜索并锁定；再次按下同样解除。绑定默认中键、可改绑键盘（鼠标路径走 `mousedown` 的 `matchesMouseButton`，键盘路径走 `wasActionPressed` 边沿）；手动拖拽旋转视角累计超过点击阈值（5px，与攻击 click/drag 判定一致）后解除，避免攻击点击时的指针抖动误解除。
- 选取规则（`src/modes/play/lock_on.ts` 的 `selectLockOnTarget`）：以玩家身体中心为圆锥顶点、镜头三维朝向（含俯仰）为轴，接受偏角 ≤ 60°、三维距离 ≤ `LOCK_ON_RADIUS = 10` m 的锁定点。取空间偏角最小者，偏角相同取更近者。候选 = 玩家可攻击角色（`combat.attackTendency` 判定，与近战命中过滤一致，排除玩家自身与已死亡角色）的全部锁定点。每个锁定点经角色系统共享的 Rapier 视线查询逐点过滤。
- 锁定点（`src/character/lock_point.ts`）：每个角色恒有一个**默认锁定点 = 身体最中心**（`body.translation()`，下标 0），另有可配置的额外锁定点数组 `CharacterState.lockPoints`（关节 id + **关节本地**三维偏移；找不到关节的点跳过）。解析时按关节 Group（`Group.name = 关节 id`）刷新 `matrixWorld` 后 `localToWorld`，逐帧跟随动画。
- 配置入口：编辑模式角色面板「锁定点」区——默认身体中心点不可删除，额外点可增（关节下拉 + X/Y/Z 偏移）可删可改，Apply 经 `CharacterSystem.setLockPoints` 写入；持久化为 `CharacterSaveConfig.lockPoints`（存档 v5，旧档缺失回退空数组、非法条目安全剔除）。
- 锁定期间：相机环绕角以 `LOCK_ON_TURN_FACTOR = 10/s` 的指数速率平滑转向「玩家 → 目标」方向；视点以 `LOCK_ON_BLEND_FACTOR = 8/s` 在玩家与目标瞄准点之间混合（锁定/解除均平滑过渡，不跳变；解除后沿用最后瞄准点淡出回玩家），目标位于玩家与相机连线上，玩家保持入镜；仍可滚轮缩放、仍可移动/攻击。
- 锁定标记：白色圆点（`src/modes/play/lock_marker.ts`，直径 `LOCK_MARKER_DIAMETER`，关闭深度测试不被模型遮挡）标记**命中的锁定点**（`PlayerLockOn.getAimPoint()`，与相机瞄准点同一位置），目标失效或锁定点被移除即隐藏。
- 保持锁定（逐帧校验）：当前点被遮挡或超出球形脱锁半径（`LOCK_ON_RELEASE_RADIUS = 12` m）时，自动切到同一目标的下一个范围内可见点。没有可见点、玩家丢失、目标死亡或移除、当前锁定点被移除时解除。120° 圆锥只用于发起锁定。
- 控制器的角色系统最小接口为 `LockOnCharacterSource`（仅 `getPlayerCharacter` / `getAll`），锁定目标最小接口为 `LockOnActor`（`lockPoints` + `appearanceGroup`），相机最小接口为 `LockOnCamera`（仅 `getWorldDirection`），便于单元测试注入。

## 箱庭子系统集成

- **不新增 `GameMode`**：启动屏「游玩模式」即箱庭游玩模式；`GAME_MODE_VALUES` 不变，避免改动输入模式映射、`main.ts` 模式分派与 `modeInfo` 序列化分支。子系统在 `setupPlayMode` 内装配，`sampleInput` / `fixedUpdate` / `renderUpdate` 串接进固定步循环（单 RAF）。
- 跨系统依赖由 `main.ts` 传入（`systems: EntityInfoSource[]`、`building: BuildingGeneratorContext`、交互物系统）。
- 输入动作：交互 `interact`（默认 F）、背包 `open_inventory`（B，另支持 Tab 开关）、装备 `open_equipment`（E）、地图 `open_map`（M）；脱困不设快捷键。新增动作须同步 `INPUT_ACTIONS` / `ACTION_LABELS` / `ACTION_GROUPS` / `DEFAULT_BINDINGS` / `registry.test.ts`。
- 关联模块文档：背包/物品/装备/容器见 `src/inventory/inventory.md`；交互物见 `src/entity/interactable/interactable.md`；建筑结构与箱庭配方见 `src/entity/building_generator/building_generator.md`；存档字段见 `src/save_load/save_load.md`。

## 地图、传送点与脱困（`map_ui/` + `hakoniwa.ts`）

- 地图面板 `modes/play/map_ui/`：2D `<canvas>` 俯视绘制，以 `building.getAll()` 的体素 bounds 为地形轮廓，标记玩家（三角朝向）、已知传送点（菱形）、存档点（篝火）；按 bounds + padding 等比映射，无建筑用固定半径。接口 `{setVisible, isVisible, toggle, beginTeleportSelect(onPick), update(MapData), dispose}`，`MapData` 含 `playerX/Z/Yaw`、`bounds`、`markers[{key,kind,name,x,z,known}]`。
- 传送点：来源为 `kind==='teleport'` 的交互物，每点唯一 `key`（推荐配置强制 `name` 唯一，key = `name`）。`TeleportRegistry` 收集世界坐标并维护 `known: Set<string>`——首次交互（或被其信号触发）即解锁，存档于 `modeInfo.play.teleports: {known: string[]}`（校验 `.catch([])` 回退）。
- 交互传送点：若已知点只有它自己 → 提示「传送点已解锁」；否则打开地图进入 `beginTeleportSelect`。选点后淡出 → `characterSystem.setTransform(playerId, {x, y+0.1, z}, rotDeg)` → 清速度 → 淡入；落点 y 取传送点保存的站立高度。
- 存档点 `save_point`：回满血 → 记录重生点 `{x,y,z,facing}` 到 `localStorage` 键 `box_demo_respawn`（JSON、带校验回退）→ `cacheSaveData`；死亡重载后回到该点。首次激活点亮外观并持久化 `on=true`。
- 脱困优先最近已点燃存档点，其次最近已解锁传送点。地图传送和脱困统一记录世界落点。必要碰撞就绪后等待一次物理步刷新查询，再用向下射线与主碰撞体检查承托、坡度及净空。目标及周围候选点均不可用时保留原位置。
- 地图 / 传送 / 脱困逻辑在 `modes/play/hakoniwa.ts` 装配（输入事件驱动），`updater` 中刷新地图标记。

## 血条与韧性 / 格挡 HUD

- 世界空间血条（`health_bar.ts`，投影到角色头顶）在血条下沿追加**韧性条**：`drawBar` 接收 `poise` / `maxPoise`，条高 `POISE_BAR_H`，颜色按剩余比例（> 0.25 用 `--dc-info`，否则 `--dc-danger`）。韧性每帧连续回充，`BarEntry` 记录 `lastPoise` / `lastMaxPoise`，仅当变化超过 `POISE_DRAW_STEP` 阈值才重绘，避免每帧重建纹理。
- 世界空间血条在**持盾单位**下方再追加一条**格挡槽条**（`GUARD_BAR_H`，`--dc-warning`）：仅当 `block?.guardMax > 0` 时占位（血条区相应压缩），`BarEntry` 记录 `lastGuard` / `lastMaxGuard`，随 `guard` 变化重绘。
- 玩家基础 HUD（`player_hud.ts`，生命 / 韧性 / 格挡 / 蓄力）在 play 模式**永久显示**（有玩家即显示）。韧性部分在 HP 文本下显示韧性标签（i18n `play.hud.poise`）+ 竖向填充条；**持盾时**再显示格挡槽标签（i18n `play.hud.guard`）+ 填充条（`guardMax > 0` 才占位，破防后 `guard = 0` 仍显示）。`index.ts` 每帧传入 `player.combat.poise` / `poiseMax` 与 `guard` / `guardMaxOf(player.combat)`。
- 调试 HUD（`player_debug_hud.ts`）**默认隐藏**，由输入动作 `toggle_debug_hud`（默认 `~` / `Backquote`，可在操作设置面板中重绑）控制显隐；展示状态 / 装备、玩家渲染插值坐标、玩家朝向、相机偏航 / 俯仰角与攻击 / 翻滚计时。显隐状态独立于玩家存在性，玩家丢失时强制隐藏、重新获得玩家后按上次状态恢复；隐藏时跳过计时数据构建，不产生每帧无谓分配。

## 验证

- 单元测试：`src/modes/play/lock_on.test.ts`（三维偏角排序、圆锥边界、上下方锁定、球形距离、楼板遮挡、锁定点跟随与自动解除）；`src/character/lock_point.test.ts`（锁定点配置清洗）；`src/entity/character/physics/lock_points.test.ts`（存档写入/序列化/`setLockPoints` 过滤）；`src/save_load/validation.test.ts`（v5 可选字段回退）；`src/modes/play/lock_marker.test.ts`（白点显示/隐藏与位置跟随）；`src/modes/control/player_control.test.ts`（拖拽阈值前不解除锁定、键盘绑定边沿触发、移动合成与翻滚边沿）；`src/input/registry.test.ts` 锁定默认中键绑定。
