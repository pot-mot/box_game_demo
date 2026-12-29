# 展示模式（`modes/showcase/`）

多子系统展示 / 图鉴 / 人员测试平台：进入后显示二级菜单，选择子模块后装配独立 Three 场景（复用主页共享渲染器与单 RAF 循环），可随时返回菜单或退出回启动屏。

## 约定

- 交互物展示页左上角标题下的「交互范围」按钮显示或隐藏紫色线框，物件列表单独滚动。角色面向门或梯子即可在框内交互，无需同步转动镜头。梯身前侧和顶端后侧各有对应的范围，升降梯线框随平台移动。

- 背包展示共用 8 个竖排消耗品快捷槽，关闭背包后在右下状态面板上方显示相邻三个槽位、Q/E 切换与 R 饮用，药水只在独立饮用动作生效时扣除。

- 背包展示沿用普通游玩的双击装备、卸下、弃置及药水使用逻辑，药水通过同一个固定步交互控制器结算。

- 可操控展示角色共用默认 1.25 格跳高与固定步移动规则。

- 背包展示使用当前主控的负重上限，切换体形后按对应背包的实际装备显示重量和档位，属性栏在角色逻辑更新后与游玩模式共用同一刷新入口。

- 动作、外观、图鉴及可操控展示使用游玩标准角色比例。贴地、背包、交互和 AI 展示沿用普通角色默认生命和体力。可操控展示只对地面和地形启用镜头距离限制，建筑仅拦截环绕旋转，独立物体共用游玩模式的半透明处理。

- **注册与调度**：子模块通过 `module.ts` 的 `SHOWCASE_MODULE_IDS` / `ShowcaseModule` 契约与 `modules/index.ts` 的 `SHOWCASE_MODULES` 注册表管理（顺序即菜单顺序）；`title` / `description` 为强类型 `StringLocaleKey`。`index.ts` 控制「菜单 ↔ 子模块」切换与释放，无激活模块时 `updater` 为空操作。
- **入口与退出**：启动屏「展示模式」进入二级菜单，子模块顶部常驻「← 返回展示菜单」。右上角设置面板覆写 `onReturnHome` 优雅退出；菜单 `z-index`（150）低于设置面板（200）。展示模式不加载存档元素。
- **画布与光照**：菜单与子场景共用宿主全屏画布，舞台经 `bindViewport` 同步独立相机，切回菜单释放监听。齿轮菜单可切换场景光照，同一展示会话内更换子舞台继承选择；舞台更新网格时同步阴影视区，退出时释放阴影资源。
- **操作方案**：相机类子模块使用 `createCameraControl`，含玩家子模块使用 `createPlayerControl`（见 [control.md](../control/control.md)）。
- **共享舞台（`actor_stage.ts`）**：统一编排场景、自由飞行相机、多 Tab 展示角色、聚焦环、射线拾取、空格暂停 / 单步 / 倍速、调试箱开关（`actor_debug.ts` 包装 `CharacterDebugView`，攻击箱未命中时 50% 不透明、命中窗口生效时 100%）与信息面板（`panel.ts`）。**角色 id 必须跨 Tab 全局唯一**，且反查仅在当前活动 Tab 内进行。
- **含玩家子模块共享装配（`player.ts`）**：`interactables` 与 `inventory` 复用游玩模式的 `setupPlayPlayer`（含轻重击、蓄力、格挡、锁定、交互、跑步、飞行与 `Ctrl` 按装备切换模组）。交互物场景点击物体聚焦时取消同次攻击；固定步在角色更新前处理交互，退出时释放监听与玩家界面。

## 子模块

