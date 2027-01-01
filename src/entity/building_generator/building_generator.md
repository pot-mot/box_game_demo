# 建筑生成系统（`entity/building_generator/`）

面向结构化建筑与复合场景的体素实体系统：单个「建筑世界」承载数万稀疏体素 block，按 chunk 做表面剔除、贪心网格合并、距离卸载与近处 trimesh 碰撞。

## 约定

- **存储与坐标**：稀疏 `Map<chunkKey, Uint8Array>`（`grid/block_world.ts`），体素值 `0` = 空，`1..N` 按 `src/render/materials/ids.ts` 的 `SURFACE_MATERIAL_IDS`（当前 15 种材质，新增须末尾追加以兼容旧档）索引；非立方体形态（半砖 / 4 向 1:1 斜坡 / 4 向 1:2 缓坡上下两格 / 4 向 1/2 台阶 / 4 向 1/4 细台阶，编码见 `grid/block_shape.ts`）以稀疏旁路 `ShapeStore`（`0` = 标准立方体，纯方块 chunk 不分配）存储。块坐标以最小角对齐：`block(x,y,z)` 占 `[x·V, (x+1)·V]`，`y=0` 贴地；尺寸与半径常量见 `constants.ts`（`CHUNK_SIZE = 16`、`VOXEL_SIZE = 1`、`BUILDING_MAX_AXIS_SIZE = 192`）。
- **分块渲染（`render/`）**：
  - `chunk_mesher.ts` 的 `greedyMesh` 按 3 轴 × 2 方向对不透明立方体剔除内部面并同材质贪心合并为四边形，第二阶段仅在存在非立方体形态的 chunk 内追加斜坡/半砖/台阶三角面（共享同一材质分桶，供渲染与 trimesh 碰撞复用），UV 按格展开配合独立 `RepeatWrapping` + `NearestFilter` 纹理（无 mipmap），每 chunk 一个 `Mesh` + 共享材质数组（`getSurfaceMaterials()`）。
  - 近景渲染网格按面外四条邻边遮挡合并并写入顶点色，遮蔽材质共享原纹理；远景与碰撞网格保留原有合并规则。
  - `chunk_renderer.ts` 的 `WorldMeshRenderer` 消费脏块队列、卸载超出 `RENDER_CHUNK_RADIUS + 滞回` 的 GPU 几何（保留体素数据），按距离由近到远每帧最多构建 `MAX_CHUNK_MESH_BUILDS_PER_FRAME` 个 chunk；空 chunk 记入 `emptyChunks`。视锥剔除依赖 Three 默认行为。
  - `updateView(camera, dt)` 由 `main.ts` 在 `renderFrame` 前调用（静态建筑不参与物理步进，属于对「帧内逻辑集中在 `preSync`」的有意例外）；可注入异步网格任务（读取相邻一圈体素，脏块 / 超距 / 销毁取消旧任务，线程失败回退同步构建）。
- **物理（`physics/colliders.ts`）**：每世界一个 `fixed` 刚体；仅对 `PHYSICS_CHUNK_RADIUS` 内 chunk 生成合并 trimesh 碰撞体，类别 `building`（`categoryCollisionGroups(..., 'building')`），每帧最多构建 `MAX_CHUNK_COLLIDER_BUILDS_PER_FRAME` 个。`prepareCollision` 将运动走廊转换到建筑局部空间，按预算优先构建碰撞并保留镜头外仍被引用的块。
- **生成器与原语（`generators/`）**：
  - 基础配方、预制体包（`PREFAB_PACKS` / `PREFAB_GENERATORS`）与复合生成器 `stormveil_castle` / 区块切片 `stormveil_segment` 统一登记于 `structures.ts` 的 `RECIPES`（导出 `BUILDING_RECIPE_IDS`，未知配方回退 `house`）。生成配方仅用于创作期，存档以显式体素为准。
  - 结构原语（`architecture.ts`）只经轴对齐 `BlockWriter.set/clear` 写入（含体素级 `voxelSlopeRamp` / `voxelStairs` / `halfSlabFloor`），旋转 / 镜像在函数内用 `rotateQuarter` 完成。
  - 房间 / 地牢生成器经 `bounds.ts` 的 `clampBlockWriter` 限制写入在 `(0,0,0)..(sizeX-1,sizeY-1,sizeZ-1)` 内，并铺满 `y=0` 底面（顶层顶至 `sizeY-1`）。
  - 复合体素层 `composite/` 提供 `VoxelCanvas`（含 `slopeMask` / `ladderShaftMask` 防堵掩码、`placeSlopeRamp` 体素坡道、`placeElevator` 升降梯井道与 `flushRegionToWriter` 局部切片导出）、双轨寻路与前置交通规划连接（`navigation.ts` 支持 `corridor` / `slope` / `ladder` / `elevator`）以及装饰表面吸附器（`prop_snapper.ts`）；史东薇尔城另配 `building_pool.ts`（统一接入 11 个参数化预制体与 7 种独立建筑）和 `prop_scatter.ts`（按节点角色与体素几何程序化散布装饰件）。
  - 城堡主路按独立种子序列等概率尝试 1:2 或 1:3，独立抽取 3～6 格宽度，横向空间受限时先逐格收窄至 3 格。沿起坡轴为两端合计预留 4 格。跨度或净空受限时逐级缩短至 1:1，再沿用梯子和修路逻辑。掩码、落脚点与寻路按实际坡长计算。
  - 公开端口：`BuildingGeneratorContext` 提供 `add(..., yawQuarter?)`、`stampStructure`、`getAnchors` 与 `loadSaveWorlds`，箱庭组合层只能经这些端口操作建筑。
