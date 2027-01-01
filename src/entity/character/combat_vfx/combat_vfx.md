# 角色战斗特效

角色调试线框的底层同步原语与受击 / 翻滚无敌材质表面效果（`src/entity/character/combat_vfx/`）。

## 约定

- `hitbox_debug.ts` 提供角色调试线框的底层几何、材质与矩阵同步原语；模式侧统一经 [`../render/debug_view.ts`](../render/debug_view.ts) 的 `createCharacterDebugView` 调用，禁止复制线框创建与同步逻辑。视线调试仅保留水平范围圆与两条边界，关闭时同步隐藏。
- 角色材质表面效果（受击闪红 / 翻滚无敌半透明白）统一经 `material_effects.ts` 处理：惰性快照 → 按优先级覆写 → 全部结束统一还原。闪红优先于闪白，外观创建和换装后经 `prepareFlashMaterials` 为普通不透明材质关闭混合并保持双面单次绘制。无敌期间切换透明队列与正常混合，复用原着色器，不置 `needsUpdate`。

## 陷阱

- 禁止在其它模块直接改写角色模型材质颜色或透明度，或另建材质快照还原逻辑。

## 关联

- 角色调试视图封装：[`src/entity/character/render/render.md`](../render/render.md)
