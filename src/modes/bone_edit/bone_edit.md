# 骨骼动画编辑模式（`modes/bone_edit/`）

独立于生产动作链路的轨道关键帧编辑器（启动屏第 4 入口）：上方 Three.js 视窗，下方时间轴 / 轨道面板，物理世界冻结。

## 约定

- 时间轴与武器选择控件经统一出口挂载后等待 Vue 更新再绑定 DOM。离开模式时释放时间轴、骨架、相机和指针监听。

普通飞行与加速飞行各有独立预览。水中基础动作按漂浮、普通和加速上浮、普通和加速下潜、普通和加速游泳、单次蹬水排序，分别提供独立预览。

- 时间轴通过 `ref` 向轨道列表发布行快照。动画记录和关键帧选择仍由编辑器持有，列表只通过回调发起编辑。

- **轨道编排**：唯一模式为轨道编辑（`#bone-timeline`），每体形持有独立 `AnimationStore`（`form_store.ts`），切换互不覆盖；撤销快照含 `formId`。内置动作库由各体形 `BodyForm.animation.previewClip` 采样生产进度组合树烘焙，载入时深拷贝为可编辑副本。动画列表仅支持新建、改名、载入内置动作，无删除动画入口。
- **体形与武器**：`form_catalog.ts` 的 `BONE_EDIT_FORM_PROFILES` 覆盖全部 `BODY_FORM_IDS`。切换体形聚焦对应骨架实体（不存在则经 `SkeletonPresetSource` 新建）并重置播放头与选择，非聚焦骨架隐藏且不参与拾取。武器下拉按体形重建，切换自动同步默认武器；惯用手控件仅 `humanoid` 可见。
- **外观驱动**：每帧骨架 FK 后调用 `SkeletonAppearance.update`，使翅膜等骨骼驱动部件随关节拉伸。
- **节点编辑与视图**：点击选中节点 / 骨骼段，统一经 Edit 同款 Gizmo 平移 / 旋转（无直接拖拽）；拾取仅覆盖骨骼辅助层（关节小球 + 骨骼段菱形），排除模型部件。每个关节可配置节点 IK（CCD / FABRIK + 影响父级段数，默认 2），配置后平移由父级链求解而非级联平移。骨架拓扑固定，仅支持位置 / 旋转 / IK / 骨骼长度与 roll / 添加子关节。
- **界面布局与测试契约**：
  - 轨道区重新显示须恢复 `flex` 布局并复用画布；轨道视图仅依赖骨架 `getFocus` 与历史 `startEdit` / `endEdit`。
  - `#bone-timeline` 输出 `data-form`、`data-playhead-time`、武器/惯用手状态；`#bone-timeline-zoom`（px/秒）回车应用，Ctrl+滚轮缩放同步回写。
  - 左上 `#bone-view-panel` 输出 `data-edit-enabled` / `data-show-joints` / `data-show-bones` / `data-show-model`（对应 `#bone-edit-lock` / `#bone-show-joints` / `#bone-show-bones` / `#bone-show-model`）。
  - 右侧 `#skeleton-panel` 固定浮层（最大高度扣除时间轴高度，超高纵向滚动）；体形下拉 `#bone-form-select`。
  - 移动端底部触控条（`BoneEditTouch.vue`，仅 `pointer: coarse` 显示）贴合 `#bone-timeline` 上沿，提供播放/暂停、撤销/重做、编辑开关、属性面板开关与取消选中，避免 `#skeleton-panel` 遮挡视窗。

## 陷阱

- **导入导出不接入生产运行时**：`导出` 输出 `SkeletonAnimationAsset`（`formatVersion + skeleton + animations`），缺少 `formId` / 状态 / 武器段等稳定映射元数据，仅由本编辑器消费，禁止直接替换游戏动作。
- **不自动求解支撑手贴合**：编辑器不调用生产双手共持烘焙逻辑；需要手部反向驱动手臂时给末端节点配置节点 IK。
- **禁止改动生产动作数据与拓扑**：本模式不修改 `forms/*/pose_fns.ts`、生产 `clips.ts` 或武器攻击段数据，不提供删除关节 / 重连父级。

## 设计记录（未实现）

- 若后续将导出资产接入生产运行时，需先定义映射契约（体形 + 状态或攻击段 + clip 稳定 id），再由运行时校验关节 id 兼容性并作为进度组合叶子加载。

## 关联

- [body_form.md](../../entity/character/body_form/body_form.md) — 体形与 `previewClip` 来源
- [animation_composition.md](../../../docs/design/animation_composition.md) — 生产进度组合树设计
