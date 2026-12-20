# 背包与物品（inventory/）

背包领域层 `src/inventory/`（纯 TS，不依赖 `entity/` / `modes/`）；掉落物实体 `src/entity/item/`；背包 / 容器 / 装备 UI 与掉落拾取编排在 `src/modes/play/`（`inventory_ui/`、`container_ui/`、`equipment_ui/`），装配入口 `src/modes/play/hakoniwa.ts`（输入事件驱动，不占每帧 updater）。

## 约定

- 物品目录 + 俄罗斯方块形状布局 + 背包增删/装备 + 存档转换都在本分包；UI 只读状态。
- 装备应用走 `characterSystem`（主手/副手武器 + 四槽护甲），与角色战斗数值互通。
- 背包与传送点持久化于 `modeInfo.play`（`inventory` / `teleports`），保存时由 `main.ts` 合并 `hakoniwa.getSaveData()`。

## 陷阱

- `inventoryFromSave` 对未知 defId / 越界格位 / 未知装备槽安全回退；未知 defId 的掉落物拾取时丢弃。
- 装备应用：主手未装备武器时回退 `DEFAULT_WEAPON_ID`，副手 `null` 卸下，护甲汇总四槽 `ArmorLoadout`；**仅当背包有装备映射时才在启动时应用**，避免覆盖旧档 character 的武器配置。
- 装备模型预览（`modes/play/equipment_ui/preview.ts`）持有独立 `WebGLRenderer`，**必须惰性创建**（首次打开背包时），否则 play 启动即多出一个 `canvas`，且每个模式切换都会累积 WebGL 上下文。
- 掉落物、背包实例变更走就地修改 + `changed` 标记，避免每帧分配。

## 物品目录与形状（`items.ts` / `catalog.ts` / `grid.ts`）

```ts
export const ITEM_CATEGORIES = ['weapon', 'armor', 'limb', 'breath', 'block', 'consumable', 'material', 'key'] as const
export interface ItemDef {
    readonly id: string
    readonly name: string
    readonly category: ItemCategory
    /** 目录兼容图标（`ui/icons` sprite 中的图标名，逐物品专属） */
    readonly icon: IconName
    /** 俄罗斯方块形状：每行一个字符串，'#' 为占格；行数=高，最长行=宽 */
    readonly shape: readonly string[]
    readonly maxStack: number
    readonly weaponId?: string      // 可装备武器 → *_WEAPON_MODELS id
    readonly armorId?: string       // 可装备护甲 → 护甲预设 id
    readonly equipSlot?: EquipSlot  // 缺省由 armorId 解析
    readonly blockType?: string     // block 类别 → 实体类型（'box' / 'area'）
    readonly boxPreset?: BoxPresetId // 箱子物品 → 特性预设（common/destructible/burning/magnet/elastic）
    readonly areaPreset?: AreaPresetId // 区域物品 → 材质 + 场预设（water/air/force_field）
    readonly dropSize: readonly [number, number, number]
    readonly description: string
}
export const ITEM_DEFS: readonly ItemDef[]
export const findItemDef = (id: string | undefined): ItemDef | undefined
```

- 物品默认单件。目录的 ItemSpec 只允许普通材料和标准方块显式指定 64，消耗品按各自 maxStack 声明（恢复药为 20）。其余类别以及未声明上限的物品一律上限 1。单件省略数量后缀，不可堆叠物品不显示堆叠上限。
- `ITEM_DEFS` 覆盖**全部武器模型**（近战 6 + 远程 9）、**全部护甲预设**、**龙吐息三件物品**、**全部方块实体**；`items.test.ts` 对照武器 / 护甲目录与 `ENTITY_TYPE_VALUES` 锁定完整性——新增武器 / 护甲 / 吐息 / 方块须同步补条目。本地化名复用 `weapon.*` / `armor.*` / `breath.*` 名称键，描述共用 `item.weapon_generic.desc` / `item.armor_generic.desc`。
- **物品图标**：每件物品的 `icon` 登记于 `src/ui/icons/sprite.ts` 的 `ICON_NAMES`（命名 `item-*`）；`items.test.ts` 校验图标均已登记，同类物品允许复用图标。背包、容器、装备槽、拖拽和图鉴共用 ItemSilhouette 的三维缩略图。详情顶部统一使用固定视野展示模型，只有详情剪影响应悬停旋转。装备槽自上而下显示槽位名、静态剪影和装备名，各栏按槽位数量分配高度。同一体形按初始投影固定槽位，旋转和缩放只更新引线端点。武器、护甲、肢体与吐息取自实际模型，箱子使用实体网格与预设色，区域方块使用预设配色网格材质，钥匙、恢复药与石块使用独立道具模型。
- `grid.ts` 纯函数（带单测）：`rotatedShape` / `canPlace` / `findPlacement` / `buildOccupancy`（`rot` = 0..3 顺时针 90°）。

