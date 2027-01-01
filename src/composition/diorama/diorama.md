# 箱庭组合层（composition/diorama）

将多种实体（建筑体素世界、地形、区域、斜面块、连接结构与人口小物件）按声明式节点图组合为可保存、可重建的 `diorama` 蓝图实体。

## 约定

- 新建箱庭不生成玩家。史东薇尔布局中的玩家起点只服务通路校验，旧存档的显式角色照常恢复。
- 选中箱庭后，可在属性面板显示配方根据种子与尺寸提供的验证路径。路径挂在箱庭根下，随整体变换。关闭、切换选中项、删除或成功重建时释放，不入档。没有路径数据的配方禁用开关。

- 现有精英守卫与首领配置分别提供中回复药和大回复药，死亡后由游玩装配写入战利品箱。没有指定药水的敌人按最大生命划档。

- 新人口规则与新生成的普通守卫和弩手共用默认 1.25 格跳高，已有蓝图和精英配置保留显式跳高。

- 新建人口规则与新生成的普通守卫和弩手共用默认生命与体力。精英骑士及首领有专属生命上限。已有蓝图中的显式配置保留。

- **实体形态**：`diorama` 保存蓝图与根变换（`DioramaBlueprint`、`origin`、`yawQuarter`），子实体由各实体系统显式保存并携带可选 `owner: {dioramaId, nodeId}`。**读档不自动重生**（见根 `AGENTS.md` 高危红线）。
- **蓝图结构**（定义见 `types.ts`、`DIORAMA_BLUEPRINT_VERSION = 1`，与存档版本解耦）：
  - 节点坐标相对箱庭根；`group` 节点的位移与偏航按层级叠加。
  - 支持节点类型：`building` / `terrain` / `area` / `slope_block` / `connection`（`corridor` / `stairs` / `flying_buttress`） / `group`。
  - 布局求解（`plan.ts`）使用 **3D AABB 足迹**（允许不同标高层垂直叠放与 `allowOverlap` 标记，边界贴合不算重叠）。
  - `connection` 通过 `fromNodeId/fromSlotId` 与 `toNodeId/toSlotId` 引用锚点（来自 `buildingAnchors(config)` 或显式 `slots`），禁止手填世界端点。`stairs` 要求两端在宿主局部 X 或 Z 轴对齐且终点更高；`corridor` 沿宿主局部曼哈顿折线生成。
- **参数化配方**（注册表见 `recipes/index.ts`）：
  - `DioramaRecipe` 声明 `labelKey`（编辑面板与生成器共用文案）、`themeId`、`generatorKind`（`'composite_voxel' | 'multi_building' | 'dungeon'`）、可选三轴 `sizeBounds`、`getVerifiedPaths` 与对外接驳口 `externalPortals`。
  - 内置配方：`fortress`（台地 + 平房 + 主楼 + 廊桥）、`dungeon`（多层不规则房间 / 廊道 / 楼梯 / 门闸 / 升降梯）、`loot`、`stormveil`（类史东薇尔城，尺寸范围定义见 `recipes/stormveil/constants.ts` 的 `STORMVEIL_SIZE_BOUNDS`：最小 `64×36×64`、默认 `112×56×128`、最大 `176×80×176`）。
  - `stormveil` 融合环崖 FBM 地形、自适应浮力水体与屋顶高空风暴区域、基于递归 BSP 非棋盘分区与有机海崖台地的连续外城墙/转角尖塔骨架、按节点拆分的独立 `stormveil_segment` 建筑世界（自由内缩负空间 + 四向旋转 + L/T 侧翼 + 露天中庭 + 保留坡顶/尖塔天际线 + 建筑池覆盖 11 个预制体与 7 种独立建筑）、体素 1:1/1:2/1:3 坡道与带桥墩护栏的拱桥连廊、前置规划的梯子/踢落梯/升降梯（含顶底开关）、程序化道具散布（`prop_scatter.ts`），并执行双轨真实 3D 体素连通性校验与通用 `progression.ts` 锁钥/单向门/支线锁门进度闭环校验。
- **规则式人口**（`population.ts`）：按 `seed + nodeId + ruleId` 确定性派生，支持 `character` / `interactable` / `item` / `box` / `decor`；控制最小间距、避开建筑/区域足迹；未指定 `count` 而给 `density` 时按分区面积 `/ 16` 估算。`placement: 'roof' | 'interior'` 缺省回退分区建筑配方默认锚点。
- **生成流水线**（`blueprint.ts` → `plan.ts` → `population.ts` → `materialize.ts`）：
  - 校验失败直接返回诊断，不删除旧子实体；重建顺序为「校验 → 删除旧归属子实体 → 重新生成」。
  - 生成在编辑/加载阶段执行，不占用固定物理步；大体量建筑体素由建筑层 `updateView` 摊还构建。
  - 上限常量见 `types.ts`：`MAX_DIORAMA_NODES = 256`、`MAX_POPULATION_RULES = 256`、`MAX_POPULATION_TOTAL = 512`。
