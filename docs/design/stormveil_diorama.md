# 类史东薇尔城箱庭（Stormveil Diorama）架构设计

> 状态：**阶段 1–5 与独立「箱庭游玩」模式均已落地并通过全量验收**。
>
> 基线：`feature/箱庭` 分支（存档版本 v22，`src/composition/diorama/` + `src/entity/building_generator/` + `src/entity/interactable/` + `src/entity/slope_block/`）。
>
> 目标：打造一套**开箱即玩、支持配置三轴尺寸与最小限制、兼具独立断崖沙盘感与大世界接驳能力**的类史东薇尔城立体箱庭程序化生成体系，配套扩充破败哥特程序化美术资产、魂系核心关卡机关与展示模式预制结构图鉴。

---

## 1. 核心目标与设计原则

| 维度 | 约束与目标 |
|---|---|
| 核心体验优先级 | 1）屋顶 / 城墙 / 悬崖的立体高低差跑酷；2）破败哥特城堡的压迫感与高处地标远景；3）分岔绕路、锁钥闭环与单向捷径回环。 |
| 尺度与节奏 | 面向 **10~15 分钟逐步推进、具探索迷失感的中大型城堡**；最小尺寸须完整保底“正门分岔 + 屋顶/城墙立体跑酷 + 中庭 + 锁钥/捷径 + 制高点主殿 + 后山地下出口”。 |
| 生成哲学 | **完全程序驱动、非纯空白算法盒**：底层由参数化标志性预制结构库（Parametric Prefab Modules）按 3D 拓扑与地势场装配、协商开洞、风化雕琢，保证美术质感与任意合法尺寸适配。 |
| 展示模式预览 | 模块化预制体包（`PREFAB_PACKS`）并入展示模式「复杂地形、建筑与预制体（`terrain`）」，支持单独生成、逐块回放与风格图鉴全景；单向门、锁钥门与钥匙、常规/踢落梯、宝箱与可破坏物并入「交互物（`interactables`）」统一实操测试。 |
| 基座与大世界嵌入 | 自带微缩海崖/多级岩台基座（独立立体沙盘作品），同时声明标准化**对外世界接口（`ExternalPortal`）**——如正门前庭入口与击败主殿 Boss 后穿地底抵达的后方低地出口（可接驳湖区等后续箱庭）。 |
| 开箱即玩 | 一次生成即包含出生点/赐福、完整双线与跑酷路径、锁钥与单向捷径、预置宝箱战利品、分梯队敌人与 Boss 掉落钥匙、火盆/旗帜视觉引导，无需手工编辑即可进 Play 游玩。 |
| 依赖方向与红线 | 严格遵循 `AGENTS.md`：`modes/ → composition/ → entity/ → character/ / physics/ / render/ / inventory/`，`entity/` 禁止反向依赖 `composition/`，各具体 `entity` 之间不互引，所有新增存档字段向后兼容。 |

---

## 2. 程序化美术资产扩充

### 2.1 表面材质库扩展（`src/render/materials/`）

体素网格使用 `Uint8Array`（0 = 空，1..255 = 材质索引）。在现有 7 种材质后**严格追加** 8 种破败哥特城堡材质，既有索引 1..7 保持不变：

| 索引 | `SurfaceMaterialId` | 中文名 | `pattern` | 粗糙 / 金属 | 典型用途 |
|---:|---|---|---|---|---|
| 1..7 | 既有 7 种 | 岩石 / 泥土 / 砖 / 木 / 锈铁 / 瓷砖 / 布 | 既有 | 既有 | 保持完全兼容 |
| 8 | `dark_stone` | 深灰城石 | `ashlar` | 0.92 / 0.0 | 主体城墙、断崖基底、塔身大块砌石 |
| 9 | `mossy_stone` | 苔藓岩 | `mossy_stone` | 0.96 / 0.0 | 悬崖下层、潮湿暗渠、背阴城基 |
| 10 | `cracked_brick` | 残损砖石 | `cracked_brick` | 0.93 / 0.0 | 破败内城墙、坍塌边缘混拼 |
| 11 | `slate` | 哥特石板瓦 | `slate` | 0.72 / 0.05 | 尖顶斜屋面、高塔尖顶 |
| 12 | `aged_wood` | 朽木 | `aged_wood` | 0.88 / 0.0 | 屋檐跳板、悬崖栈道、外墙脚手架 |
| 13 | `wrought_iron` | 锻铁 | `wrought_iron` | 0.45 / 0.82 | 尖刺栅栏、吊笼、铁门框、火盆 |
| 14 | `gilded_stone` | 鎏金浮雕石 | `gilded_stone` | 0.58 / 0.35 | 王座主殿门楣、礼拜堂祭坛、地标饰带 |
| 15 | `banner_cloth` | 残红战旗 | `banner_cloth` | 0.95 / 0.0 | 垂挂战旗、王殿帷幔、路口视觉标识 |

