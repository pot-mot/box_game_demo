# 角色渲染与调试视图

角色拾取胶囊网格与统一调试线框视图（`src/entity/character/render/`）。

## 约定

- `index.ts`：碰撞体可视化胶囊（`createCharacterMesh` / `updateCharacterMesh`）与尺寸常量。
- `debug_view.ts`：`createCharacterDebugView(scene, model)` 统一创建并同步以下调试层：
  - 碰撞箱（复用模型 `colliderMeshes`，物理世界由 `render_sync.ts` 按真实 Rapier 变换反算局部变换，拾取胶囊透明以免重复）；
  - 攻击箱（当前武器 / 副手武器攻击箱与远程弹丸预览）；
  - 受击箱（受击子块，缺失时回退身体盒）；
  - 攻击检测区（橙色近战检测箱 / 远程射程圆环）；
  - 视线范围（水平范围圆与 270° 边界，不绘制射线，仅开启时更新）。
- 模式侧只负责开关与传入帧数据（编辑模式由显示控制面板调用 `setDebugVisible`，展示模式经 `actor_debug.ts` 复用），禁止另建线框几何或复制同步逻辑。
- 攻击箱默认 50% 不透明；进入命中 / 释放阶段（`strike` / `release` / `spin`）调用 `setAttackActive(true)` 恢复 100%，结束后回到 50%。

## 陷阱

- 碰撞箱关闭时禁止设置 `entity.mesh.visible = false`：选中描边线框是 `mesh` 的子节点，隐藏会一并隐藏选中高亮；应调整胶囊材质透明度。
- 角色体形切换重建模型后必须调用 `CharacterDebugView.setModel(model)`。

## 关联

- 底层线框原语与表面效果：[`src/entity/character/combat_vfx/combat_vfx.md`](../combat_vfx/combat_vfx.md)
- 物理同步与调试聚焦：[`src/entity/character/physics/physics.md`](../physics/physics.md)
