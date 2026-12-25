# 交互物子系统（entity/interactable/）

换原点时同步平移基准位置、支撑速度所用的上一步位置及单向门判侧使用的玩家位置，动画进度和相对行程保持不变。

交互物是 `entity/interactable/` 下的独立实体系统（`EntityInfoSource` + `EntityTickHandler`），在 `main.ts` 注册进 `systems` 与 `bodyProviders`，并作为 `InteractionProvider` 接入 play 交互。

## 约定

- 10 类交互物行为（新增 `ladder` 梯子，支持未放下时顶端踢落与顶/底端上下攀爬）+ 门/闸门单向约束（`oneWaySide` / `lockOpen`，开启后不可再关闭）与锁钥关系（`requiredKeyId` / `consumeKey` / `unlocked`）+ 宝箱预置战利品（`initialLoot`）+ 信号联动 + 可破坏战斗集成 + 程序化网格 + 编辑面板；实现 `InteractionProvider`（见 `src/character/interaction/interaction.md`）。
- **梯子方向与防隔墙交互**：梯子局部 `+Z`（世界 `(sin yaw, cos yaw)`）指向梯前开放空间；`collectInteractionTargets` 按局部坐标过滤，底端仅允许梯前开放侧触发、顶端允许后侧平台触发且限制横向范围，防止隔墙上梯；编辑面板 `InteractablePanel.vue` 保留既有 `climbHeight` / `initiallyDeployed`。
- 可破坏道具按来源类别（`BreakableSource` = melee/ranged/explosion/roll）过滤：角色系统 `registerWorldDamageTargets` 注册提供者，近战/远程/爆炸/翻滚命中路径投递，行为侧按 `breakableBy` 决定是否扣血。
- 外观经 `mesh_builder` 的 `add(geometry, material, ...)` 传入**共享表面材质**（`getSurfaceMaterial`）；行为层通过 `group.getObjectByName('door' | 'gate' | 'platform' | 'lid' | ...)` 取可动子节点。

## 陷阱

- 交互物碰撞体必须 `categoryCollisionGroups(group, mask, 'interactable')`（`interactable = 1<<12`）。
- 交互物可动件（门 / 闸门 / 升降梯）用 `kinematicPositionBased` body，视觉根保持基准、只移动具名子节点；**移动平台（闸门 / 升降梯）以 `setTranslation` 瞬移**（禁止 `setNextKinematicTranslation`，载客机制见 `src/entity/character/physics/physics.md`）。
- `meshDispose` 只释放 builder 登记的几何（共享材质不得 dispose）。

## 1. 类型

`kinds.ts`：

```ts
export const INTERACTABLE_KINDS = [
    'save_point', 'teleport', 'switch',
    'push_door_single', 'push_door_double', 'gate',
    'chest', 'elevator', 'breakable',
] as const
export type InteractableKind = typeof INTERACTABLE_KINDS[number]
export const INTERACTABLE_LABELS: Record<InteractableKind, string> = {...中文名...}
```

`types.ts`（判别式联合，配置可存档）：

```ts
export interface InteractableBaseConfig {
    kind: InteractableKind
    /** 外观材质 */
    material: SurfaceMaterialId
    /** 视觉/碰撞尺寸 [宽, 高, 深]（米） */
    size: [number, number, number]
    /** 信号通道：开关发布、门/闸门/升降梯订阅；空串 = 不联动 */
    channel: string
}

export interface SavePointConfig extends InteractableBaseConfig { kind: 'save_point'; name: string }
export interface TeleportConfig extends InteractableBaseConfig { kind: 'teleport'; name: string }
export interface SwitchConfig extends InteractableBaseConfig { kind: 'switch'; mode: 'toggle' | 'momentary' }
export interface PushDoorConfig extends InteractableBaseConfig { kind: 'push_door_single' | 'push_door_double' }
export interface GateConfig extends InteractableBaseConfig { kind: 'gate'; travel: number; speed: number }
export interface ChestConfig extends InteractableBaseConfig { kind: 'chest'; capacity: number }
export interface ElevatorConfig extends InteractableBaseConfig { kind: 'elevator'; travel: number; speed: number }
export interface BreakableConfig extends InteractableBaseConfig {
    kind: 'breakable'
    health: number
    /** 可破坏本道具的攻击来源类别；命中不在列表内则无伤害 */
    breakableBy: readonly BreakableSource[]
}

export type InteractableConfig =
    | SavePointConfig | TeleportConfig | SwitchConfig | PushDoorConfig
    | GateConfig | ChestConfig | ElevatorConfig | BreakableConfig

export const BREAKABLE_SOURCES = ['melee', 'ranged', 'explosion', 'roll'] as const
export type BreakableSource = typeof BREAKABLE_SOURCES[number]
```