- 新增纹理绘制函数写入 `src/render/materials/patterns.ts`，采用确定性种子与 `NearestFilter` 可平铺贴图，与既有像素方块质感统一。
- `src/entity/building_generator/ui/labels.ts` 与 `src/i18n/locales/` 同步补齐中英文名称。

### 2.2 程序化装饰模型扩展（`src/entity/building_generator/props/`）

在 `BUILDING_PROP_KINDS` 现有 4 种（`door` / `window` / `fence` / `lantern`）基础上追加 9 种哥特/城堡装饰件（全部复用共享表面材质、纯视觉装饰不建碰撞体，释放时仅 dispose 几何）：

| `BuildingPropKind` | 说明 | 视觉定位 |
|---|---|---|
| `gothic_window` | 哥特尖拱花窗（多层尖框 + 竖棂） | 礼拜堂、主殿、塔楼外立面 |
| `spire_finial` | 尖塔石饰顶（收尖石柱 + 十字冠） | 塔顶与屋脊天际线压迫感 |
| `balustrade` | 残破石护栏（石墩 + 缺损栏杆） | 城墙内缘、露台、礼拜堂二层挑廊 |
| `brazier` | 锻铁火盆（三脚铁盆 + 炽红炭心） | 赐福点、岔路口、高点远景视觉引导 |
| `wall_torch` | 壁挂火把（铁托架 + 火炬杆 + 焰冠） | 幽暗回廊、地下密道、梯口照明暗示 |
| `tattered_banner` | 破损长战旗（横杆 + 错落垂布条） | 正门关隘、城墙高处、主殿入口地标 |
| `iron_cage` | 悬吊铁笼（铁链 + 笼栏） | 庭院、悬崖外墙哥特压抑氛围 |
| `scaffold` | 外墙木脚手架（立杆 + 挑板 + 斜撑） | 跑酷视觉引导与残墙修缮感 |
| `barrel_stack` | 木桶 / 补给箱堆（多件错落组合） | 庭院、兵营、城墙守备区环境填充 |

同时扩展 `render/prop_mesh.ts` 的部件描述，支持局部旋转（`rx / ry / rz`）与材质覆写（如火盆焰心用 `banner_cloth` / 鎏金，木架铁箍混材），显著提升低多面体精致度。

### 2.3 建筑体素原语扩展（`src/entity/building_generator/generators/architecture.ts`）

在既有 `stairs / spiralStairs / pillar / dougong / pitchedRoof / corridor / floorSlab` 基础上新增 5 个哥特体素原语，并向 `BuildingStructureSpec` 公开：

- `pointedArchOpening`：在实墙上开凿哥特尖拱门洞/窗洞（逐层向中线收束，可选外凸门框）。
- `crenellationWall`：带锯齿垛口、内侧护栏与周期箭垛的城墙段。
- `flyingButtress`：跨越高差的阶梯状飞扶壁（兼作建筑支撑视觉与高空窄道跑酷桥梁）。
- `gothicSpire`：多层收分尖塔屋顶（配石板瓦与四角小尖顶）。
- `weatheringErode`：确定性风化侵蚀算子——只对标记为非承重/外露边缘的体素做缺口坍塌与 `dark_stone ↔ mossy_stone ↔ cracked_brick` 局部混材，**绝不破坏可通行地面与最小净空**。

---

## 3. 玩法机制接口与契约

### 3.1 单向门与锁钥结构（`src/entity/interactable/`）

保持对既有 `push_door_single` / `push_door_double` / `gate` 的 100% 向后兼容，新增可选配置字段：

```ts
/** 门类 / 闸门可选的通行约束 */
export interface DoorLockConfig {
    /**
     * 单向开启侧（门体局部坐标 Z 轴侧）：
     * '+z' 表示仅允许位于局部 z >= 0 一侧的角色开启；'-z' 表示仅允许 z <= 0 一侧开启。
     * 未设置 = 双向可开。
     */
    oneWaySide?: '+z' | '-z'
    /** 开启后是否永久保持开启（无法再次关闭；单向捷径门默认 true） */
    lockOpen?: boolean
    /** 所需钥匙物品 defId（对应 inventory ITEM_DEFS 中 category='key' 的物品；空串/缺省 = 无锁） */
    requiredKeyId?: string
    /** 使用钥匙开锁后是否消耗该钥匙（缺省 false） */
    consumeKey?: boolean
}
```