| id | 文件 | 职责与契约 |
|---|---|---|
| `actions` | `modules/actions.ts` | 按 Tab 展示人 / 龙 / 马 / 狼攻击模组（清单见 `SHOWCASE_ROSTER`，数据取自 `weaponAttacksOf` / `orderedSegments` 含空中段 `air`）。连段循环演示（重击段前按 `chargeFullTime` 或 `CHARGE_HOLD_DURATION` 蓄力前置），远程 / 吐息在 `release` 生成无伤害视觉弹丸；近战与弹丸调试箱随「攻击箱」开关显隐。间距取 `showcaseFormSpacingOf`（龙 ×1.5），远程 / 盾牌 / 空手行用 `RANGED_SPACING`。 |
| `appearance` | `modules/appearance.ts` | 按 Tab 展示人（四族 × 原貌 / 6 套装共 28 角色，`HUMANOID_FORMATIONS`）及龙 / 马 / 狼（护甲套装 / 按配色组展示整套肢体，图鉴单件按部位命名 / 全部武器，`CREATURE_EQUIPMENT_SHOWCASE_TABS`）。面板统一切换全部非攻击基础动作，原地展示；仅竖直体形在普通和加速水平游泳时应用俯卧根姿态，升降和蹬水保持直立。 |
| `ai_terrain` | `modules/ai_terrain.ts` | 自建 `SharedWorld`（FBM 地形 + 中央低墙 + 多阵营 AI 混合近战/远程/策略），经 `createFixedStepStepper` 推进。左上复用 `EntitySidebar.vue`，支持点击聚焦与跟随、只读角色详情及阵营/人数范围重开（校验容量后替换角色与弹丸）。 |
| `grounding` | `modules/grounding.ts` | 复用生产角色世界与固定步进器，在独立斜面上切换四体形、坡度及往返行走。青线显示肢体链，黄线显示末端法线与局部锚点偏差；`GroundingHud.vue` 预览调整支撑比例与相位（与生产采样器共用曲线），仅本次预览生效。 |
| `terrain` | `modules/terrain.ts` | 复用 `setupTerrain` + `setupBuildingGenerator` 展示 FBM 地形、建筑配方（`BUILDING_RECIPE_IDS`）与预制体包（`PREFAB_PACKS`）。支持 `single`（立即生成附带吸附装饰 / 逐块回放 / Socket 与锚点线框）与 `gallery`（全景陈列预制模块、15 种表面材质块与装饰道具）。 |
| `interactables` | `modules/interactables.ts` | 复用生产 `InteractableContext` + `ItemEntityContext` + `CharacterEntitySystem`，展示全套交互物（存档点 / 双传送点 / 开关闸门 / 单双开门 / 升降梯 / 单向捷径门 / 锁钥门与钥匙 / 宝箱 / 可破坏木箱 / 常规梯与可踢落捷径梯）。支持 `K` 击杀回存档点重生、点击聚焦呼吸环（不触发激活）。 |
| `catalog` | `modules/catalog.ts` | 按 `ITEM_DEFS` 分类筛选，正方形格子复用背包物品图标，切换分类保留已绘制的格子。点击格子在物品列表左侧浮出背包共用的详情弹窗，显示占格形状和格数。取景只扣除列表占用的宽度，弹窗开关不改变镜头、视口中心或列表位置。左上角可切换已注册体形，保留所选物品、清除试装。角色和物品按原始尺寸并排对照，试装与背包共用槽位适配规则。区域方块使用预设颜色，不采样折射缓冲。 |
| `inventory` | `modules/inventory.ts` | 使用本场景玩家 HUD 的快捷栏挂载点，复用 play 背包、双栏容器与装备预览面板（`createShowcaseInventory` 按体形筛选并自动寻位），装备变化即时同步预览与场景玩家。支持体形切换（各体形独立保留本次背包）、刷新散落物（保留玩家主动丢弃物）、开箱与尺寸/肢体开关配置（仅本次展示生效）。 |

## 陷阱

- 背包展示的尺寸和隐藏肢体开关使用独立草稿。点击应用后才提交本次设置，后续编辑不能提前改变已应用的尺寸。

- 自建 `SharedWorld` 的子模块一律经 `physics/fixed_step.ts` 的 `createFixedStepStepper` 步进（内聚 `clearAllForces`），严禁手写 `world.step` / `eventBus.drain` 循环。
- 勿绕过运行器手动 `syncPositions()`：须按 `syncTrueTransforms → fixedUpdate → captureRenderState → syncPositions(alpha)` 顺序，漏掉 `captureRenderState` 会导致模型停在原地而物理 / 骨骼继续运动。
- `actions` 切换 Tab 时必须清空旧 Tab 在飞弹丸，防止视觉残留。
- `ai_terrain` 角色被移除、重开战斗、按 `Esc` 或点击空白时必须清理聚焦状态。
- `actor_stage.ts` 跨 Tab 若存在重复角色 id，会导致聚焦相机定位到隐藏模型。
- 含玩家子模块在游戏画面内拦截 `Tab` 默认焦点切换，表单 / 下拉 / 按钮内仍保留默认导航（由 `src/input/registry.ts` 处理）。

## 扩展指南

新增子模块：在 `module.ts` 的 `SHOWCASE_MODULE_IDS` 追加 id → 新建 `modules/<id>.ts` 实现 `ShowcaseModule` → 在 `modules/index.ts` 登记 → 在 `src/i18n/locales/showcase.ts` 补齐 `showcase.module.<id>.title/desc` 与模块文案 → `modules.test.ts` 自动校验注册一致性。

## 关联

- [control.md](../control/control.md) — 两套共享操作方案
- [physics.md](../../physics/physics.md) — 固定步进器与清力规则
- [interactable.md](../../entity/interactable/interactable.md) — 交互物与移动支撑携带
- [inventory.md](../../inventory/inventory.md) — 背包与物品目录
- [ui.md](../../ui/ui.md) — 共享侧栏与组件规范

双持预览按副手攻击窗口单独采样刀尖，与主手分开显示和消隐。
