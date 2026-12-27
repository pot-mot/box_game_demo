# UI（`ui/`）

基于 Vue 3 SFC 的跨模式公共界面层（侧栏、设置面板、实体列表、通用控件、SVG 图标与挂载桥接）。

## 约定

- 角色面板体力项分别引用领域层各动作的默认消耗，清空数值后按对应项回退。

- 设置中的镜头震动开关通过 `camera_shake.ts` 同步，默认开启。偏好使用 `box_demo_camera_shake`，存储不可用时保留会话内选择。

- **样式与文案规范**：遵循 [`docs/ui/ui_style_guide.md`](../../docs/ui/ui_style_guide.md) 与 [`docs/ui/css_style_guide.md`](../../docs/ui/css_style_guide.md)（三层样式组织、禁止硬编码令牌/颜色/字体/圆角/间距、功能滚动容器统一 `.dc-scroll`、图标统一 `src/ui/icons/Icon.vue`）。文案一律经 `src/i18n/vue.ts` 的 `useI18n()` 或 `src/i18n/index.ts` 的 `translate()` 取用。
- **DOM 契约**：修改存量 UI 必须保留既有 `id` / 语义类名 / `data-*` / i18n 文案（单测依赖）。箱庭子实体在元素列表中使用 `.dc-list-children` 缩进容器（归属关系来自 `OwnershipStore`）。
- **挂载桥接与组件**：`src/ui/mount.ts` 提供 `mountVue(Component, props?, container?)` 保持原有 `setupXxx` / `createXxx` / `showXxx` 签名。通用复合组件位于 `src/ui/components/`（`EntityPanelShell` / `Section` / `NumberField` / `ActionRow` / `InlineNotice` / `MessageDialog`）。
- **共享侧栏与浮层**：
  - `EntitySidebar.vue` 由编辑模式与「AI 与复杂地形」展示模式复用（显示控制、实体列表与生成参数共用 `PanelDisclosure.vue`）；折叠显示控制保留勾选，折叠列表保留选择并清除悬停。展示列表由宿主提供聚焦回调，编辑列表提供删除与属性面板回调。
  - `SettingsPanel.vue` 仅在宿主提供 `onLightingChange` 时显示场景光照选项（编辑与展示共用国际化选项），仅在提供保存回调时显示保存入口；提供原地返回主页回调时先卸载面板并移除文档点击监听再回调宿主。
  - 独立相机坐标、旋转和缩放读数面板（`CameraInfo.vue`）仅在骨骼动画编辑模式挂载。
- **动态刷新防覆盖**：实体属性面板经 `PanelContext.update` 逐帧刷新动态字段时，跳过当前聚焦或已被编辑但尚未 Apply 的输入框；`Apply` 或重新渲染后恢复。

## 响应式状态与业务交互

- 启动页用普通变量保存解析后的存档，仅用 `ref` 管理文件名、导入结果等展示状态。
- 高频面板可以直接读取共享对象。已有版本号或刷新信号时，用它驱动界面，避免重复代理整个业务对象。表单按需共享数据，需要取消、校验或延迟提交时再维护草稿。
- JSON 导出与缓存以序列化结果为准。使用 `structuredClone` 或 Worker 传输时，提交的数据及其嵌套成员必须可克隆。读取 `.value` 或浅拷贝外层不能保证嵌套代理已消除。

## 关联

- [ui_style_guide.md](../../docs/ui/ui_style_guide.md) — UI 视觉规范（唯一真相源）
- [css_style_guide.md](../../docs/ui/css_style_guide.md) — CSS 编码指南
- [i18n.md](../../docs/i18n.md) — 国际化与实时重译