- `PushDoorConfig` 与 `GateConfig` 继承 `DoorLockConfig`。
- 运行态 `InteractableEntity` 新增 `unlocked: boolean`（存档可选字段，旧档缺失默认 `false`；无锁/已开门视为已解锁）。
- **方向判定**：`collectInteractionTargets(actorX, actorY, actorZ, out)` 将角色位置变换至门体局部坐标 `(lx, ly, lz)`，在门未开启（`progress < 0.5`）时：
  - 若处于禁止开启侧，仍展示交互目标但提示为「无法从这一侧打开」，激活时触发 `hooks.onBlocked?.(e, 'wrong_side')` 且不开门；
  - 若已开启且 `lockOpen === true`（或单向门默认开启后不可关闭），则不再作为可交互目标返回（彻底杜绝误关捷径门）。
- **锁钥判定**：
  - `InteractableHooks` 新增：
    - `hasKey?: (keyDefId: string) => boolean`
    - `consumeKey?: (keyDefId: string) => boolean`
    - `onBlocked?: (e: InteractableEntity, reason: 'wrong_side' | 'locked_key', requiredKeyId?: string) => void`
    - `onUnlock?: (e: InteractableEntity, keyDefId: string) => void`
  - 门未解锁且配置了 `requiredKeyId` 时：若 `hasKey(requiredKeyId)` 为真，交互后置 `unlocked = true`（若 `consumeKey` 则扣除钥匙）并开启；否则提示缺少对应钥匙名。
  - `src/inventory/items.ts` 追加城堡专用钥匙物品定义（`key_stormveil_rusty` 锈蚀城门钥匙、`key_stormveil_undercroft` 王座密道钥匙、`key_stormveil_tower` 塔楼旧钥匙），均属 `'key'` 类别，共用钥匙三维模型与物品图标。

### 3.2 梯子（`kind: 'ladder'`）与角色攀爬控制

在 `INTERACTABLE_KINDS` 追加 `'ladder'`：

```ts
export interface LadderConfig extends InteractableBaseConfig {
    kind: 'ladder'
    /** 梯子总攀爬高度（米，底端位于实体 base.y，顶端位于 base.y + climbHeight） */
    climbHeight: number
    /** 初始是否已放下；false 表示悬吊捷径梯，仅可在顶端交互踢落（踢落后永久 deployed = true） */
    initiallyDeployed: boolean
}
```

- 实体状态复用 `e.on` 表示**当前是否已放下**（`initiallyDeployed = true` 时初始化 `e.on = true`）。
- 视觉网格：双侧立杆 + 按步距排布横档；`e.on === false` 时仅渲染顶部卷收梯架，踢落后平滑展开至底端。
- 交互收集（双端点）：
  - **顶部端点** `(base.x, base.y + climbHeight, base.z)`：
    - 若 `!e.on` → 提示「踢落梯子」，激活后 `e.on = true` 展开梯子；
    - 若 `e.on` → 提示「向下攀爬」，激活后回调 `hooks.onUseLadder?.(e, 'down')`。
  - **底部端点** `(base.x, base.y, base.z)`：
    - 仅在 `e.on` 时出现，提示「向上攀爬」，激活后回调 `hooks.onUseLadder?.(e, 'up')`。
- **角色攀爬控制（保持 `CharacterState` 为唯一真源）**：
  - 在 `CharacterInteractionState`（`src/character/state/types.ts`）扩展可选运行态字段 `ladder?: LadderClimbRuntime`（记录 `x, z, bottomY, topY, facingYaw, exitTopX, exitTopZ, exitBottomX, exitBottomZ`），不新增 `CHARACTER_STATES` 成员以免破坏全四体形烘焙链路。
  - 在 `entity/character/physics/world.ts` 固定步更新中，当角色处于 `ladder !== undefined` 时：
    - 屏蔽重力与常规水平推力，锁定水平位姿贴合梯面并面朝梯子；
    - 玩家前后输入（`W / S`）驱动沿 Y 轴匀速攀爬（`LADDER_CLIMB_SPEED`），跳跃键主动脱离，受击强制脱离；
    - 到达 `topY` 自动平滑跨出至顶部平台落点 `(exitTopX, topY + 0.1, exitTopZ)` 并退出攀爬；到达 `bottomY` 退回底部地面。

