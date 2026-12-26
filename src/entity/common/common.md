# 跨实体共享层（`entity/common/`）

存放各 entity 包共享的契约与工具（不依赖任何具体 entity），避免实体包之间产生依赖（规则见根 `AGENTS.md` 架构规则 2）。

## 约定

- **共享内容分布**：`types/`（`BaseEntity`、`EntityInfoSource` / `EntityPanelInfo`、`createEmitter`、`health`）、`ui/`（`PanelContext`）、`render/index.ts`（线框创建与清理）、`render/mesh_builder.ts`（程序化几何 / 材质构建器）、`physics/`（`findNonOverlappingY`）、`validation.ts`（刚体通用 zod schema）、`destruction/`（`FragmentData`、`FragmentSink`、`geometry/voronoi_fracture.ts`）。
- **坡道尺寸**：`types/slope.ts` 供建筑生成器、斜面块和箱庭布局共享坡度取值与水平占地计算。
- **可破坏接口注入**：`box` 碎裂仅依赖 `FragmentSink.add(...)`，`fragment` 的 `FragmentEntityContext` 实现该接口，由 `main.ts` / `modes/` 注入。
- **切面几何复用**：角色使用 `createMeshBuilder('faceted')` 生成平面着色的切面网格；同一构建器内同尺寸同截面的几何复用，可见部件同时投射并接收阴影。默认构建器保留通用几何。
- **跨 entity 测试**：放于 `src/test_integration/`，不放进任何 entity 包。

## 陷阱

- 使用 `createMeshBuilder('faceted')` 时，改姿态或比例必须使用网格变换，禁止单独释放共享几何。
- 仅单个 entity 使用的内容不要上提到本包。

## 关联

- [box.md](../box/box.md) — `FragmentSink` 消费方
- [render.md](../../render/render.md) — `faceted_geometry.ts` 与材质库
