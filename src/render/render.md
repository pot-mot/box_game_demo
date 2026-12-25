# 渲染（render/）模块约定

无限网格使用运行时位置计算格线，仅中心轴使用世界偏移，避免跨区时在新原点重复出现坐标轴。

世界光照由 `lighting.ts` 统一创建。晴日暖阳、阴天柔光、戏剧光影共享半球光和方向光，按渲染器保存当前选择，结束舞台时释放方向光阴影。跟随视线的正交阴影视区按纹素对齐，折射和主画面复用同帧阴影，透明网格用 ShadowMaterial 接收落影。场景预分配四盏无阴影点光，按光强与相机距离选取直接挂在场景下的发光体。对象离场时调用 `removeSceneGlow`，不在帧内增删灯光。地形使用双面标准材质。

`faceted_geometry.ts` 以八边截面放样，只封首尾，在边缘拆分顶点以独立映射纹理，保留六面材质槽和正面脸部 UV。人形与精灵共用极简短眼线与唇线，使用带肤色的 sRGB 贴图，材质不再二次乘色。兽人下颌使用独立的宽颚截面，颈部同步加宽加厚。盔顶有独立的截面和切角，避免前额与后脑穿出。精灵躯干与普通躯干共用截面定义，单独调整肩带宽度。部件轮廓和灯光参数见 `constants.ts`。

## 约定

- `setup.ts` 的 `bindViewport` 在初始化和窗口缩放时同步相机宽高比与投影矩阵。只有宿主设置共享画布的尺寸，画布使用块级布局以免基线留白。宿主及展示舞台各自用 `AbortSignal` 释放监听；`WebGLRenderer` 启用 `powerPreference: 'high-performance'`。
- `refraction_pass.ts` 按视锥检测是否存在可见水面网格：无水面或全部在视锥外时直接跳过折射 Pass 退化为单 Pass；存在可见水面时，离屏折射 RT 按 `REFRACTION_RESOLUTION_SCALE`（默认 `0.5×`）缩放，而 `uViewportSize` 仍保持主绘图缓冲区像素尺寸以匹配 `gl_FragCoord.xy`。
- `lighting.ts` 的嵌套发光体在首次解析或矩阵标脏时调用 `getWorldPosition`，其余帧直接读取 `matrixWorld` 平移分量，减少静态火把/火盆父链遍历开销。

- 基础表面材质库 `materials/`（`getSurfaceMaterial` / `getSurfaceMaterials`）为共享材质单例；纹理单例 `gridMaskTexture()`（`texture.ts`）所有箱子共享。
- **角色统一材质库** `character_materials.ts`：一套命名材质同时服务生物解剖（`fur` / `mane` / `hide` / `scale` / `belly` / `membrane` / `claw` / `tooth` / `horn` / `hoof` / `eye` / `nose`）与硬表面装备（`metal` / `dark_metal` / `gold` / `leather` / `cloth` / `wood` / `bone` / `gem` / `glass` / `skin` / `hair`）。`createCharacterMaterial(id, color?, options?)` **逐实例**创建（受击闪红 / 无敌半透明会原地改写 color / emissive / opacity，共享单例会串色）；底层程序纹理 `getCharacterMaterialTexture(kind, neutral?)` 为**共享单例**（只读，不随实例释放），测试用 `disposeCharacterMaterialTextures()` 清理。`neutral: true` / `{neutralPattern: true}` 生成无彩色花纹（白色基准），供换色材质保留鳞片 / 毛发细节而不把底图色相乘导致色相偏移。材质默认 `flatShading`（低多面体棱面）。无 2D 上下文（happy-dom）时安全回退为无纹理。
- 表面材质工厂 `surfaceMaterial.ts`（`createSurfaceGridMaterial` / `updateSurfaceMap` / `updateSurfaceBurn`）：使用与建筑体素相同的 `MeshStandardMaterial`（同一光照管线），网格线烘焙进纹理（`getSurfaceGridTexture`），燃烧通过 `onBeforeCompile` 注入「顶点形变 + 火焰着色」。箱子与碎片共用，保证碎裂前后外观一致。`SURFACE_GRID_COLOR` / `SURFACE_EDGE_COLOR` 定义在 `constants.ts`。
- 跨模块共用颜色集中在 `constants.ts`。
- 纹理、材质、几何体按需单例复用；帧内逻辑避免无谓分配，更新路径中禁止创建 DOM。

## 陷阱

- **共享材质单例不得 `dispose`**（如 `getSurfaceMaterials` / `getSurfaceMaterial` / `getCharacterMaterialTexture`），只释放各自几何；`createCharacterMaterial` 产出的**逐实例**材质由模型（`mesh_builder`）负责释放。
- `raycaster.intersectObjects(meshes, false)` 必须传 `false` 禁止递归，否则会检测到 `LineSegments` 子对象而非 Mesh（Three.js r185 默认 `recursive = true`）。
- `Mesh` 是运行时值（`new Mesh(...)`），必须用 `import {Mesh}` 而非 `import type {Mesh}`。
- CanvasTexture 必须 `trackTexture` 登记，材质必须 `trackMaterial` 登记，否则泄漏。