### 3.3 角色击败掉落物（`CharacterDropEntry`）

在 `src/character/state/types.ts` 新增纯数据类型：

```ts
export interface CharacterDropEntry {
    readonly defId: string
    readonly count: number
    /** 掉落概率 0..1（缺省 1 = 必掉） */
    readonly chance?: number
}
```

- `CharacterConfig` 增加可选字段 `drops?: readonly CharacterDropEntry[]`；`CharacterTimersState` 增加 `dropsSpawned?: boolean` 防止重复掉落。
- `CharacterEntitySystem` 增加 `setOnCharacterDeath(cb: (entity: CharacterEntity) => void)`（或在死亡状态进入瞬间触发一次，确保玩家击杀精英/Boss 时立即可拾取钥匙，无需等待尸体消失）。
- `main.ts` 装配时监听死亡回调：遍历 `entity.state.config.drops`，按概率在角色死亡位置上方经 `itemEntities.drop(defId, count, x, y + 0.5, z)` 生成掉落物。

### 3.4 宝箱预置战利品

- `InteractableConfig` 中 `ChestConfig` 增加可选 `initialLoot?: readonly {defId: string; count: number}[]`。
- 在 `setupInteractables.add` 创建箱子时：若提供了 `initialLoot`（即便为空数组），按该列表填充 `e.container`；仅当未提供时保留原有默认补给，兼容旧有测试与编辑模式手放箱子。

### 3.5 AI 巡逻点 / 路径点（备选预留）

- 本期不侵入修改现有 AI 状态机与 `CharacterAiState`。
- 在箱庭预制模块语义锚点中统一声明 `kind: 'patrol' | 'sniper' | 'ambush' | 'boss' | 'bonfire' | 'loot' | 'key_guard'`，后续 AI 路径点系统落地时可直接读取蓝图/模块产出的 `patrol` 航点序列。

---

## 4. 箱庭底层升级（`src/composition/diorama/`）

### 4.1 3D 包围盒重叠校验（升级 `plan.ts`）

- 将 `Footprint` 扩展为同时包含 `minY / maxY`（保留 `minX / maxX / minZ / maxZ` 字段向后兼容）：
  - `BuildingNode`：`[origin.y, origin.y + config.sizeY]`；
  - `SlopeBlockNode`：`[origin.y, origin.y + config.size]`；
  - `AreaNode`：按形状高度计算 Y 区间。
- 碰撞重叠判定升级为 **3D AABB 严格相交**（`X && Y && Z` 三轴均严格重叠才报 `plan.overlap`），允许边界贴合（`a.maxX === b.minX` 或 `a.maxY === b.minY` 不视为重叠），从此支持地下暗渠、中层庭院、高空飞扶壁的真正多层立体叠放。
- 节点可选标记 `allowOverlap?: boolean`（仅用于连接桥体/风化碎石/覆盖层，默认 `false`）。

### 4.2 接入 `SlopeBlockNode` 与端口

- `DioramaNode` 联合体新增 `SlopeBlockNode`：
  ```ts
  export interface SlopeBlockNode extends DioramaNodeBase {
      readonly kind: 'slope_block'
      readonly config: SlopeBlockConfig
  }
  ```
- `DioramaPorts` 新增 `readonly slopeBlock?: SlopeBlockContext`，`main.ts` 注入已有的 `slopeBlocks`，支持归属登记、级联删除与整体位移/旋转。

### 4.3 配方参数化与尺寸约束（`x / y / z`）

扩展 `DioramaRecipe` 与 `DioramaBlueprint`：

```ts
export interface DioramaSizeSpec {
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
}

export interface DioramaSizeBounds {
    readonly min: DioramaSizeSpec
    readonly defaultSize: DioramaSizeSpec
    readonly max: DioramaSizeSpec
}

export interface DioramaExternalPortal {
    readonly id: string
    /** 对外语义：主入口 / 后山低地出口 / 侧翼出口 */
    readonly role: 'entry' | 'exit_lower' | 'exit_side'
    /** 相对箱庭根节点的局部坐标 */
    readonly position: readonly [number, number, number]
    readonly dir: SlotDirection
    readonly width: number
    /** 建议接驳的下一区域标签（如 'lake_basin'） */
    readonly targetHint?: string
}

export interface DioramaRecipe {
    readonly id: string
    /** 若提供尺寸约束，箱庭面板将显示 X / Y / Z 尺寸输入与最小限制校验 */
    readonly sizeBounds?: DioramaSizeBounds
    readonly build: (seed: number, size?: DioramaSizeSpec) => DioramaBlueprint
}
```

