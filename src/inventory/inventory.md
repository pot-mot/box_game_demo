# 背包与物品（inventory/）

纯 TS 背包领域层（不依赖 `entity/` / `modes/`），负责物品目录、俄罗斯方块占格、堆叠/转移/装备判定与存档转换。掉落物实体在 `src/entity/item/`，UI 与掉落拾取编排在 `src/modes/play/`（`inventory_ui/`、`container_ui/`、`equipment_ui/`），由 `src/modes/play/hakoniwa.ts` 装配。

## 约定

- 普通物品的名称映射必须覆盖描述目录中的全部 ID，名称与描述回退值来自默认语言。普通物品以目录 ID 对应 `item_descriptions.ts` 的中英文描述，非人形肢体按体形、配色和部位对应 `creature_limbs.ts`。实际效果数值由物品详情读取。

- 回复药由 `flaskSize` 选择瓶型与 `FLASK_HEALING` 恢复量。8 个消耗品快捷槽存储物品目录 ID。绑定不消耗药品，饮用生效时从背包扣除一瓶，同类药水补货后可继续使用。背包选中消耗品再点击槽位完成绑定，右键清除。普通游玩和背包展示共用快捷栏。

- 狼、马和双足飞龙的肢体按完整预设 ID 读取独立名称与描述，展示外观差异。肢体使用按部位区分的多格形状。旧物品保留原有占格与合法格位，背包和箱子容量保持原值。旧占格随实例移动、转移及存档，新拾取和新生成的物品使用当前占格。

- 背包双击消耗品使用，双击装备优先装入空的兼容槽，双击装备槽卸下。快捷换装和卸装优先回收旧装备，空间不足时由场景生成掉落物，生成成功后才移除原实例。容器面板双击继续用于转移。

- `inventoryLoad` 只读取已装备实例。`planEquip` 扣除目标旧件，已装备实例换手不增加重量。与角色装配共用 `canChangeLoad`，超重时不改变槽位和格位，旧档可逐步减重。

- **物品目录与形状**：`items.ts` 定义 `ITEM_CATEGORIES`、`ItemDef`、`ITEM_DEFS`、`findItemDef`、`savedStackCount`、`itemStackLabel` 与显示名/描述映射；`items.test.ts` 对照武器/护甲目录、`ENTITY_TYPE_VALUES` 与 `src/ui/icons/sprite.ts` 的 `ICON_NAMES` 校验完整性与图标登记（同类物品允许复用图标）。
- **堆叠规则**：物品默认单件不可堆叠（上限 1）；仅普通材料与标准方块显式指定 64，消耗品按各自 `maxStack` 声明（恢复药 20）。单件省略数量后缀，不可堆叠物品不显示堆叠上限。
- **网格占格**：`grid.ts` 提供纯函数 `shapeInfo` / `buildOccupancy` / `canPlace` / `findPlacement`（`rot` = 0..3 顺时针 90°）。UI 裁剪与外沿描边按 `shapeInfo` 旋转后的占格生成，空角不绘制也不拦截指针。
- **背包状态与操作**：类型定义见 `types.ts`（`EquipSlot` / `Placement` / `ItemStack` / `InventoryState` / `InventorySaveData`，默认 8×6）。核心操作见 `inventory.ts`：
  - `addItem`：先合并同类再按上限拆堆并自动 `findPlacement`；整批放不下时不改动已有数量，返回 `{ok: false, reason: 'full'}`。
  - `equipStack` / `canEquipStack`：先校验槽位键（`kind:bodyPart`）是否属于当前体形，再校验 `equipKind`、武器 `formId` / `equipBodyParts` 或护甲/肢体 `allowedBodyFormIds`。预检与提交共用同一规划逻辑，预检不修改背包；目标槽已占则交换。吐息三件仅 `wyvern` 的 `weapon:breath` 槽接受。
  - `tryUnequipSlot`：区分无可用格位（`'full'`）与无效槽位（`'invalid'`），仅空间不足时提示并保留原装备。
  - `inventoryEquipment`：游玩与展示共用，按实际 `kind:bodyPart` 映射构建角色 `EquipmentState` 经角色系统同步，并在存在 `weapon:breath` 时调用 `setBreathModule`。
  - `transferStack(from, to, instanceId, placementOrCount?)`：跨栏移至空格保留指定位置与朝向；移至同类堆或双击/按数量移出均优先合并再自动寻位。整堆转移余量保留原实例 ID，拆堆则源实例保留、新堆获独立 ID；数量须为 `1..count` 整数，无空位时仅转移可合并部分，完全无法转入返回 `false`。
