# 地形（entity/terrain/）模块约定

地形使用响应光照的双面标准材质，保留顶点着色和网格纹理，投射并接收场景阴影。

## 约定

- `add` 接受可选的已保存高度矩阵。完整、有限且尺寸匹配时直接复制并构建网格和 trimesh，不再执行旧生成器或重复抬升物体。缺失或不完整时按配置生成，未知生成器回退到默认生成器。

- Trimesh 地形（高度数组生成）；地形雕刻只在选中地形并勾选「启用（滚轮雕刻）」后拦截滚轮，且**仅**关闭相机缩放、保留旋转 / 平移（`base/edit/sculpt.ts` + `ui/sculpt_panel.ts`）。

## 陷阱

- **heightfield 禁用**（该版本 wasm 直接崩溃）；地形一律用 `RAPIER.ColliderDesc.trimesh` 生成；`FIX_INTERNAL_EDGES` 已损坏，**禁止开启**（详见 `src/physics/physics.md`）。