- `DioramaBlueprint` 增加两个可选字段：
  - `readonly size?: DioramaSizeSpec`（记录生成目标三轴尺寸，方便面板回显与重建）
  - `readonly externalPortals?: readonly DioramaExternalPortal[]`（记录对外世界连接口，供大世界多箱庭拼接或传送联动消费）
- **大型箱庭上限调优**：
  - 将 `MAX_DIORAMA_NODES` 提升至 `256`、`MAX_POPULATION_RULES` 提升至 `256`、`MAX_POPULATION_TOTAL` 提升至 `512`（维持静态防呆护栏的同时满足中大型 10~15 分钟城堡的建筑分块与道具/敌人/交互物数量需求）。

---

## 5. 参数化预制结构库与展示模式图鉴

### 5.1 架构分层（严守依赖方向）

为防止 `entity/building_generator/` 反向依赖 `composition/diorama/`，同时让展示模式与箱庭配方共享同一套预制结构定义：

- **通用复合体素构建层（`src/entity/building_generator/generators/composite/`）**：与主题风格解耦的 `VoxelCanvas`（`canvas.ts`，含 `slopeMask` / `ladderShaftMask`）、双轨真实 3D 体素寻路与自动修路（`navigation.ts`）以及终态装饰表面吸附器（`prop_snapper.ts`：地面 / 尖顶 / 墙面背贴 / 吊顶 0 悬空校验），供史东薇尔及未来任意多风格复合体素建筑复用。
- **模块化预制体包（`src/entity/building_generator/generators/prefabs/`，如 `prefabs/stormveil/`）**：统一 `PrefabPack` / `PrefabModuleSpec` / `PrefabLayout` 契约按风格包注册（当前内置 `stormveil` 11 类哥特结构，后续扩展新风格只需新增目录并登记新 Pack），并通过 `PREFAB_GENERATORS` 与 `generateSnappedPrefabProps` 确保独立预制体装饰同样严密贴合墙面与地面；火盆 / 壁挂火把 / 灯笼与赐福 / 传送碑均接入 `render/lighting.ts` 的 `LOCAL_LIGHT_LIMIT = 10` 动态点光源池与自发光焰心材质，提供室内照明与视线引导。
- **箱庭多系统融合装配层（`src/composition/diorama/recipes/stormveil/` + 通用 `progression.ts`）**：融合环崖 FBM `TerrainNode`、环城浮力水域与高空风暴风场 `AreaNode`、统一体素 `BuildingNode`、45° `SlopeBlockNode`、复用 `boxPresetConfig` 的可破坏/燃烧/重石物理刚体 `box`、屋顶拾取 `item` 与全套交互物/角色；在「箱庭游玩（`diorama_play`）」中支持**全局预览 ↔ 第三人称游玩**互斥资产回收切换、3D 连通路径调试叠加及一键导出标准 v23 存档供编辑/游玩模式继续使用。

### 5.2 11 类史东薇尔参数化预制结构

| ID | 名称 | 最小尺寸 `(X×Y×Z)` | 核心空间特征 | 典型 Socket / 锚点 |
|---|---|---:|---|---|
| `cliff_base` | 断崖岩台基座 | `16×8×16` | 多级岩体切面、苔藓崖壁、底部暗腔 | 顶面支承锚点、崖底外部出口 |
| `gatehouse` | 正门关隘 | `16×14×12` | 双箭塔 + 尖拱主门闸 + 侧翼坍塌潜入破口 + 顶层弩台 | `front_entry`、`main_inner`、`side_breach`、`roof_walk` |
| `rampart` | 城墙马道段 | `16×12×6` | 锯齿垛口、箭垛、可通行马道、局部崩塌跳口 | `west`、`east`、`wall_top`、`sniper` |
| `bell_tower` | 哥特钟塔 / 升降塔 | `10×20×10` | 高耸石板瓦尖顶（地标）、螺旋梯或升降梯竖井、多层挑窗 | `ground_door`、`mid_door`、`roof_exit`、`lift_shaft` |
| `rooftop_ward` | 屋顶跑酷民居群 | `16×14×16` | 错落双坡/单坡屋顶、外墙木脚手架、屋檐跳台间隙（2~3m 可跳） | `street_entry`、`roof_in`、`roof_out`、`loot_hidden` |
| `cliff_walkway` | 悬崖栈道与飞扶壁 | `16×10×8` | 贴崖无护栏木石窄道 + 跨越断层的高空飞扶壁桥 | `low_end`、`high_end`、`drop_shortcut` |
| `courtyard` | 围合庭院广场 | `18×10×18` | 低地开阔战斗广场、残柱与木箱掩体、四周连接口与高位狙击台 | `north/south/east/west`、`plaza_fight`、`sniper_rim` |
| `dark_wing` | 幽暗内城回廊 | `16×12×14` | 封闭暗室、锁钥密室、转角伏击点、二层室内挑廊 | `entry`、`locked_room`、`upper_exit`、`ambush` |
| `chapel` | 破败礼拜堂 | `16×16×14` | 尖拱柱厅、破损屋顶采光、赐福枢纽、单向捷径门侧翼 | `nave_front`、`nave_back`、`shortcut_door`、`bonfire` |
| `boss_citadel` | 制高点王座主殿 | `24×22×22` | 全城最高哥特双尖塔 + 鎏金拱门 + 开阔 Boss 广场 + 王座后地底密道门 | `boss_entry`、`boss_spawn`、`throne_locked_exit` |
| `undercroft_exit` | 后山地下密道出口 | `14×12×16` | 王座下方石阶向下穿过断崖岩体，通向城堡后方低地露台与世界出口 | `upper_from_throne`、`world_exit_lower` |