## 背包实例与操作（`types.ts` / `inventory.ts`）

```ts
/** 槽位键 = kind:bodyPart，由当前体形 `BodyForm.equipSlots` 提供 */
export type EquipSlot = EquipSlotKey
export interface ItemStack { instanceId: string; defId: string; count: number; grid?: Placement }
export interface InventoryState {
    width: number; height: number
    stacks: ItemStack[]
    /** 槽位 → 物品实例 id（装备中的物品仍在 stacks 中，便于卸下时找回定义） */
    equipment: Partial<Record<EquipSlot, string>>
}
export const createInventory = (): InventoryState   // 默认 8×6
export const addItem / removeAt / moveStack / equipStack / unequipSlot / equippedStacks / mergeAllowed
```

- `addItem` 自动 `findPlacement`，同种物品先合并再按上限拆堆。整批放不下时不改变已有数量，背包满返回 `{ok:false, reason:'full'}`。
- 装备：目标槽已占则交换；槽位键为 `kind:bodyPart`（如 `weapon:main_hand` / `armor:head` / `weapon:breath`）。物品声明 `equipKind` / `equipSlot`，武器与护甲/肢体再按体形槽表与 `allowedBodyFormIds` 校验。
- `equipStack(inv, instanceId, slotKey, {bodyFormId, allowedSlots})`：先校验槽位键是否属于当前体形，再按物品 `equipKind` / 武器 `formId` 与 `equipBodyParts` / 护甲肢体 `allowedBodyFormIds` 校验；未知槽位 / 跨体形装备直接拒绝。吐息物品三件分别映射 `breath_fireball` / `breath_lightning` / `breath_laser`，仅 wyvern 的 `weapon:breath` 槽接受。
- `applyEquipment` 从背包槽位构建 `EquipmentState`（limb / weapon / armor），经 `updateCharacterConfig` 同步数值/外观，并在有 `weapon:breath` 时调用 `setBreathModule`。

## 掉落与拾取（`entity/item/`）

- `setupItemEntities(scene, shared, createItemModel): ItemEntityContext`，提供 `drop` / `getSave` / `loadSave` / `registerInteractionProvider`。
- 与详情共用真实物品模型，按 `ItemDef.dropSize` 的最长边等比缩放。固定步推进漂浮、自转，实体传感器保持静止。
- 物理：**fixed body + cuboid collider，`setSensor(true)` 且 `categoryCollisionGroups(ITEM_COLLISION_GROUP = 32, ITEM_COLLISION_MASK = 0, 'item')`（掩码 0，不参与物理）**；类别位 `item = 1 << 13`。拾取**不经碰撞**，而是 `InteractionProvider` 提示「拾取」→ `addItem`，失败提示「背包已满」，成功移除实体；走近后选择目标并按交互键拾取。游玩和背包展示共用 world_items.ts，丢弃时在角色沿镜头水平方向的前方生成整堆实体，再从背包移除，拾取后刷新背包和已打开的容器。

## 背包 UI（`modes/play/inventory_ui/`）

