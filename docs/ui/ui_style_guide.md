# UI 风格设计规范

全项目（启动屏 / 编辑 / 游玩 / 展示 / 骨骼动画及全部面板、HUD 覆盖层）统一的日式西幻视觉语言唯一真相源。CSS 组织与落地规则见 [`css_style_guide.md`](css_style_guide.md)。

## 约定

- **风格定位**：黑暗幻想基调（暖黑底色、血红与余烬橙强调、旧金与锈铁金属感、羊皮纸枯黄文字，辅以蓝/紫语义色）。**装饰克制**：只用描边、阴影、渐变表达质感；可读性高于氛围。
- **设计令牌（唯一定义处：[`src/assets/theme.css`](../../src/assets/theme.css) `:root`）**：禁止硬编码颜色、字体栈、字号、间距、圆角、阴影或过渡时间，一律引用 `--dc-*` 令牌：
  - 底色：`--dc-bg-0..3`、`--dc-overlay`。
  - 边框与锈：`--dc-border`、`--dc-border-strong`、`--dc-hairline`、`--dc-rust`。
  - 强调色：`--dc-red` / `--dc-red-bright`、`--dc-orange` / `--dc-orange-bright`、`--dc-gold` / `--dc-gold-bright`、`--dc-blue`、`--dc-purple`。
  - 文字与语义：`--dc-text`、`--dc-text-dim`、`--dc-text-mute`、`--dc-text-disabled`、`--dc-success`、`--dc-warning`、`--dc-danger`、`--dc-info`。
  - 排版：`--dc-font-display`（标题 / 面板名 / 大数值）、`--dc-font-body`（正文 / 按钮 / 标签）、`--dc-font-mono`（仅数值与机器数据）；字号阶 `--dc-fs-10..28`（默认 `13px`）。
  - 间距与形态：4px 基准网格 `--dc-space-1..6`；圆角 `--dc-radius-sm` / `--dc-radius` / `--dc-radius-lg`；阴影与过渡 `--dc-shadow-panel` / `--dc-shadow-soft` / `--dc-inset` / `--dc-glow-ember` / `--dc-transition`（`140ms ease`）。
- **表面与组件形态**（通用类位于 `src/assets/components.css`，用法见 `css_style_guide.md`）：
  - 面板 `.dc-panel`：`--dc-bg-2` 半透明底 + 1px `--dc-border` 外描边 + inset `--dc-hairline` 金细线 + `--dc-inset` 内阴影。
  - 按钮 `.dc-btn` 及其变体（`--primary` / `--danger` / `--ghost` / `--active` / `--lg`）、输入 `.dc-input` / `.dc-select`、只读提示 `.dc-hint`、只读公式 `.dc-formula`（与输入同字号、正文色）、勾选 `.dc-check`、徽章 `.dc-badge`（`--info` / `--warn` / `--danger`）、列表行 `.dc-row`、进度条 `.dc-bar` / `.dc-bar__fill`、标题 `.dc-panel__title`；全局 `:focus-visible` 用 `--dc-gold` 2px 描边。
- **SVG 图标系统**：统一经 `src/ui/icons/sprite.ts` 的 `<symbol id="dc-icon-*">` 定义，Vue 组件经 `src/ui/icons/Icon.vue`、非 Vue 经 `src/ui/icons/icon.ts` 的 `createIcon` 引用（完整清单见 `sprite.ts` 的 `ICON_NAMES`）。规格为 `viewBox="0 0 24 24"`、`fill="none"`、`stroke="currentColor"`、`stroke-width="1.5"`，尺寸令牌 `--dc-icon-sm` / `--dc-icon` / `--dc-icon-lg`。新增图标须在 `sprite.ts` 注册，禁止内联 SVG 或 Unicode / emoji 图标。
- **滚动条**：全局配色只在 `theme.css` 定义；所有功能滚动容器必须使用 `.dc-scroll`（`scrollbar-gutter: stable`）。
- **HUD 与动效**：血条 / 耐力 / 蓄力条沿用 `.dc-bar` 与语义色，锁定标记使用 `--dc-gold`，伤害/状态数字用等宽字体。过渡仅作用于 `background / border-color / color / box-shadow / opacity`；脉冲/闪烁仅用于关键状态（频率 ≤ 1Hz）。
- **文案与本地化**：所有面向玩家文案及图标 `title` / `aria-label` 禁止硬编码，一律走 `src/i18n/`（见 [`../i18n.md`](../i18n.md)）。

## 陷阱

- 禁止噪点纹理、四角括号、暗角遮罩、图片贴图背景、大幅位移/旋转/弹跳动画。
- 禁止使用 `overflow: hidden` 变相裁切需要滚动的内容。
- 禁止模块自带配色或硬编码颜色/字体/圆角/间距。
- 禁止删除或重命名存量 UI 的 `id`、语义类名、`data-*` 属性与 i18n 文案（单测依赖）。

## 关联

- [css_style_guide.md](css_style_guide.md) — CSS 分层、命名与维护规则
- [i18n.md](../i18n.md) — 国际化与实时重译
- [ui.md](../../src/ui/ui.md) — UI 目录与 Vue 挂载桥接
