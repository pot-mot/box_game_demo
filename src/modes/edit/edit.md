# 编辑模式（`modes/edit/`）

默认物理世界冻结的编辑场景：复用主页共享渲染器与单 RAF 循环，通过执行面板手动步进或还原世界。

## 紧凑布局

放置选择器和执行工具栏保持单行，显示选项分两列，实体列表使用剩余高度并可独立滚动。选中实体时，横屏将列表和属性面板分列，窄竖屏在上下工具栏之间为两者分别预留空间。位置、旋转和尺寸的三个数值输入框共享一行，长字段按内容换行。切屏时保留当前选中实体与调试区展开状态。

## 触屏编辑

- 选择实体类型后点「＋」，再轻触画布放置一次并选中新实体。放置期间可先拖动调整镜头，再次点「＋」取消。
- 轻触实体选中，轻触空白清除。列表和属性面板按需展开，轻触画布先收起面板。
- 单指从已选实体上起拖，默认在触点所在的平行于屏幕的平面移动，可选局部 X/Y/Z 轴。切换旋转工具后左右拖动，角色仅开放 Y 轴。垃圾桶需再次确认。
- 从空白或未选实体起拖时转镜。眼睛工具允许从已选实体上转镜。双指平移和缩放优先，加入第二指、系统取消或切换屏幕方向都会撤回尚未结束的变换。建造笔刷启用时暂停实体操作，拖动或多指手势不会落笔。

## 约定

- 路由离开时终止相机控制与指针交互，释放建造、雕刻、变换工具和当前属性面板。

- **操作与光照**：使用纯摄像机方案（见 [control.md](../control/control.md)）。右上角设置支持即时切换场景光照（暖阳 / 阴天 / 戏剧光影），默认暖阳，不写入世界存档。
- **主循环协作**：`main.ts` 中 `simActive = mode === 'play' || executing`；未执行且无排队步数时不调用 `world.step()` 与 `syncPositions()`。执行 / 暂停 / 还原状态与世界快照基线由 `main.ts` 持有，`execute_panel.ts` 仅维护面板交互并上报 `onToggle` / `onReset`。
- **执行面板语义**：
  - `Execute`：按帧 `dt` 变速步进（每子步 `< FIXED_TIME_STEP`，上限 `MAX_SUB_STEPS`）；若世界尚未步进，同时记录还原基线。
  - `Stop`：仅停止步进，不还原世界。
  - `Step`：暂停态推进 `FIXED_TIME_STEP`（`1/60s`）。
  - `Run`：按输入步数排队逐帧消费。
  - `Reset`：唯一的世界还原入口，停止步进并还原至最近基线（含清除执行期子弹等临时对象）。
  - 互斥规则：有待执行步数时 `Execute` 不可点；执行中 `Step` / `Run` 不可点。
- **快照基线生命周期**（`main.ts` 的 `steppedSinceBaseline` 守卫）：进入编辑模式记录一次 → 步进前按 `Execute` 会刷新基线 → 一经步进则基线固定（`Stop` 再 `Execute` 不移动基线）→ 载入存档后刷新 → `Reset` 还原后立即刷新保证幂等。
- **世界清空（`main.ts` 的 `clearWorld()`）**：`Reset` 与载入存档共用，依次执行 `characterSystem.clearBullets()` 与 `clearAllEntities(...)`。新增执行期临时对象必须挂入 `clearWorld()`。
- **侧栏与显示控制**：`ui/EntitySidebar.vue` 将显示控制（`ui/DebugViewPanel.vue`）与可折叠实体列表置于同一侧栏；归属箱庭的子实体以 `.dc-list-children` 缩进显示，归属失效回原分组。五类角色调试视图（碰撞箱 / 攻击箱 / 受击箱 / 攻击检测区 / 视线）独立勾选、默认全关；「仅显示当前聚焦元素」开启时仅在选中角色显示。渲染本体复用 [`debug_view.ts`](../../entity/character/render/debug_view.ts)，经 `CharacterEntitySystem.setDebugVisible` 控制。
- **生成与变换**：生成坐标由 `spawn_alignment.ts` 按类型三轴对齐（角色 / 交互物 `0.5` 格，其余含箱庭 `1` 格）；拖拽 gizmo（`transform_gizmo.ts`）平移 / 旋转，角色仅保留 Y 轴旋转；地形 `Y` 为网格原点世界高度。删除实体快捷键 `Delete`（无选中时删悬停列表项）。
- **生成器（`diorama_generator` / `brawl_generator`）**：左上角下拉菜单新增「箱庭生成器」与「乱斗生成器」。选中并触发 `spawn_entity`（默认 Ctrl+左键）后弹出参数对话框：`DioramaGeneratorDialog.vue` 支持配方、种子、预设与三轴尺寸配置生成箱庭；`BrawlGeneratorDialog.vue` 支持阵营数量、每阵营人数范围以及随机装备 / 随机肢体 / 随机体型批量生成角色。两种生成器以点击命中点对齐后的坐标为原点，空场景向地面投射。两种生成器只追加实体，保留已有世界。尚未步进时，成功生成后刷新重置基线。乱斗人数为零或箱庭返回错误时不刷新基线。乱斗按该体形的武器槽和允许挂载部位独立抽取，不随机时使用默认装备。箱庭不会新建玩家，选中箱庭后可在属性面板切换配方提供的验证路径。

## 陷阱

- **执行期不得复用旧插值历史**：`Execute` 与单步分支若只调 `syncPositions()`，角色模型会停在初始位姿而刚体 / 骨骼继续运动。必须按 `syncTrueTransforms()` → `characterSystem.update()` → `captureRenderState()` → `syncPositions()` 顺序同步；单步 / 暂停不做滞后插值。
- **建筑笔刷与指针互斥**：建筑笔刷启用时必须关闭指针实体选中 / 生成交互（`pointer.setEnabled(false)`），见 [building_generator.md](../../entity/building_generator/building_generator.md)。
- **地形雕刻联动**：勾选「启用（滚轮雕刻）」后仅关闭相机缩放，保留旋转与平移。

## 关联

- [control.md](../control/control.md) — 纯摄像机操作方案
- [weapon.md](../../character/weapon/weapon.md) — 执行期子弹与临时对象语义
- [ui.md](../../ui/ui.md) — 共享侧栏与组件规范
- [terrain.md](../../entity/terrain/terrain.md) — 地形雕刻面板
- [building_generator.md](../../entity/building_generator/building_generator.md) — 建筑笔刷互斥约定