- **掉落与拾取**：`src/entity/item/` 的 `setupItemEntities` 与详情共用真实物品模型，所有物品保留模型原始尺寸，传感器由可见网格包围盒生成，固定步推进漂浮与自转。物理为 fixed body + cuboid sensor，`categoryCollisionGroups(ITEM_COLLISION_GROUP = 32, ITEM_COLLISION_MASK = 0, 'item')`（掩码 0，不参与物理碰撞）；拾取经 `InteractionProvider` 执行 `addItem`，失败提示「背包已满」且保留实体。游玩与背包展示共用 `world_items.ts`，丢弃时在角色沿镜头水平朝向前方生成整堆实体并移除背包项。
- **背包 / 容器 / 装备 UI**：
  - `open_inventory`（默认 `KeyB`）与 `bindInventoryTab`（游玩/展示共用，长按不重复触发，表单控件保留导航）切换显隐；打开时释放鼠标。
  - 左侧角色与装备槽、中间实时角色属性、右侧物品栏。单击打开共享详情窗 `ItemDetail.vue`（拖动或旋转不打开）；网格物品可在详情中顺时针旋转 90°（经 `moveStack` 校验，重叠/越界保留原位并提示，已装备物品无此按钮）。
  - 人形武器按可用槽位提供主/副手操作与换手（目标槽预检失败时禁用）；其他装备按适用槽位快捷装备。
  - `chest` 交互物持有独立 6×4 `container`。开箱收起普通背包，打开双栏容器面板（`container_ui/panel.ts`，左栏玩家背包、右栏箱子，独立滚动，换箱取消拖拽），详情覆盖来源栏；内容随 `InteractableSaveEntry.container` 持久化。
  - 容器面板通过 `getChest` 读取当前背包原引用，沿用 `version` 通知网格刷新，关闭即释放引用。拖拽按背包身份区分移动与转移，预览复用开始拖拽时查到的只读物品定义。
- **缩略图与装备预览**：`inventory_ui/item_view.ts` 共用单个惰性离屏 WebGL 渲染器绘制 `ItemSilhouette` 三维缩略图（格子/拖拽/装备槽为静态剪影，仅详情顶部悬停时由主循环旋转，移出复位并释放模型，最后组件卸载时释放渲染器）。`equipment_ui/preview.ts` 持有独立惰性 `WebGLRenderer`，首次打开及切体形缩放为 1（滚轮限制 `0.5–1.5`），`layout.ts` 按初始投影固定左右槽位，旋转/缩放仅更新挂点引线。
- **存档与兼容**：类型 `InventorySaveData` 存于 `modeInfo.play.inventory`，掉落物为 `SavableItem`（当前 `SAVE_FORMAT_VERSION = 24`，见 `src/save_load/types.ts`）。`validation.ts` 对 `inventory` 与各字段安全 `.catch` 回退；读档时背包、箱子与掉落物均按当前目录 `savedStackCount` 截断单堆数量（超出部分舍弃，不拆新实例）。

## 陷阱

- **装备预览与缩略图渲染器必须惰性创建**：启动即创建会在每次模式切换时累积 WebGL 上下文。
- **未知 id / 非法格位安全回退**：`inventoryFromSave` 丢弃未知 `defId` 与未知槽位，越界格位重新归位；旧档重复映射同一实例仅保留首个有效槽；未知 `defId` 的掉落物拾取时丢弃。
- **启动时不覆盖旧档武器配置**：仅当背包存在装备映射时才在启动时应用 `inventoryEquipment`。
- **就地修改 + 脏标记**：背包与掉落物实例变更走就地修改并触发 `changed`，避免每帧分配。

## 关联

- 掉落物实体：[`src/entity/item/item.md`](../entity/item/item.md)
- 存档格式与兼容：[`src/save_load/save_load.md`](../save_load/save_load.md)
- 游玩模式装配：[`src/modes/play/play.md`](../modes/play/play.md)

编辑器保存时仅继承当前世界原玩家的背包。替换或新建玩家后，由游玩模式依据新角色明确配置的装备初始化。原玩家修改装备时保留匹配的实例，移除的装备按空位重新放入背包。
