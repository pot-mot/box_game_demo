# UI（ui/）模块约定

设置面板仅在宿主提供 `onLightingChange` 时展示场景光照选项，编辑与展示模式使用同一组国际化选项。

## 约定

- 全部模式 / 面板 / HUD 遵循 `docs/ui/ui_style_guide.md` 与 `docs/ui/css_style_guide.md`；样式按**令牌/工具类（`src/assets/theme.css`）→ 通用基础类（`src/assets/components.css`）→ 组件私有样式（各 `.vue` 的 `<style scoped>`）**三层组织，禁止硬编码颜色 / 字体 / 圆角 / 间距。
- 功能滚动容器统一 `scrollbar-gutter:stable`（`.dc-scroll`）；装饰用 SVG 图标（`src/ui/icons/Icon.vue` / `src/ui/icons/sprite.ts`，禁止 Unicode/emoji 图标）。
- UI 文案禁止硬编码：Vue 组件一律经 `src/i18n/vue.ts` 的 `useI18n()` 取用，非 Vue 逻辑经 `src/i18n/index.ts` 的 `translate()` 取用。
- 迁移或修改存量 UI 必须保留既有 `id` / 语义类名 / `data-*` / i18n 文案（单测依赖）。
- 元素列表的箱庭子实体使用 `.dc-list-children` 缩进容器，不新增硬编码间距；归属关系来自 `OwnershipStore`。
- 实体属性面板经 `PanelContext.update` 逐帧刷新动态字段（坐标 / 朝向 / 当前生命 / 当前韧性 / 原点等）：仅跳过当前聚焦、或已被编辑但尚未 Apply 的输入框，避免覆盖用户输入；`Apply` 或重新渲染后恢复实时刷新。

## Vue 3 UI 组织

- 编辑和「AI 与复杂地形」展示复用 `EntitySidebar.vue`，统一显示控制与实体列表的排列、宽度和滚动。显示控制、实体列表与生成参数共用 `PanelDisclosure.vue`。折叠显示控制保留各项勾选，折叠列表保留当前选择并清除列表悬停。展示列表由宿主提供聚焦回调，编辑列表由宿主提供删除及属性面板回调。
- 独立相机坐标、旋转和缩放读数面板仅在骨骼动画编辑模式挂载。

- 设置面板提供原地返回主页回调时，先卸载面板并移除文档点击监听，再调用宿主回调。未提供回调时继续使用页面刷新。保存入口仅在提供保存回调时显示。

- **挂载桥接**：`src/ui/mount.ts` 提供 `mountVue(Component, props?, container?)`，对外保留原有 `setupXxx` / `createXxx` / `showXxx` 函数签名。
- **响应式 i18n**：`src/i18n/vue.ts` 提供 `useI18n()`，语言切换时自动重渲染。
- **通用组件**：`src/ui/icons/Icon.vue`（SVG sprite 图标）、`src/ui/components/`（`EntityPanelShell.vue`、`Section.vue`、`NumberField.vue`、`ActionRow.vue`、`InlineNotice.vue`、`MessageDialog.vue`）。
- **仿真状态隔离**：**禁止**将 `CharacterState` 或 Three / Rapier 对象传入 Vue `reactive()`；高频刷新面板使用轻量不可变快照 + `shallowRef` 变更比对，避免无变化帧触发重渲染。

## 文档

- `docs/ui/ui_style_guide.md` — UI 风格设计规范（唯一真理源）
- `docs/ui/css_style_guide.md` — CSS 编码指南