每个配置提供一个 `defaultInteractableConfig(kind): InteractableConfig`（用于 edit 生成/面板回退），所有数值取自 `constants.ts`。

## 2. 运行时状态（`InteractableEntity`）

```ts
export interface InteractableEntity {
    id: number
    config: InteractableConfig
    group: Group              // 视觉根（含可动子节点）
    body: RAPIER.RigidBody    // fixed / kinematicPositionBased
    colliders: RAPIER.Collider[]
    /** 动画进度 0..1（门扇开合 / 闸门升降 / 升降梯行程） */
    progress: number
    /** 目标进度（0=关/下，1=开/上）；开关/信号驱动 */
    target: number
    /** 开关当前状态（switch） */
    on: boolean
    /** 容器内容（chest）——独立格位背包（俄罗斯方块布局，见背包文档） */
    container: InventoryState
    /** 生命（breakable） */
    health: number
    dead: boolean
    rowText: string
}
```

## 3. 行为接口（`behavior/`）

```ts
export interface InteractableBehavior {
    /** 是否可被玩家交互（默认 true；breakable=false） */
    interactable: boolean
    /** 交互提示；返回 undefined 表示当前不可交互 */
    prompt: (e: InteractableEntity) => string | undefined
    /** 玩家交互生效 */
    interact?: (e: InteractableEntity, ctx: InteractableRuntimeContext) => void
    /** 信号（channel on/off）到达 */
    onSignal?: (e: InteractableEntity, on: boolean, ctx: InteractableRuntimeContext) => void
    /** 每帧推进（动画、载客、破坏判定） */
    update: (dt: number, e: InteractableEntity, ctx: InteractableRuntimeContext) => void
    /** 受到攻击（仅 breakable 有效） */
    onAttacked?: (e: InteractableEntity, source: BreakableSource, amount: number, ctx: InteractableRuntimeContext) => void
}
```

`BEHAVIORS: Record<InteractableKind, InteractableBehavior>` 登记全部 9 类。

`InteractableRuntimeContext` 提供：`setSignal(channel, on)`、`hooks: InteractableHooks`（`onSavePoint` / `onTeleport` / `onOpenChest` / `onBreak`）、`despawn(id)`。跨领域动作一律经 `hooks` 注入（由 `main.ts` / play 侧提供），交互物领域不依赖角色 / 背包 / 地图模块。

> 载客不再经交互物领域的「玩家访问钩子」实现：移动平台只把自身速度注册进 `SharedWorld.movingSupports`，由角色系统按**物理接触**携带乘客（见 §6 / AGENTS 陷阱）。

## 4. 各类行为

