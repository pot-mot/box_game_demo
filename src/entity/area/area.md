# 区域（`entity/area/`）

单一实体类型 `area`：组合**体积几何** + **视觉材质** + **可选物理场**，视觉与物理完全解耦。

## 约定

- **配置驱动**（`validation.ts` 的 `AreaConfigSchema` / `types/index.ts` 的 `AreaConfig`）：
  - `shape`：`box` / `sphere` / `cylinder`（柱轴向 = 局部 `+Y`）。
  - `material`：`AREA_MATERIAL_IDS`（`water` / `air` / `force_field`），与物理无关，可动态切换。
  - `fields`：存在键即启用——`float`（浮力 + 阻尼）/ `wind`（拖拽向目标流速）/ `gravity`（仅补 `区域重力 − 全局重力` 差值），可任意叠加（浮力只写 `flowBlend` 不覆盖 `flow`，风场写 `flow`）。
  - 列表徽章由 `constants.ts` 的 `badgeOf(fields)` 生成（无场回退 `A`）。
- **无物理刚体**：区域不参与碰撞世界，变换由 `Area.transform` 维护。每帧 `preSync`（step 之后）对 `areas × physicsEnv.getAllBodies()` 求重叠（`physics/overlap.ts`：盒精确闭式；球 / 柱 Gauss–Legendre 数值积分）并施加瞬态力（依赖 `clearAllForces`）。
- **角色环境通道**：角色状态机每帧用 `setLinvel` 覆写水平速度，普通 `addForce` 水平分量会被抹掉。场模块通过 `PhysicsEnv.getEnvironment(body)`（见 `src/physics/environment.ts`）对角色写入 `env`、对普通刚体调用 `addForce`。时序：`main.ts` 在 `preSync` 前调 `characterSystem.clearEnvironments()` → 区域写入 → `characterSystem.update` 在状态机之后由 `applyEnvironment` 叠加。
- **渲染与折射**：`water` 使用三层非整数比旋转卷动的程序化无缝法线贴图（`water_normal_map.ts`，共享只读单例，随 `fields.wind` 驱动流速）、实时 2D 波动方程 FBO（所有动态刚体按重叠体积与速度注入扰动，经 `drainWaveImpulses` 传递）以及复用半分辨率折射 `DepthTexture` 的水深吸收、水下折射过滤与克制岸边白沫；仅 `material === 'water'` 进入折射双 Pass（`AreaEntityContext.getRefractionMeshes()`）；`sampleWaterSubmersion(x, y, z)` 供相机判定是否启用水下视口滤镜；`air` / `force_field` 共用菲涅尔 + 流动条纹半透明材质。
- **浮动原点**：换原点时同步平移区域变换与网格；法线卷动与波动 FBO 使用世界坐标（`shiftOrigin` 同步更新水体偏移缓存），折射保持屏幕空间。

## 陷阱

- 区域无碰撞体；碰撞类别 `area` 仅服务 AI 导航排除与子弹穿透。新增触发类语义需另配 sensor 并标注 `categoryCollisionGroups(..., 'area')`。
- `overlap.ts` 与各场模块逐帧调用，必须复用模块级临时向量 / 四元数，禁止帧内分配。
- 切换材质 / 几何必须经 `updateAreaGeometry` / `updateAreaMaterial` 重建并释放旧资源，同时重建选中线框。
- 存档仅接受 `area` 单一类型；旧档中未知区域子类型由校验层逐元素跳过（见 [save_load.md](../../save_load/save_load.md)）。

## 关联

- [render.md](../../render/render.md) — 水面折射双 Pass
- [physics.md](../../physics/physics.md) — 瞬态施力与清力
- [save_load.md](../../save_load/save_load.md) — 存档与旧类型跳过
