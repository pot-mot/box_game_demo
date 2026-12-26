# 箱子（`entity/box/`）

单一实体类型 `box`：配置驱动的可组合特性刚体（`destructible` / `burning` / `magnet` / `elastic`），各特性持有独立生命值。

## 约定

- **配置与预设**：结构见 `validation.ts` 的 `BoxConfigSchema` 与 `types/index.ts` 的 `BoxConfig`。特性键存在即启用：`destructible`（`maxHealth` / `fragmentCount`）、`burning`（`maxHealth`）、`magnet`（`attractionRadius` / `attractionStrength`）、`elastic`（`stiffness` / `dampingRatio` / `maxDeformFraction`）。预设表见 `presets.ts` 的 `BOX_PRESETS`，中立预设标识位于 `src/types/boxPreset.ts`（避免 `inventory/`、`character/` 反向依赖实体层）。列表徽章见 `constants.ts` 的 `badgeOf(traits)`。
- **材质与阴影**：`config.material` 取自 `SURFACE_MATERIAL_IDS`（默认 `DEFAULT_BOX_MATERIAL = 'rock'`）。渲染复用 [`src/render/surfaceMaterial.ts`](../../render/surfaceMaterial.ts) 的 `MeshStandardMaterial`（网格线烘焙进纹理，燃烧通过 `onBeforeCompile` 注入顶点形变与火焰着色）。箱体与碎片投射并接收阴影，边线与燃烧粒子不投影。燃烧特性挂载时登记火光，移除特性或销毁箱体时撤销。
- **受力方向驱动碎裂**：`physics/traits/destructible.ts` 的 `buildFragments` 根据碰撞历史（接触点 + 局部力法线 + 相对速度）生成 Voronoi 种子；碎片沿用原箱 `config.material`。碎片几何展开为非索引后**逐面**生成 UV（与原箱面共面的轴对齐三角面沿用 `scaleBoxUVs` 约定，倾斜裂面在自身平面建立正交基等距投影）。
- **解耦依赖**：`setupBoxes(scene, shared, deps)` 通过 `BoxSetupDeps = {fragmentCtx, velocitySnapshots, physicsEnv}` 注入碎片接收端（`common/destruction` 的 `FragmentSink`）、撞击前速度快照与刚体遍历接口，不直接引用 `fragment` 包。

## 陷阱

- 修改箱子高度尺寸后必须同步调整 `body.translation()` 与 `mesh.position`，防止底部钻入地面被物理引擎弹飞。
- 纹理单例（`src/render/texture.ts` 的 `gridMaskTexture()`）与共享表面材质禁止 `dispose`。
- 独立持世界的调用方（如展示模式）装配 `setupBoxes` 前须先创建 `BoxSetupDeps` 并注册 `physicsEnv.bodyProviders`，且经 `physics/fixed_step.ts` 的运行器推进。
- 碎片 UV 必须逐面判定，不得用逐顶点法线（会被相邻异向面污染导致交界处纹理拉伸）。

## 关联

- [common.md](../common/common.md) — `FragmentSink` 与 Voronoi 断裂
- [render.md](../../render/render.md) — `surfaceMaterial.ts` 与动态火光
- [physics.md](../../physics/physics.md) — 固定步进器与清力