| 类型 | 交互 | 行为要点 |
|------|------|----------|
| `save_point` | 交互 | 播放篝火点燃动画；回满血、记录重生点（世界坐标 + 朝向）、写 localStorage 存档（复用 `cacheSaveData`）；提示「点燃篝火」。已激活的点换色。 |
| `teleport` | 交互 | 打开地图/传送面板（见 `src/modes/play/play.md`）；自身注册为已知传送点；提示「传送」。 |
| `switch` | 交互 | `toggle`：翻转 `on` 并发布信号；`momentary`：交互按下置 on，交互结束/离开后置 off（用 progress 计时）。提示「开启/关闭」。 |
| `push_door_single` | 交互 | `target` 0↔1 切换，门扇绕**门轴**（较宽水平边，由尺寸自动判定：`w ≥ d` 沿 X 边、否则沿 Z 边）旋转 90°；`progress` 向 `target` 逼近；门完全打开时禁用碰撞体，关闭过程启用。提示「推开/关闭」。信号可远程驱动。 |
| `push_door_double` | 交互 | 双门扇对称旋转；其余同单推门。 |
| `gate` | 交互 | 垂直闸门沿 +Y 移动 `travel`；信号驱动；移动中的闸门碰撞体随视觉同步（kinematic body `setNextKinematicTranslation`）；关闭到位时实体挡路。提示「开启/关闭闸门」。 |
| `chest` | 交互 | 打开**双栏容器 UI**（玩家背包 ↔ 箱子，均为俄罗斯方块网格）：拖拽跨栏存取、双击快速转移；盖子开合动画。提示「打开箱子」。 |
| `elevator` | 交互 | 平台在两高度间往返（kinematic body）；乘客由角色系统按**物理接触**携带（平台把自身速度注册进 `SharedWorld.movingSupports`，角色系统对被支撑角色叠加支撑速度并随旋转 `ω·dt` 跟随）；**F 语义**：运行中→就地停止、已暂停→继续、停在端点→反向并运行。提示「上升/下降/停止/运行」。信号驱动设 `target` 并清除暂停。 |
| `breakable` | 无 | 不可交互；受攻击来源在 `breakableBy` 内时扣血；归零后播放碎裂（复用 `box` 可破坏特性的碎片系统或缩放消失），`despawn` 并掉落配置物资。 |

**信号总线**：`SignalBus` 是系统内 `Map<string, boolean>`；`switch`/`save_point` 可发布，门/闸门/升降梯订阅。同通道多个订阅者同时响应。加载存档后重建信号状态。

## 5. 可破坏道具与战斗集成

`breakable` 通过扩展战斗执行器接收伤害：

1. `character/combat/world_targets.ts` 声明来源类别常量：
   ```ts
   export const ATTACK_SOURCE_KINDS = ['melee', 'ranged', 'explosion', 'roll'] as const
   export type AttackSourceKind = typeof ATTACK_SOURCE_KINDS[number]
   ```
2. 新增世界受击目标接口（`character/combat/world_targets.ts`，纯类型）：
   ```ts
   export interface WorldDamageTarget {
       readonly key: number          // 全局唯一（如 -entityId）
       readonly x: number; readonly y: number; readonly z: number
       readonly hx: number; readonly hy: number; readonly hz: number
       readonly yaw: number
       readonly dead: boolean
       /** 命中：自行按 source 与 breakableBy 决定是否扣血；返回是否消费本次命中 */
       onAttacked: (source: AttackSourceKind, damageType: DamageType, amount: number, dirX: number, dirZ: number) => boolean
   }
   ```
3. `CharacterEntitySystem` 增加 `registerWorldDamageTargets(provider: () => readonly WorldDamageTarget[])`，`world.ts` 持有并在三个命中路径消费：
   - **近战** `melee_executor`：命中窗口内，除角色外的世界目标用 `obbIntersect(weaponOBB, yawOBB(target...))` 判定，命中调用 `onAttacked('melee', weapon.damageType, damage, dirX, dirZ)`。
   - **远程** `ranged_executor`：子弹每步与世界目标做 OBB/球相交，命中调用 `onAttacked('ranged', damageType, damage, ...)` 并按是否消费决定是否消失。
   - **爆炸** `explosion`：范围内世界目标调用 `onAttacked('explosion', ...)`。
   - **翻滚**：`world.ts` 在玩家 `rolling` 状态且处于无敌帧窗口内，对世界目标做胶囊近接判定，命中调用 `onAttacked('roll', 'physical', ROLL_BREAK_DAMAGE, dirX, dirZ)`。
4. `breakable` 行为在 `onAttacked` 中：
   - `source ∉ breakableBy` → 返回 false（不消费，例如子弹继续飞）；
   - 否则扣血，更新变色/抖动；归零 → `dead=true`，进入摧毁流程，返回 true。

> 该设计让「哪些攻击类型能破坏」由数据（`breakableBy`）决定，逻辑集中在交互物系统，战斗系统只负责投递来源与几何判定。

## 6. 视觉（`mesh.ts`）

