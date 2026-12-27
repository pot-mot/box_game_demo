# 地形（`entity/terrain/`）

基于高度数组生成的 Trimesh 地形实体，使用响应光照的双面标准材质，保留顶点着色与网格纹理，投射并接收阴影。

## 约定

- 面板的摩擦值写入地形碰撞体。角色脚下摩擦 ≤ 0.15 时采用冰面操向，≥ 0.7 时采用泥地速度。只调整摩擦时保留当前高度和已雕刻形状。

- `add` 接受可选的已保存高度矩阵：完整、有限且尺寸匹配时直接复制构建网格与 trimesh，不再执行生成器或重复抬升物体；缺失或不完整时按配置生成，未知生成器回退默认。
- 游玩远景按相机局部位置更新显示索引：远处保留周界全部采样、内部用扇面连接。碰撞体与高度矩阵始终保持全精度；退出游玩还原完整显示索引。
- 地形雕刻（`base/edit/sculpt.ts` + `base/ui/sculpt_panel.ts`）仅在选中地形并勾选「启用（滚轮雕刻）」时拦截滚轮，且**仅**关闭相机缩放、保留旋转与平移；切换选中自动关闭。

## 陷阱

- **heightfield 与 `FIX_INTERNAL_EDGES` 禁用**：该版本 Rapier wasm 下 heightfield 会崩溃，`FIX_INTERNAL_EDGES` 已损坏；地形一律使用 `RAPIER.ColliderDesc.trimesh`（详见 [physics.md](../../physics/physics.md)）。

## 关联

- [physics.md](../../physics/physics.md) — 物理世界与 trimesh 规范
- [control.md](../../modes/control/control.md) — 雕刻期间相机缩放门控
- [edit.md](../../modes/edit/edit.md) — 编辑模式地形属性与原点语义
