# CSS 编码指南

统一项目 HTML UI 的样式分层、命名与维护规则；视觉设计与令牌语义见 [`ui_style_guide.md`](ui_style_guide.md)。

## 约定

- **四层样式组织**：
  1. `src/assets/style.css` — 精简 reset（`margin/padding/box-sizing`、`html/body/#app`）。
  2. `src/assets/theme.css` — `:root` `--dc-*` 令牌、基础元素样式、全局滚动条、语义/布局工具类（`.dc-scroll`、`.dc-overlay*`、`.dc-title`、`.dc-mono`、`.dc-dim`、`.dc-mute`、`.dc-text-*`）。
  3. `src/assets/components.css` — 跨模块复用 `.dc-*` 控件类（`.dc-panel*`、`.dc-section`、`.dc-divider`、`.dc-row`、`.dc-label`、`.dc-hint`、`.dc-formula`、`.dc-btn*`、`.dc-icon-btn`、`.dc-input`、`.dc-select`、`.dc-check`、`.dc-badge*`、`.dc-list*`、`.dc-bar*`、`.dc-icon*`）。
  4. 各 `.vue` SFC 的 `<style scoped>` — 单一组件/面板的定位、尺寸、局部布局与私有前缀样式（`.sch-*`、`.bp-*` 等）。
- **命名约定**：
  - 令牌：`--dc-<类别>-<语义>[-<状态>]`；仅在 `theme.css` 的 `:root` 定义。
  - 通用类：`dc-` 前缀 + BEM 风格；状态类优先使用原生伪类，响应式态用 `is-active` / `is-selected` / `is-capturing`。
  - 局部类叠加通用类（如 `class="dc-panel sch-panel"`），`<style scoped>` 只写差异，不重复抄写背景/边框。
- **内联样式边界**：内联 `:style` 仅用于真正随运行时数据变化的动态绑定（如进度条宽度、坐标定位、动态颜色）；静态布局/主题样式一律写进 `<style scoped>` 或 `.dc-*` 类。
- **半透明浮层**：用 `color-mix()` 或由令牌底色派生的 `rgba`，并注释说明来源。
- **选择器和性能** 选择器保持 1–2 层扁平，过渡只作用于 `background / color / border-color / box-shadow / opacity`。高频面板和列表的状态更新遵循 [UI 模块约定](../../src/ui/ui.md)。
- **DOM 契约**：修改存量 UI 必须保留既有 `id`（如 `#execute-panel`、`#character-panel`、`#settings-btn`、`#bone-timeline`）、语义类名（`.bp-*`、`.sch-*`、`.lock-point-*`、`[data-id]` 等）、`data-*` 属性与 i18n 文案。
- **滚动条与图标**：全局滚动条仅在 `theme.css` 定义，滚动容器统一用 `.dc-scroll`（`scrollbar-gutter: stable`）；图标统一用 `src/ui/icons/Icon.vue`（定义于 `sprite.ts`）。

## 陷阱

- 禁止硬编码颜色 / 字体 / 圆角 / 间距（绕过 `--dc-*` 令牌）。
- 禁止无 `scoped` 的组件 `<style>` 块与 `.dc-*` 之外的全局类名污染。
- 禁止在 `<style scoped>` 内重写 `::-webkit-scrollbar`。
- 禁止滥用 `:deep()` 穿透覆盖子组件内部样式（优先 props / 变体类 / 单根 `class` 透传）、深层嵌套、标签选择器组件样式与无注释 `!important`。
- 禁止用静态内联 `style=""` 承载布局/主题样式，禁止 Unicode / emoji 图标，禁止新增图片/纹理背景资源。

## 关联

- [ui_style_guide.md](ui_style_guide.md) — 视觉设计与令牌定义
- [ui.md](../../src/ui/ui.md) — Vue 组件与挂载桥接