- 复用 `entity/common/render/mesh_builder.ts` 的 `createMeshBuilder()` 构建立方体组合，材质取 `getSurfaceMaterial(config.material)`。
- 可动部件（门扇、闸门、升降梯平台、箱盖）作为 `group` 的子节点，行为只改子节点 local transform。
- 破坏后或销毁时 `builder.dispose()`；共享材质不得 dispose。

## 7. 物理

- `save_point` / `teleport` / `switch` / `chest`：固定 body（`fixed`），单个 cuboid collider，类别 `interactable`。
- `push_door_*` / `gate`：`kinematicPositionBased` body，开门 / 上升按进度移动；推门只切碰撞体，闸门以 `setTranslation` **瞬移**到位（见「移动平台载客」），完全打开时通过 collider setter 禁用碰撞。
- `elevator`：`kinematicPositionBased` 平台 collider，尺寸 = `size`，玩家可站立；以 `setTranslation` 瞬移。
- `breakable`：固定 body，cuboid collider，类别 `interactable`；破坏后移除 collider。
- 所有碰撞体必须 `categoryCollisionGroups(INTERACTABLE_COLLISION_GROUP, mask, 'interactable')`；`collision_category.ts` 新增类别位 `interactable = 1 << 12`，`physics/constants.ts` 新增 `INTERACTABLE_COLLISION_GROUP` 与掩码（与 ground / character / item / building 交互）。

### 移动平台载客（`SharedWorld.movingSupports`）

- 不再由交互物领域用 `config.size` 几何 / `PlayerAccess` 去猜「玩家是否站在平台上」——那是尺寸 / 轴 / 朝向敏感的脆弱做法。
- 移动平台（`gate` / `elevator` / 未来载具）用 `setTranslation` **瞬移**（**禁止** `setNextKinematicTranslation`：多物理子步下运动学体会把整帧位移压进首个子步、顶到乘客 → 上升抖动）。
- `setupInteractables` 每帧 `update` 按平台**实际位置 / 四元数差分**得到速度注册到 `SharedWorld.movingSupports`（静止写 0；`remove` 删除）。
- 角色系统 `checkGround` 记录**真实接触**的支撑刚体 handle（`state.physics.groundBodyHandle`，郊狼宽限不赋值）；`applySupportCarry(dt)` 在 `world.step` **之前**按平台位移 / `ω·dt` **平移乘客位姿**（**位置携带，不叠加速度**）。对**所有被支撑角色（含 AI）**生效。
- 关键：位置携带发生在步进前，平台与乘客同级对齐 → 步进时无穿透 → 碰撞解算不产生额外冲量。若改用「速度叠加」，会与运动学推挤叠加导致**上升双倍顶起抖动**。
- 好处：形状 / 尺寸 / 朝向 / 移动方向无关；上升不抖；下降不出现落 / 地循环；不影响跳跃与下落。

## 8. 存档

新增实体类型 `SavableInteractables`：

```ts
export interface SavableInteractable {
    type: 'interactable'
    config: InteractableConfig
    position: Vec3JSON
    yawQuarter: number
    progress: number
    target: number
    on: boolean
    container?: InventorySaveData   // chest 内容（缺省 = 空容器）
    health: number
}
```

- `save_load/validation.ts` 增加判别联合分支与逐 kind schema（`.catch` 回退默认配置）。
- `EntitySourceMap` 增加 `'interactable': InteractableContext`。
- 载入时未知 kind 条目丢弃；`container` 中未知 defId / 非法格位由 `inventoryFromSave` 安全处理。

## 9. 编辑面板（`ui/panel.ts`）

选中交互物后显示：类型（只读）、材质、尺寸、通道、按类型的专属参数（travel/speed/health/breakableBy 多选/name）、位置与 90° 偏航、删除，以及「触发交互」按钮（edit 主动触发）。

## 10. 测试

- `behavior/*.test.ts`：开关信号联动、门开合与碰撞禁用、闸门行程、升降梯 F 停 / 启 / 反向与提示、箱子存取、可破坏来源过滤与血量归零。
- `entity/character/physics/support_carry.test.ts`：移动支撑携带（位置携带随平台平移、未注册不携带）与**多物理子步上升无顶起抖动**回归（旧实现约 9cm 抖动）。
- `interactable/validation.test.ts`：存档往返、未知 kind / 未知物品 id 回退。
