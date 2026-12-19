# CSS 编码指南

> 目标：统一本项目的样式组织方式、命名与落地流程，使 UI 可维护、可复用、与主题联动。视觉目标见 [`ui_style_guide.md`](ui_style_guide.md)。
> 适用范围：`src/assets/*.css` 与所有 `.vue` 单文件组件的 `<style scoped>` 样式。

## 1. 架构总览

项目 HTML UI 基于 Vue 3 SFC 构建，样式按职责分四层：

1. **全局基础层** — `src/assets/style.css`（reset：`margin/padding/box-sizing`、`html/body/#app` 尺寸）。
2. **主题层** — `src/assets/theme.css`：`:root` 设计令牌 → 基础元素样式 → 全局滚动条 → 布局与语义工具类（`.dc-scroll`、`.dc-overlay`、`.dc-mono`、`.dc-text-*` 等）。由 `main.ts` 导入（紧随 `style.css`）。
3. **通用基础组件层** — `src/assets/components.css`：跨模块复用的 `.dc-*` 控件类（`.dc-panel`、`.dc-btn*`、`.dc-input`、`.dc-select`、`.dc-check`、`.dc-badge*`、`.dc-bar*`、`.dc-icon*`、`.dc-list*`）。由 `main.ts` 紧随 `theme.css` 导入。
4. **组件私有样式层** — 各 `.vue` SFC 的 `<style scoped>`：承载单一组件/面板的定位、尺寸、局部布局与私有前缀样式（`.sch-*`、`.bp-*` 等）。

原则：**基础控件样式复用 `components.css` 的 `.dc-*` 类，布局/定位等私有样式下放到各 SFC `<style scoped>`**；内联 `:style` 只保留真正随运行时数据变化的动态绑定（如进度条宽度、坐标定位、动态颜色）。

## 2. 文件组织

```
src/
├── assets/
│   ├── style.css       # reset（保持精简）
│   ├── theme.css       # 令牌 + 基础元素 + 滚动条 + 语义/布局工具类
│   └── components.css  # 通用 .dc-* 基础组件类
├── i18n/
│   └── vue.ts          # useI18n() 响应式语言组合函数
├── ui/
│   ├── mount.ts        # mountVue() 统一挂载/卸载桥接
│   ├── icons/
│   │   ├── sprite.ts   # <symbol> 定义 + installIconSprite()
│   │   └── Icon.vue    # SVG 图标组件
│   └── components/     # 复合结构组件（EntityPanelShell / Section / NumberField / ActionRow / MessageDialog）
```

- 颜色、字体、间距、圆角、阴影、过渡**只能**定义在 `theme.css` 的 `:root`。
- 组件私有样式统一写在对应 `.vue` 的 `<style scoped>` 中，**禁止**使用无 `scoped` 的全局 `<style>`（避免样式泄漏）。

## 3. 命名约定

- **令牌**：`--dc-<类别>-<语义>[-<状态>]`，如 `--dc-bg-2`、`--dc-border-strong`、`--dc-red-bright`、`--dc-fs-13`、`--dc-space-3`。
- **通用组件类**：`dc-` 前缀 + BEM 风格 —— `dc-panel`、`dc-panel__title`、`dc-btn`、`dc-btn--primary`、`dc-row`、`dc-bar__fill`。
- **状态类**：优先属性/伪类（`:disabled`、`:hover`、`:focus-visible`）；需要响应式切换时用 `is-active`、`is-selected`、`is-capturing` 等。
- **面板局部前缀**：沿用既有语义前缀（`.sch-*`、`.bp-*`、`#bone-timeline` 等），**不得改名或删除**（见第 7 节）。

## 4. 令牌（`theme.css` 的 `:root`）

完整色板 / 字体 / 间距 / 效果令牌见 [`ui_style_guide.md`](ui_style_guide.md) 第 2–4 节，此处不重复。约定：

- 组件样式**一律引用令牌**，不允许字面量颜色、字体栈、圆角值。
- 半透明浮层用 `color-mix()` 或 `rgba` 派生自令牌底色的写法，需在注释中说明来源。
- 令牌是唯一真相源：改主题只改 `:root`。

## 5. 通用组件类（`components.css` & `theme.css`）