### 5.3 展示模式整合：`terrain` 与 `interactables`

按 `src/modes/showcase/showcase.md` 规范，不另立割裂的箱庭展示模块，而是统一融入既有展示子模块：
- **`terrain`（复杂地形、建筑与预制体）**：
  - 支持「单建筑 / 预制体」模式（在 FBM 起伏地形上单独生成任意基础建筑或 `PREFAB_PACKS` 预制结构，支持立即生成与逐块回放，装饰严格表面吸附）与「预制体图鉴」模式（按风格包全景陈列全部预制模块 + 15 种表面材质 + 13 种装饰道具）；
  - 复用 `createCameraControl` + 点击聚焦呼吸环（`focus.ts`）；
  - 面板提供开关：**显示 Socket 接口线框**（`showcase.terrain.show_sockets`）与**显示语义锚点**（`showcase.terrain.show_anchors`）。
- **`interactables`（交互物交互效果）**：
  - 统一纳入单向捷径门、锁钥门与地面钥匙掉落物、常规攀爬梯与可踢落捷径梯（背靠 4m 实心石台）、宝箱与可破坏物，与主游玩链路共用 `buildLadderClimbState` 进行实操演示。

---

## 6. 类史东薇尔城生成算法与尺寸公式

### 6.1 尺寸约束与分档公式

所有轴向单位均为体素格（`1 格 = 1 米`）。受角色体格（碰撞半径 ~0.4m、跳跃高度 ~1.4m、翻滚与走廊舒适净宽 ≥ 3m）与必需区段最小几何尺寸约束：

$$\text{sizeX}_{\min} = 64, \quad \text{sizeY}_{\min} = 36, \quad \text{sizeZ}_{\min} = 64$$

$$\text{sizeX}_{\text{default}} = 112, \quad \text{sizeY}_{\text{default}} = 56, \quad \text{sizeZ}_{\text{default}} = 128$$

$$\text{sizeX}_{\max} = 176, \quad \text{sizeY}_{\max} = 80, \quad \text{sizeZ}_{\max} = 176$$

**最小尺寸推导验证**：
- **Z 轴（纵深：正门 → 主殿 → 后山出口）**：正门关隘（12）+ 中段推进区（庭院/礼拜堂 ≥ 18）+ 制高点王座主殿（22）+ 后山地下出口段/崖坡余量（12）= **64 格**。
- **X 轴（横向：临崖侧路 + 主轴 + 屋顶跑酷群）**：悬崖侧翼/栈道（12）+ 主轴建筑群（28）+ 屋顶跑酷民居与城墙（20）+ 外崖护边（4）= **64 格**。
- **Y 轴（高度：4 个标高带）**：
  - $T_0$ 断崖基底与后山地下暗渠：`y = 0 .. 7`（8 格）
  - $T_1$ 正门前庭与低地庭院：`y = 8 .. 15`（8 格）
  - $T_2$ 内城城墙、礼拜堂与屋顶跑酷层：`y = 16 .. 23`（8 格）
  - $T_3$ 王座主殿与尖塔天际线：`y = 20 .. 35`（含屋顶与高塔净空 ≥ 12 格）
  - 总计最小高度 = **36 格**。

