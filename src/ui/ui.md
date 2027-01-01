# UI（`ui/`）

基于 Vue 3 SFC 的跨模式公共界面层（侧栏、设置面板、实体列表、通用控件、SVG 图标与挂载桥接）。

## 移动端视口

- [设计规范](../../docs/ui/ui_style_guide.md)规定根字号、粗指针控件尺寸与信息密度验收方法。[CSS 编码指南](../../docs/ui/css_style_guide.md)列出相对单位和像素例外。
- 编辑侧栏通过 `belowToolbar` 声明为工具栏留位。骨骼属性面板只测量时间轴实际高度，安全区和留白由样式计算。

- 场景画布全屏显示，只有主画布禁用浏览器默认触摸手势。面板保持原生滚动。根容器裁切旧帧，避免横竖屏切换时旧画布撑宽布局视口。
- `theme.css` 中的 `--dc-safe-*` 对应四边系统安全区，`--dc-edge-*` 在此基础上加常规边距。浮层按 `--dc-usable-width` 和 `--dc-usable-height` 限制尺寸，允许内部滚动。左上场景操作面板复用 `.dc-scene-controls`，小屏避开导航并保留转向区域。
- 验收包含窄竖屏、低横屏、非对称安全区及运行中旋转。确认主画布随视口更新，浮层可达，操作面板时镜头不动，移出并重新触摸画布可继续转向。

## 约定

- 角色面板体力项分别引用领域层各动作的默认消耗，清空数值后按对应项回退。

- 设置中的镜头震动开关通过 `camera_shake.ts` 同步，默认开启。偏好使用 `box_demo_camera_shake`，存储不可用时保留会话内选择。

- **样式与文案规范**：遵循 [`docs/ui/ui_style_guide.md`](../../docs/ui/ui_style_guide.md) 与 [`docs/ui/css_style_guide.md`](../../docs/ui/css_style_guide.md)（四层样式组织、禁止硬编码令牌/颜色/字体/圆角/间距、功能滚动容器统一 `.dc-scroll`、图标统一 `src/ui/icons/Icon.vue`）。文案一律经 `src/i18n/vue.ts` 的 `useI18n()` 或 `src/i18n/index.ts` 的 `translate()` 取用。
- **DOM 契约**：修改存量 UI 必须保留既有 `id` / 语义类名 / `data-*` / i18n 文案（单测依赖）。箱庭子实体在元素列表中使用 `.dc-list-children` 缩进容器（归属关系来自 `OwnershipStore`）。
- **统一挂载**：页面根组件同时提供 `RouterView` 和 `PanelOutlet`，动态面板通过 Teleport 继承根应用的注入上下文。外部容器归调用方所有，模式退出时统一卸载遗留面板。独立组件环境无出口时直接渲染虚拟节点，不创建应用。面板挂载后读取 DOM 应等待 `nextTick` 或使用模板引用。
- **挂载桥接与组件**：`src/ui/mount.ts` 提供 `mountVue(Component, props?, container?)` 保持原有 `setupXxx` / `createXxx` / `showXxx` 签名。通用复合组件位于 `src/ui/components/`（`EntityPanelShell` / `PanelCloseButton` / `Section` / `NumberField` / `ActionRow` / `InlineNotice` / `MessageDialog`）。
- **统一面板关闭机制**：`src/ui/escape_stack.ts` 维护全局 LIFO 关闭栈（后开先关），接入输入注册表的 `close_panel` 动作（默认 `Escape`，支持在操作设置中改绑；输入注册表未初始化时临时回退至 `Escape`）。`use_escape_close.ts` 绑定可见态自动入栈/出栈，`PanelCloseButton.vue` 统一右上角纯叉 SVG 关闭按钮。`EntityPanelShell`、`MapPanel`、`InventoryPanel`、`ContainerPanel`、`ItemDetail`、`MessageDialog` 与 `OperationsPanel` 均复用该机制；`entity_control_panel.ts` 监听 `dc-panel-close` 冒泡事件。
- **共享侧栏与浮层**：
  - `EntitySidebar.vue` 由编辑模式与「AI 与复杂地形」展示模式复用（显示控制、实体列表与生成参数共用 `PanelDisclosure.vue`）；折叠显示控制保留勾选，折叠列表保留选择并清除悬停。展示列表由宿主提供聚焦回调，编辑列表提供删除与属性面板回调。
  - `SettingsPanel.vue` 仅在宿主提供 `onLightingChange` 时显示场景光照选项（编辑与展示共用国际化选项），仅在提供保存回调时显示保存入口；提供原地返回主页回调时先卸载面板并移除文档点击监听再回调宿主。
  - 独立相机坐标、旋转和缩放读数面板（`CameraInfo.vue`）仅在骨骼动画编辑模式挂载。
- **动态刷新防覆盖**：实体属性面板经 `PanelContext.update` 逐帧刷新动态字段时，跳过当前聚焦或已被编辑但尚未 Apply 的输入框；`Apply` 或重新渲染后恢复。

## 响应式状态与业务交互

- 启动页选择模式后，`SceneLoading.vue` 以不透明模态层覆盖场景装配与首帧渲染，游玩时等待物理开始推进。加载失败时提供重新加载入口。
- 启动页用普通变量保存解析后的存档，仅用 `ref` 管理文件名、导入结果等展示状态。
- 高频面板可以直接读取共享对象。已有版本号或刷新信号时，用它驱动界面，避免重复代理整个业务对象。表单按需共享数据，需要取消、校验或延迟提交时再维护草稿。
- JSON 导出与缓存以序列化结果为准。使用 `structuredClone` 或 Worker 传输时，提交的数据及其嵌套成员必须可克隆。读取 `.value` 或浅拷贝外层不能保证嵌套代理已消除。

## 关联

- [ui_style_guide.md](../../docs/ui/ui_style_guide.md) — UI 视觉规范（唯一真相源）
- [css_style_guide.md](../../docs/ui/css_style_guide.md) — CSS 编码指南
- [i18n.md](../../docs/i18n.md) — 国际化与实时重译