| 类 | 所在文件 | 说明 |
|----|----------|------|
| `.dc-panel` / `.dc-panel__title` | `components.css` | 标准面板容器 / 标题 |
| `.dc-section` / `.dc-divider` | `components.css` | 区块（带上分隔）/ 分割线 |
| `.dc-row` / `.dc-label` / `.dc-hint` / `.dc-formula` | `components.css` | 表单行 / 标签 / 辅助说明 / 只读公式 |
| `.dc-btn` + `--primary` `--danger` `--ghost` `--active` `--lg` | `components.css` | 按钮及变体 |
| `.dc-icon-btn` | `components.css` | 纯图标按钮 |
| `.dc-input` / `.dc-select` / `.dc-check` | `components.css` | 表单控件 |
| `.dc-badge` + `--info` `--warn` `--danger` | `components.css` | 状态徽章 |
| `.dc-list` / `.dc-list-info` / `.dc-list-del` / `.dc-list-empty` | `components.css` | 通用列表结构 |
| `.dc-bar` / `.dc-bar__fill` | `components.css` | 进度条 |
| `.dc-icon` + `--sm` `--lg` | `components.css` | SVG 图标基类（继承 `currentColor`） |
| `.dc-scroll` / `.dc-overlay*` / `.dc-title` / `.dc-mono` / `.dc-dim` / `.dc-mute` / `.dc-text-*` | `theme.css` | 滚动容器 / 遮罩 / 排版与语义工具类 |

局部样式可在根元素**叠加**通用类（`<div class="dc-panel sch-panel">`），并在 `<style scoped>` 中只写差异部分（位置、宽度等），不重复抄写 `.dc-panel` 背景与边框。

## 6. 选择器与优先级

- 避免 `!important`；确需时须注释原因。
- 禁止在 `<style scoped>` 中滥用 `:deep()` 穿透覆盖子组件内部样式，应优先通过子组件 props / 变体类或单根组件 `class` 透传表达外观差异。
- 选择器保持扁平（1–2 层），不用深嵌套；不使用标签选择器做组件样式。
- 不依赖 DOM 顺序或相邻兄弟选择器表达业务状态。

## 7. 迁移与维护规则（硬约束）

修改存量 UI 时，必须保留既有 DOM 契约（单测依赖）：

- 所有 `id`（`#execute-panel`、`#character-panel`、`#settings-btn`、`#bone-timeline` …）；
- 所有语义类名（`.bp-*`、`.sch-*`、`.lock-point-*`、`[data-id]` …）与 `data-*` 属性；
- 所有文案（i18n 断言按文本匹配）。

## 8. 滚动条

- 全局规则（变量 + `scrollbar-width/color` + `::-webkit-scrollbar*`）只在 `theme.css` 定义一次。
- **功能滚动容器必须 `scrollbar-gutter: stable`**，统一用 `.dc-scroll`。
- 组件 `<style scoped>` 内不得重写 `::-webkit-scrollbar`。

## 9. 图标

- 统一 SVG，定义于 `src/ui/icons/sprite.ts`，在 Vue 中通过 `src/ui/icons/Icon.vue` 使用；禁止 Unicode / emoji 图标。
- 图标尺寸用 `--dc-icon*` 令牌；颜色继承 `currentColor`。
- 详见 [`ui_style_guide.md`](ui_style_guide.md) 第 7 节。

## 10. 性能

- 高频刷新的 HUD / 列表通过不可变快照 + `shallowRef` 变更比对驱动更新，避免无变化的帧触发 VDOM diff；
- 不在模板中写静态大段内联 `style="..."`（静态样式全部进 `<style scoped>`）；
- 过渡只作用于 GPU 友好属性（`background/color/border-color/box-shadow/opacity`）。
- 不新增图片/纹理背景资源（克制装饰，纯 CSS 表达）。

## 11. 禁止项

- 硬编码颜色 / 字体 / 圆角 / 间距（绕过令牌）。
- 无 `scoped` 的组件 `<style>` 块、以及 `.dc-*` 之外的全局类名污染。
- 用静态内联 `style=""` 承载布局/主题样式（应抽入 `<style scoped>` 或使用 `.dc-*` 类）。
- Unicode 图标。
- 深层嵌套、`!important`、`:deep()` 穿透覆盖子组件内部样式、标签选择器组件样式。
- 删除/重命名既有 `id`、语义类名、`data-*` 或文案。