**按尺寸自适应扩展规则**：
- 标高带基准高度按 `sizeY` 线性缩放并受楼层净高（最小 6 格、最大 10 格）钳位：
  - `tierStep = clamp(Math.floor((sizeY - 14) / 3), 6, 12)`
  - `baseY = 6`（保证底部有断崖岩基和后山地道空间）
  - `midY = baseY + tierStep`
  - `highY = baseY + tierStep * 2`
- 规模档位：
  - **紧凑档**（`min(sizeX, sizeZ) < 88`）：6~7 个主模块，保留正门分岔 + 1 组屋顶跑酷 + 1 处庭院/礼拜堂 + 1 座升降/钟塔 + 制高点主殿 + 后山地下出口；
  - **标准中大型档**（`88 <= min(sizeX, sizeZ) < 136`，默认 `112×56×128`）：9~11 个主模块，完整展开外城庭院、密集屋顶跑酷群、悬崖栈道与飞扶壁、幽暗内城锁钥翼、破败礼拜堂（第二赐福）、双塔地标、制高点主殿与后山地下出口；
  - **宏大档**（`>= 136`）：追加外城副塔、额外城墙折线马道与第二条屋顶/崖壁高空捷径。

### 6.2 统一 3D 体素画布与动态节点拼接流水线（`stormveil_castle/`）

为彻底消除多 `BuildingWorld` 拼缝封堵、平直廊桥悬空、符号图与真实体素脱节以及固定线性序列死板问题，类史东薇尔城生成器采用 **统一 3D 体素画布 + 动态 3D 紧致宏格节点图 + 真实双轨体素寻路校验 + 自动修路兜底**：

1. **阶段 A：动态 3D 紧致宏格节点图（`generators/stormveil_castle/macro_graph.ts`）**
   - 根据 `(seed, sizeX, sizeY, sizeZ)` 划分 `3×3 .. 6×6` 零间隙紧密咬合宏格（单格 16..24m），按种子随机选择南/西/东外缘入口，向内生长不规则断崖城堡群落（非死板线性模板）。
   - 标高按单块 45° `slope_block` 可平滑直走的 `tierRise ∈ [4..7]` 逐级平滑分配（树边强制 `|Δtier| <= 1`），动态分配主城门、礼拜堂、高耸双钟塔、庭院、屋顶跑酷区、城墙、暗室、制高点 Boss 主殿与紧邻外缘的后山地下密室出口。
   - 自动识别跨深度空间回环（`depthGap >= 2`）生成单向门 / 踢落捷径梯，按支配关系配对支线与 Boss 锁钥（杜绝死锁），并在相邻高檐屋顶间编织高空跑酷边。
2. **阶段 B：统一 3D 体素画布与跨区开凿（`composite/canvas.ts` + `stormveil_castle/module_writers.ts`）**
   - 整座城堡在单一 `Uint8Array` 3D 体素画布内写入海崖基座、正门外平庭出生台地（绝不悬空）、后山崖底观景大拱门与各节点破败哥特建筑（复用 `architecture.ts` 的 `wallShell` 与 `prefabs/stormveil/helpers.ts` 的 `mottlingStone`），并维护 `slopeMask` 与 `ladderShaftMask` 防堵掩码保护斜坡净空与梯井贯通，最后一次刷写至单个分块 `BuildingWorld`（复用贪心网格、224m 粗 LOD、32m 物理分块与 RLE 存档）。
3. **阶段 C：主路 45° `slope_block` 斜坡 / 梯子修建与自动修路（`composite/navigation.ts`）**
   - 同高差边开凿 `3×4` 穿墙直道（门位自动砌两侧门框与门楣防止绕边偷渡）；跨高差边优先沿主轴铺设精准 45° `slope_block` 斜面块（`yawQuarter ∈ {0, 2}` 与 `entity/slope_block` 几何严格同源，平地直走无需跳跃），大高差/紧凑段或踢落捷径自动落经净空校验的靠墙爬梯；屋顶跑酷边铺设带真实可跳间隙的屋檐木挑板。