- `open_inventory`（默认 `KeyB`）切换显隐，打开时释放鼠标；面板工厂 `createInventoryPanel(cb) → {refresh,setVisible,destroy,toggle,…}`，脏检查刷新，退出时销毁并移除注入样式。
- 游玩与展示共用 bindInventoryTab，页面主体、游戏画布和背包按钮聚焦时响应 Tab，长按不重复切换，表单控件保留焦点导航。展示模式的刷新和体形选择只在场景 HUD 提供。
- 网格按 shapeInfo 旋转后的占格生成裁剪路径与外沿，空角不绘制也不拦截指针。名称保留在悬停提示和选中详情中。
- 左侧显示角色和装备槽，右侧显示物品栏。单击在物品网格上方打开共享详情窗（ItemDetail.vue），按目录数据逐行显示适用部位、伤害、防御、体力修正和占格等属性。拖动或旋转不会打开详情。
- 拖动时用 canEquipStack 预检各槽，体形、部位不符或旧装备无法放回时，槽位和引线变灰。预检和提交共用 planEquip，预检不修改背包。
- 背包和箱子经 drag.ts 共用抓取点、R 旋转、合法性反馈。网格物品详情提供「旋转」，以占格外框左上角为基准顺时针转 90°，经 moveStack 校验。成功后关闭详情，重叠或越界时保留原位置与朝向并提示，已装备物品不显示该按钮。跨栏拖到同类可堆叠物品时优先合并，其他被占用或越界的位置仍不可放置。
- 丢弃：转成玩家前方掉落物并从背包移除。

## 容器（箱子）

- `chest` 交互物持有独立 `InventoryState`（`InteractableEntity.container`，6×4）；开箱时收起普通背包和详情，打开**双栏容器面板**（`modes/play/container_ui/panel.ts`）复用 `inventory_ui/grid_render.ts`，单击任一栏物品时详情覆盖来源栏，支持栏内拖拽、跨栏拖拽、双击快速转移、`R` 旋转。
- 左栏固定为玩家背包，右栏固定为当前箱子。两栏独立滚动，拖拽只接受可见网格内的落点，换箱时取消拖动。
- 跨栏走 `transferStack(from, to, instanceId, placementOrCount?)`：空格落点保留指定位置与朝向，同类落点先补指定堆，再补其余同类堆。双击或按数量移出也先合并再自动寻位。整堆转移时余量沿用原实例 id，拆堆时源实例保留，新堆获得独立 id。数量须为 1 到当前堆数之间的整数，无空位时只转移能合并的部分，余数保留来源实例、位置和朝向。完全无法转入时返回 false。箱子内容随交互物存档（`InteractableSaveEntry.container`）。

## 装备 UI 与角色同步

- 游玩与展示共用 inventoryEquipment，按实际 kind:bodyPart 映射构建角色装备。点击已装备槽打开详情并标明当前部位，点击「卸下」才放回背包。人形武器按可用槽位分别提供主手、副手操作，已装备时可换手，目标槽替换预检失败时禁用。其他装备仍按适用槽位快捷装备。tryUnequipSlot 区分无可用格位与无效槽位，只有空间不足时才在面板标题旁提示，保留原装备。切换选中项、背包变化或关闭时清除提示。
- 首次打开及切换体形时缩放为 1，滚轮严格限制在 0.5–1.5。按初始视角下可见顶点的宽高构图，限制人形高度并充分利用两栏之间的宽度。首次打开时创建独立预览，使用角色已解析的武器、惯用手、护甲及肢体。layout.ts 将挂点投影到画布，左右分栏按高度排序，旋转与缩放时同步刷新引线。
- 背包实例与装备槽一一对应，旧档重复映射仅保留首个有效槽。

## 存档

- 读档时背包、箱子和掉落物都按当前目录截断单堆数量，超出部分直接舍弃，不生成额外实例。
- 类型 `InventorySaveData {width,height,items[],equipment}`，字段 `ModeInfoJSON.play.inventory?` 与 `teleports?: string[]`。
- `validation.ts`：`inventory` / `teleports` 均 `.optional().catch(undefined)` 且逐字段 `.catch`；非法格位由 `inventoryFromSave` 重新归位，未知 `defId` / 装备槽丢弃。
- 掉落物为独立实体类型 `SavableItem {type:'item'; config; position; quaternion}`；当前 `SAVE_FORMAT_VERSION = 18`。