- **自由道具与编辑笔刷**：
  - 自由道具（`props/kinds.ts` + `render/prop_mesh.ts`）经 `buildMergedPropMeshes` 按材质合并，为纯视觉装饰（不建碰撞体、不进 `getMeshes()`）。火盆 / 壁挂火把 / 灯笼自动挂入 `render/lighting.ts` 动态点光源池（上限见 `LOCAL_LIGHT_LIMIT`）。
  - 编辑笔刷（`edit/brush.ts` + `ui/brush_panel.ts`）仅在选中建筑世界时显示，支持放置 / 擦除 / 道具 / 区域填充（上限 `MAX_FILL_BLOCKS`）/ 区域替换 / 预制体；启用时必须关闭实体选中与生成交互（`pointer.setEnabled(false)`）。
  - 区域预览与青色选中包围盒由 `render/overlay.ts` 管理（包围盒脏标增量重算）。
- **存档**：`SavableBuildingGenerator` 仅存 `origin` / `yawQuarter` / `palette` / `chunks[{key, rle, shapeRle?}]` / `props`（每 chunk 经 `grid/world_codec.ts` + `grid/rle.ts` 做调色板局部索引 RLE + Base64 压缩；`shapeRle` 仅在 chunk 含非立方体形态时输出，旧档缺省回退为立方体）。校验非法项回退为空 / 跳过，不抛错。版本见 [save_load.md](../../save_load/save_load.md)。

## 陷阱

- **跨 chunk 面剔除必须走 `getBlock`**，否则接缝出现裂缝或重复面；跨两轴边界编辑时须额外刷新斜邻渲染块。
- **chunk 网格顶点必须加 chunk 世界局部原点**（`greedyMesh` 的 `origin`），否则非零 chunk 的网格会偏移到原点附近。
- **共享材质单例禁止 `dispose`**：chunk 网格与自由道具释放时只 `dispose` 几何体，不得释放 `getSurfaceMaterials()` 返回的材质或纹理。
- **卸载只释放 GPU 资源**，不得清除体素数据。
- **静态世界 `syncPositions` 为空操作**：可见性更新必须走 `updateView`，不要放入 `preSync`（物理暂停时不执行）。
- **碰撞组 fail-closed**：建筑碰撞体必须标注 `building` 类别，否则会被判为 `ground` 并挡下子弹。
- **区域填充上限 `MAX_FILL_BLOCKS`** 仅约束交互式笔刷工具，生成器写入不受此限；超限静默忽略。

## 扩展指南

- **新增材质**：在 `src/render/materials/ids.ts` 末尾追加 id（保持既有索引顺序）→ `defs.ts` 补定义 → 如需新图案在 `patterns.ts` 注册。注意体素索引为 `Uint8`，`0` 保留为空。
- **新增配方**：在 `generators/structures.ts` 实现 `GeneratorFn` 并登记到 `RECIPES`；尺寸校验收敛于 `validation.ts`。
- **新增预制体包**：在 `generators/prefabs/<pack>/` 实现 `PrefabPack` 并在 `prefabs/index.ts` 注册。

## 关联

- [render.md](../../render/render.md) — 表面材质库与动态点光源池
- [diorama.md](../../composition/diorama/diorama.md) — 箱庭组合层与端口约束
- [save_load.md](../../save_load/save_load.md) — 存档版本与校验
- [edit.md](../../modes/edit/edit.md) — 编辑模式笔刷与指针互斥