4. **阶段 D：双轨真实 3D 体素寻路校验 + 锁钥进度闭环 + 3D 路径可视化**
   - **步行轨（`walk`）**：直接读取真实 `Uint8Array` 体素 + 实测净空 `slope_block` + 梯子运行全局 3D BFS（`computeWalkReachability`）与独立 A*（`findVoxelPath`），任一节点未达即触发自动修路兜底并二次重验，强制保证 100% 宏节点、Boss 主殿与后山出口**无需跳跃即可步行抵达**。
   - **跑酷轨（`parkour`）**：开放水平 1..3 格、上 0..2 / 下 0..4 格且校验起跳弧线不撞头的跳跃边，验证全部屋顶跑酷线真实可跳通。
   - **逻辑进度校验**：经通用 `composition/diorama/progression.ts` 的 `verifyDioramaProgression` 二次校验单向门与锁钥先后顺序无死锁；所有验证通过的 3D 折线（`VerifiedPathSpec`）同步输出至「箱庭游玩」模式的 3D 连通路径调试叠加层。

### 6.3 独立沙盘与大世界嵌合

- 蓝图产出标准 `externalPortals`：
  - `entry_front`（`role: 'entry'`，位于正门前庭低地，朝向 `-z`）
  - `exit_rear_lower`（`role: 'exit_lower'`，位于主殿后方崖底暗道出口，朝向 `+z`，`targetHint: 'lake_basin'`）
- **独立游玩时**：`exit_rear_lower` 出口处配置一处观景崖台 + 传送碑（`teleport`），让玩家打完 Boss 穿过地底暗道走出悬崖后有完整的到达反馈与回城手段。
- **嵌入大世界时**：外层世界装配器读取 `blueprint.externalPortals`，将下一张区域箱庭（如湖区低地）的入口对齐到 `exit_rear_lower` 的世界坐标与朝向，实现无缝立体衔接。

---

## 7. 存档兼容方案（v22 → v23）

将 `SAVE_FORMAT_VERSION` 由 `22` 推进至 `23`（全部新增字段均为**可选 + 安全默认值**，任何 v22 及更早存档均可无损加载）：

1. **材质与道具**：
   - `SURFACE_MATERIAL_IDS` 仅末尾追加，旧档 `palette` 索引与名称 100% 兼容。
   - `BUILDING_PROP_KINDS` 仅末尾追加，旧档道具不受影响；未知道具依旧按条目跳过。
2. **交互物（`SavableInteractable`）**：
   - `PushDoorConfig` / `GateConfig` 新增可选字段 `oneWaySide`、`lockOpen`、`requiredKeyId`、`consumeKey`；旧档缺失时安全回退为双向无锁门。
   - `ChestConfig` 新增可选 `initialLoot`；已保存的箱子仍以 `entry.container` 为准。
   - 新增交互物种类 `kind: 'ladder'`（含 `climbHeight`、`initiallyDeployed`）；旧档无此条目，新档正常序列化/反序列化。
   - `InteractableSaveEntry` 新增可选 `unlocked?: boolean`（缺省 `false`）。
3. **角色（`SavableCharacter`）**：
   - 新增可选 `drops?: CharacterDropEntry[]`；旧档缺失视为 `undefined`（无额外掉落）。
   - 攀爬运行态 `ladder` 不入档（读档时角色安全处于常规站立/落地态）。
4. **箱庭（`SavableDiorama`）**：
   - `DioramaBlueprint` 新增可选 `size?: DioramaSizeSpec` 与 `externalPortals?: DioramaExternalPortal[]`；
   - `DioramaNode` 新增 `slope_block` 分支；
   - 旧档缺失上述字段安全回退 `undefined`，完全兼容。

---

## 8. 实施路线与验收清单

| 阶段 | 内容 | 验收方式 |
|---|---|---|
| **Phase 1** | 哥特材质（8 种）+ 装饰道具（9 种）+ 建筑原语（尖拱/垛口/飞扶壁/尖塔/风化） | 材质/道具/原语单测 + `pnpm type-check` |
| **Phase 2** | 单向门 + 锁钥门 + 钥匙物品 + 宝箱预置掉落 + 角色死亡掉落 + 梯子（含踢落与攀爬）+ 存档 v23 | 交互物行为单测 + 存档往返单测 + `pnpm type-check` |
| **Phase 3** | 箱庭 3D AABB 规划 + `slope_block` 节点 + 配方三轴尺寸与 `externalPortals` + 面板尺寸控件 | `plan.test.ts` / `blueprint.test.ts` / `world.test.ts` |
| **Phase 4** | 模块化预制体包注册表（`generators/prefabs/stormveil/` 11 类结构）并入展示模式 `terrain` 与 `interactables` | 预制体几何/吸附单测 + `modules.test.ts` |
| **Phase 5** | 类史东薇尔城生成器（`stormveil` 配方，含原型默认种子与多尺寸可达性自检）+ 文档与全量验证 | 多尺寸/多种子可达性单测 + 实体生成集成测试 + `pnpm verify` |
