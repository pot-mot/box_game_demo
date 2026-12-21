# entity/common — 跨 entity 共享层

角色用 `createMeshBuilder('faceted')` 生成平面着色的切面网格。同一构建器内同尺寸同截面的几何复用，改姿态或比例使用网格变换，禁止单独释放共享几何。默认构建器保留通用几何。可见部件同时投射和接收阴影。

各 entity 包（`box` / `fragment` / `area` / `terrain` / `interactable` / `item` / `building_generator` / `skeleton` / `character`）之间**禁止互相引用**（含测试，`scripts/check_architecture.mjs` 强制；唯一例外是 `character → skeleton`）。需要共享的契约与工具只能放在本包。本包**不得依赖任何具体 entity**。

## 目录

| 路径 | 内容 |
|---|---|
| `types/` | `BaseEntity` / `XYZ`、`EntityInfoSource` / `EntityPanelInfo`（编辑列表与存档的统一实体源）、`createEmitter` 事件发射器、`health`（生命值夹取） |
| `ui/` | `PanelContext`（实体编辑面板上下文） |
| `render/index.ts` | 线框 `createWireframe` / `makeEdgeLines` / `cleanupWireframe` |
| `render/mesh_builder.ts` | 程序化几何 / 材质构建器（角色武器护甲与交互物共用，统一登记并释放） |
| `physics/` | 非重叠定位 `findNonOverlappingY` |
| `validation.ts` | 刚体通用 zod schema |
| `destruction/` | 可破坏实体共用：`FragmentData`、`FragmentSink`（碎片接收端接口）、`geometry/voronoi_fracture.ts`（Voronoi 断裂） |

## 约定

- **可破坏联动经接口注入**：`box` 碎裂时只依赖 `FragmentSink.add(...)`；`fragment` 的 `FragmentEntityContext extends FragmentSink` 实现它，由 `main.ts` / `modes/` 注入。`box` 与 `fragment` 因此不再互相引用（原先的循环已消除）。
- **跨 entity 组合测试** 放 `src/test_integration/`（如角色 × 升降梯），不放进任何 entity 包。
- 新增跨 entity 共用类型 / 工具时先放这里；仅一个 entity 使用的内容不要上提。
