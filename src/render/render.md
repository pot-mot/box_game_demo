# 渲染（`render/`）

Three.js 共享渲染基础设施：画布视口同步、世界光照与阴影、离屏水面折射、切面几何放样及共享材质/纹理库。

## 约定

- **跨模式复用**：`createRenderHost` 惰性创建页面主渲染器。退出模式时仅移除画布，释放本次相机监听、阴影与折射目标，清理渲染列表。网格共享几何和材质，原点与变换按场景更新。模板材质保留特效和水面程序。Three r185 会在最后一个材质释放后删除内建程序，宿主在换场前为这些程序各保留一次引用；升级 Three 时检查 `cacheKey`、`usedTimes` 及上下文恢复行为。页面真正卸载时释放宿主，浏览器往返缓存保留。
- **画布与视口**：`setup.ts` 的 `bindViewport` 在初始化和窗口缩放时同步相机宽高比与投影矩阵。仅宿主设置共享画布尺寸（块级布局以免基线留白），宿主与展示舞台各自用 `AbortSignal` 释放监听；`WebGLRenderer` 启用 `powerPreference: 'high-performance'`。
- **特效程序预编译**：`effect_programs.ts` 在目标绑定、灯光就绪后为刀光、蓄力、冲击、吐息、投射物与燃烧粒子提交编译。按主画面 / 水面折射及有无雾分别缓存，展示舞台复用宿主程序。切换顶点属性、透明方式或材质类型时同步检查预编译覆盖；上下文恢复后重新准备，页面卸载时释放引用。
- **光照与点光源池（`lighting.ts`）**：晴日暖阳 / 阴天柔光 / 戏剧光影共享半球光与方向光，按渲染器保存当前选择，退出舞台时释放方向光阴影。跟随视线的正交阴影视区按纹素对齐，折射与主画面复用同帧阴影，透明网格用 `ShadowMaterial` 接收落影。场景预分配 `LOCAL_LIGHT_LIMIT`（见 `constants.ts`，当前 `10`）盏无阴影点光，按光强与相机距离选取发光体；嵌套发光体仅在首次解析或矩阵标脏时调用 `getWorldPosition`，其余帧直读 `matrixWorld` 平移分量。对象离场时调用 `removeSceneGlow`，禁止帧内增删灯光。
- **无限网格**：使用运行时位置计算格线，仅中心轴使用世界偏移，避免浮动原点换区后在新原点重复出现坐标轴。
- **水面折射与实时波浪（`refraction_pass.ts`、`water_wave_sim.ts`）**：按视锥检测是否存在可见水面网格，无可见水面时跳过折射 Pass 与波动模拟退化为单 Pass；存在时离屏 RT 按 `REFRACTION_RESOLUTION_SCALE`（`0.5×`）缩放并挂载 `DepthTexture` 供水深吸收与岸边泡沫使用（0 额外渲染 Pass），`uViewportSize` 保持主绘图缓冲区像素尺寸。`water_wave_sim.ts` 使用 192² 半浮点乒乓 FBO 在玩家/相机周围 40m 窗口内求解 2D 波动方程（纹素对齐平移、边缘阻尼、WebGL2 不可用时安全退化）。
- **水下视口滤镜（`underwater_filter.ts`）**：以相机位置判断是否处于水体区域内；水下时在 WebGL 渲染管线内叠绘全屏透明 Quad（永远位于全部 UI 面板之下，无 DOM / `backdrop-filter` 开销），并在 `renderFrame` 期间临时挂载 `UNDERWATER_FOG`，不污染 `liveStream` 的地形剔除雾状态。
- **切面几何放样（`faceted_geometry.ts`）**：以八边截面放样，只封首尾，在边缘拆分顶点独立映射纹理，保留六面材质槽和正面脸部 UV（部件轮廓与灯光参数见 `constants.ts`）。人形与精灵共用极简短眼线与唇线，使用带肤色的 sRGB 贴图且材质不再二次乘色。兽人下颌采用独立宽颚截面并加宽颈部；盔顶独立截面与切角避免穿模；精灵躯干共用截面定义并调整肩带宽度。
- **材质与纹理库**：
  - 基础表面材质库 `materials/`（`getSurfaceMaterial` / `getSurfaceMaterials`）与 `texture.ts` 的 `gridMaskTexture()` 为**共享单例**（`SURFACE_MATERIAL_IDS` 顺序即体素索引，新增须末尾追加）。
  - 表面材质工厂 `surfaceMaterial.ts`（`createSurfaceGridMaterial` / `updateSurfaceMap` / `updateSurfaceBurn`）：使用与建筑体素相同的 `MeshStandardMaterial`，网格线烘焙进纹理，燃烧经 `onBeforeCompile` 注入形变与火焰着色；箱子与碎片共用。
  - 角色统一材质库 `character_materials.ts`：`createCharacterMaterial(id, color?, options?)` **逐实例**创建（避免受击闪红 / 无敌半透明串色），底层程序纹理 `getCharacterMaterialTexture(kind, neutral?)` 为**共享只读单例**（`neutral: true` 生成无彩色花纹避免换色偏移）；材质默认 `flatShading`，无 2D 上下文时安全回退无纹理。测试清理使用 `disposeCharacterMaterialTextures()`。
- **跨模块共用颜色**集中于 `constants.ts`；帧内逻辑避免无谓分配，更新路径禁止创建 DOM。

## 陷阱

- **共享材质/纹理单例禁止 `dispose`**（`getSurfaceMaterials`、`getSurfaceMaterial`、`getCharacterMaterialTexture`、`gridMaskTexture`），仅释放各自几何；`createCharacterMaterial` 产出的逐实例材质由 `mesh_builder` 释放。
- `raycaster.intersectObjects(meshes, false)` 必须传 `false` 禁止递归（Three.js r185 默认 `true`），否则会误命中 `LineSegments` 子对象。
- `Mesh` 是运行时值（`new Mesh(...)`），须用 `import {Mesh}` 而非 `import type {Mesh}`。
- `CanvasTexture` 必须 `trackTexture` 登记，材质必须 `trackMaterial` 登记，防止显存泄漏。

## 关联

- [building_generator.md](../entity/building_generator/building_generator.md) — 体素材质索引与动态火光
- [area.md](../entity/area/area.md) — 水面折射双 Pass 调用方
- [box.md](../entity/box/box.md) — `surfaceMaterial.ts` 与碎裂外观延续
- [common.md](../entity/common/common.md) — `createMeshBuilder('faceted')`
