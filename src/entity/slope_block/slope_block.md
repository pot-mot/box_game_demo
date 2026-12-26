# 预制斜面块（`entity/slope_block/`）

静态预制体：整数边长的直角三角柱（横向沿局部 X 或竖向沿局部 Z 起坡），实体位置为**低角原点**，高度为 `size`，横向宽度为 `width`，沿起坡轴的水平长度为 `size × runRatio`。

## 约定

- 配置见 `validation.ts` 的 `SlopeBlockConfigSchema`：`size`（整数 `1..SLOPE_BLOCK_MAX_SIZE`）、`width`（同范围，旧档缺失或非法时取高度）、`runRatio`（可选，1 / 2 / 3，缺失或非法按 1 处理）、`axis`（`'x'` / `'z'`）、`material`（`render/materials/` 共享表面材质单例）。
- 固定刚体，碰撞体为与渲染几何同源的 trimesh，碰撞类别 `building`（默认组 / 碎片组碰撞）。
- 编辑模式按整数格点对齐生成，面板应用重建几何与碰撞体并同步位置 / `yawQuarter`；存档类型 `slope_block`（`config` / `position` / `quaternion` / 可选 `owner`），旧档无此实体安全加载，非法配置由 zod 回退默认。

## 陷阱

- **低角原点**：实体位置是三角柱最低角而非几何中心，放置高度按目标面计算。
- **单面渲染**：以三角柱内部的重心校正各面绕序。包围盒中心恰好落在斜面上，用它判断朝向会导致 Z 向坡面从上方看被剔除。
- **视觉/物理同源**：修改几何必须同步 `render/index.ts` 的 `buildSlopeBlockGeometry` 与 `buildSlopeBlockTrimesh`，禁止两套顶点。
- **共享材质禁止 `dispose`**：只释放本实体几何，不释放 `getSurfaceMaterial(...)`。
- `axis` 仅决定局部起坡方向；任意水平朝向通过实体 `yawQuarter` / 面板偏航表达。

## 关联

- [building_generator.md](../building_generator/building_generator.md) — 复合建筑坡道与 `building` 碰撞类别
- [render.md](../../render/render.md) — 表面材质库