- **归属与依赖**（`ownership.ts`、`src/types/ownership_store.ts`）：
  - 运行时归属索引键为 `{type, runtimeId}`；`building_generator` 的 `runtimeId` 即建筑世界 id，可区分同一存档条目内的多个建筑世界。
  - `DioramaPorts` 由 `main.ts` 装配（`building` / `terrain` / `area` / `slopeBlock` / `box` / `interactable` / `item` / `character` / `ownership`）。依赖方向见根 `AGENTS.md` 架构规则。
  - 批量加载端口（`loadSaveWorlds` / `interactable.loadSave` / `item.loadSave`）返回与输入等长的运行时 id 列表，供反序列化按顺序恢复归属。
  - `clearWorld()` 与快照还原时清空归属索引；访问索引时裁剪已被手动删除的失效 id。
- **编辑模式集成**（`ui/panel.ts`、`ui/panel_controls.ts`、`ui/node_editor.ts`、`ui/population_editor.ts`、`ui/DioramaPanel.vue`）：
  - 生成类型 `diorama` 按整数格点对齐（`src/modes/edit/spawn_alignment.ts`）；自身无拾取网格（`getMeshes()` 为空），经元素列表选中，根 `Group` 供 Gizmo 跟随。
  - 面板采用单列紧凑的 4-Tab 分栏布局（概览 / 节点 / 规则 / 高级 JSON）+ 底部固定「应用修改」与诊断栏：
    - 概览：配方/种子/尺寸重建、验证路径开关、节点/规则/子实体规模摘要、级联删除。
    - 节点 / 规则：带轻量筛选输入框与数量角标，草稿编辑（「应用修改」显式提交，不被逐帧刷新覆盖）；角色规则内部将战斗与 AI 参数分组折叠。
    - 高级 JSON：经 `parseDioramaBlueprintJson` 注入避免依赖存档模块，仅在激活该 Tab 且蓝图引用变化时执行惰性 `JSON.stringify`。
  - 元素列表把归属子实体按 `箱庭 → owner.nodeId → 实体类型分组 → 实体` 递归嵌套在 `.dc-list-children` 容器；归属失效或成环时自动回退顶层类型分组。
  - 命名区分：`diorama` 为本组合层实体；`src/modes/play/hakoniwa.ts` 是游玩模式的背包/装备/地图/传送子系统，两者无关。

## 设计记录（未实现）

- 可视化节点图编辑器（当前高级编辑为结构化列表 + 蓝图 JSON）。
- 基于体素采样的精确建筑表面高度查询（当前屋顶/室内使用配方锚点）。

## 陷阱

- **建筑世界归属粒度**：禁止把同一 `building_generator` 下的多个世界合并成一个归属键，必须按运行时世界 id 记录。
- **梯子锚点朝向**：`population.ts` 仅对 `kind === 'ladder'` 直接对齐 `anchor.dir`（局部 `+Z` = 梯前开放空间，不得再加 `+ 2` 翻转 180°）；其余锚点（门/开关/升降梯）保持既有约定以免破坏单向门判定。
- **读档不重生**：反序列化箱庭必须传 `materialize = false`，否则会与显式保存的子实体重复。
- **zod 会剥离未声明字段**：新增可保存实体或建筑世界存档结构时，必须显式声明可选 `owner` 字段；非法 `owner` 回退 `undefined` 但保留实体。
- **连接端点对齐**：`stairs` 端点在宿主局部坐标必须轴对齐；跨旋转建筑的连接需先换算到宿主局部坐标。
- **足迹重叠**：地形作为基底不参与实体足迹重叠；建筑/区域相互重叠会报错并阻止重建。
- **重建覆盖手动修改**：重建以显式子实体为当前权威，删除旧子实体再生成，会覆盖手动编辑。

## 扩展指南

1. **新增配方**：在 `recipes/` 实现 `(seed, size?) => DioramaBlueprint` 并登记到 `recipes/index.ts`，在 i18n 增加 `diorama.recipe.<id>`；若需尺寸输入则声明 `sizeBounds`。
2. **新增地牢/复合体素建筑**：地牢布局由 `src/entity/building_generator/generators/dungeon.ts` 生成并严格铺满请求 `sizeX × sizeZ`（最小角对齐原点、顶层天花板顶到 `sizeY - 1`）；多层重叠房间按种子选旋转楼梯或升降梯+开关（共享 `channel`）。
3. **新增节点类型**：同步更新 `types.ts` 判别联合、`blueprint.ts` 校验、`plan.ts` 变换/足迹、`materialize.ts` 端口创建与存档 zod schema。
4. **新增人口规则**：同步更新 `PopulationRule`、zod schema、`population.ts` 与 `materialize.ts`。
5. **新增实体端口**：先扩展对应实体的公开上下文接口，再注入 `DioramaPorts`，禁止直接操作实体内部。

## 关联

- 模块入口：`types.ts` / `blueprint.ts` / `plan.ts` / `population.ts` / `materialize.ts` / `ownership.ts` / `progression.ts` / `world.ts` / `recipes/index.ts`
- 建筑生成器：[`src/entity/building_generator/building_generator.md`](../../entity/building_generator/building_generator.md)
- 存档格式与归属字段：[`src/save_load/save_load.md`](../../save_load/save_load.md)
- 无限世界设计：[`docs/design/infinite_world.md`](../../../docs/design/infinite_world.md)

角色规则可分别配置基础走速与基础跑速，更换体形时同时载入该体形的默认速度。
