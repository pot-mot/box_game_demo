import type {SurfaceMaterialId} from '../../render/materials/index.ts'
import type {EntityInfoSource} from '../common/types/entity_info.ts'
import type {InteractionTarget} from '../../character/interaction/types.ts'
import type {WorldDamageTarget} from '../../character/combat/world_targets.ts'
import type {InventoryState, InventorySaveData} from '../../inventory/types.ts'
import type {InteractableKind, BreakableSource} from './kinds.ts'

/** 交互物基础配置（可存档） */
export interface InteractableBaseConfig {
    kind: InteractableKind
    /** 外观材质 */
    material: SurfaceMaterialId
    /** 视觉 / 碰撞尺寸 [宽, 高, 深]（米） */
    size: [number, number, number]
    /** 信号通道：开关发布、门 / 闸门 / 升降梯订阅；空串 = 不联动 */
    channel: string
}

/** 门 / 闸门可选的单向与锁钥通行约束 */
export interface DoorLockConfig {
    /**
     * 单向开启侧（门体局部坐标 Z 轴侧）：
     * '+z' 仅允许局部 z >= 0 一侧开启；'-z' 仅允许局部 z <= 0 一侧开启；缺省双向可开。
     */
    oneWaySide?: '+z' | '-z'
    /** 开启后永久保持开启（无法再次关闭；单向门默认视为开启后不可关闭） */
    lockOpen?: boolean
    /** 所需钥匙物品 defId（缺省 / 空串 = 无锁） */
    requiredKeyId?: string
    /** 使用钥匙开锁后是否消耗该钥匙（缺省 false） */
    consumeKey?: boolean
}

/** 宝箱预置战利品条目 */
export interface ChestLootEntry {
    readonly defId: string
    readonly count: number
}

export interface SavePointConfig extends InteractableBaseConfig {
    kind: 'save_point'
    name: string
}
export interface TeleportConfig extends InteractableBaseConfig {
    kind: 'teleport'
    name: string
}
export interface SwitchConfig extends InteractableBaseConfig {
    kind: 'switch'
    mode: 'toggle' | 'momentary'
}
export interface PushDoorConfig extends InteractableBaseConfig, DoorLockConfig {
    kind: 'push_door_single' | 'push_door_double'
    /** 开门方向（绕竖轴的 90° 偏航）：0..3 */
    hingeQuarter: number
}
export interface GateConfig extends InteractableBaseConfig, DoorLockConfig {
    kind: 'gate'
    /** 闸门垂直行程（米） */
    travel: number
    /** 移动速度（米/秒） */
    speed: number
}
export interface ChestConfig extends InteractableBaseConfig {
    kind: 'chest'
    /** 容量（物品实例个数上限） */
    capacity: number
    /** 可选预置战利品（存在时覆盖默认补给，仅首次创建时填入） */
    initialLoot?: readonly ChestLootEntry[]
}
export interface ElevatorConfig extends InteractableBaseConfig {
    kind: 'elevator'
    travel: number
    speed: number
}
export interface BreakableConfig extends InteractableBaseConfig {
    kind: 'breakable'
    health: number
    /** 可破坏本道具的攻击来源类别；命中不在列表内则无伤害 */
    breakableBy: readonly BreakableSource[]
}
export interface LadderConfig extends InteractableBaseConfig {
    kind: 'ladder'
    /** 攀爬高度（米，底端位于 base.y，顶端位于 base.y + climbHeight） */
    climbHeight: number
    /** 初始是否已放下；false 表示悬吊捷径梯，仅可在顶端交互踢落 */
    initiallyDeployed: boolean
}

export type InteractableConfig =
    | SavePointConfig
    | TeleportConfig
    | SwitchConfig
    | PushDoorConfig
    | GateConfig
    | ChestConfig
    | ElevatorConfig
    | BreakableConfig
    | LadderConfig

/** 单个交互物实例（运行时） */
export interface InteractableEntity {
    id: number
    config: InteractableConfig
    /** 视觉根（含可动子节点） */
    group: import('three').Group
    body: import('@dimforge/rapier3d-compat').RigidBody
    colliders: import('@dimforge/rapier3d-compat').Collider[]
    /** 动画进度 0..1（门扇开合 / 闸门升降 / 升降梯行程 / 梯子展开） */
    progress: number
    /** 目标进度（0 = 关/下，1 = 开/上） */
    target: number
    /** 开关当前状态 / 梯子是否已放下 / 存档点是否点燃 */
    on: boolean
    /** 锁闭门是否已用钥匙或单向解锁 */
    unlocked: boolean
    /** 升降梯：是否暂停（运行时，不进存档；false = 按 target 运行） */
    paused: boolean
    /** 容器内容（chest）：独立格位背包（俄罗斯方块布局）；其它类型为空背包 */
    container: InventoryState
    /** 生命（breakable） */
    health: number
    dead: boolean
    /** 本帧信号发布（momentary 释放用） */
    momentaryTimer: number
    /** 世界基准位置（闸门 / 升降梯 / 梯子的行程原点） */
    readonly base: {x: number; y: number; z: number}
    /** 上一帧动作进度（升降梯载客计算位移用） */
    lastProgress: number
    /** 外观资源释放（只释放几何 / 本地材质；共享表面材质不释放） */
    meshDispose: () => void
    rowText: string
}

/** 跨领域动作钩子 */
export type LadderEntry = 'bottom' | 'middle' | 'top'

export interface InteractableHooks {
    onSavePoint?: (e: InteractableEntity) => void
    onTeleport?: (e: InteractableEntity) => void
    onOpenChest?: (e: InteractableEntity) => void
    onBreak?: (e: InteractableEntity) => void
    /** 校验玩家背包是否持有指定钥匙物品 */
    hasKey?: (keyDefId: string) => boolean
    /** 消耗一把指定钥匙（仅 consumeKey = true 时调用） */
    consumeKey?: (keyDefId: string) => boolean
    /** 门被单向侧或锁钥阻挡时的提示钩子 */
    onBlocked?: (e: InteractableEntity, reason: 'wrong_side' | 'locked_key', requiredKeyId?: string) => void
    /** 门使用钥匙成功解锁时回调 */
    onUnlock?: (e: InteractableEntity, keyDefId: string) => void
    /** 玩家交互已放下的梯子：direction = 'up' 从底部向上，'down' 从顶部向下 */
    onUseLadder?: (e: InteractableEntity, direction: 'up' | 'down', entry: LadderEntry) => void
}

/** 行为运行期上下文 */
export interface InteractableRuntimeContext {
    setSignal: (channel: string, on: boolean) => void
    hooks: InteractableHooks
    despawn: (id: number) => void
    /** 发起交互者相对门体局部坐标 Z 轴的一侧（缺省表示编辑面板主动触发，绕过方向检查） */
    actorSide?: '+z' | '-z'
    /** 梯子交互端点（top / bottom） */
    ladderEnd?: LadderEntry
}

/** 交互物存档条目（显式字段，避免序列化本地引用） */
export interface InteractableSaveEntry {
    /** 运行时 id（仅序列化归属用，不写入存档字段） */
    id?: number
    config: InteractableConfig
    position: [number, number, number]
    yawQuarter: number
    progress: number
    target: number
    on: boolean
    /** 锁门是否已解锁（可选；旧档缺失回退 false） */
    unlocked?: boolean
    /** 容器内容（仅 chest 有意义；缺省 = 空容器） */
    container?: InventorySaveData
    health: number
}

/** 交互物实体系统公开接口（注册进 main.ts 的 systems，并作为交互提供者接入 play） */
export interface InteractableContext extends EntityInfoSource {
    readonly shiftOrigin: (dx: number, dz: number) => void
    add: (config: InteractableConfig, x: number, y: number, z: number, yawQuarter?: number) => {id: number}
    /** 主动激活（edit 面板 / 触发按钮） */
    activate: (id: number) => boolean
    setSignal: (channel: string, on: boolean) => void
    setHooks: (hooks: InteractableHooks) => void
    /** 每帧行为推进（由 preSync 调用） */
    update: (dt: number) => void
    /** 实体 tick：推进行为（注册进 main.ts systems 后由物理循环调用） */
    preSync: (dt: number, time: number) => void
    getAll: () => readonly InteractableEntity[]
    getById: (id: number) => InteractableEntity | undefined
    /** 交互提供者实现：收集当前玩家附近可交互目标 */
    collectInteractionTargets: (actorX: number, actorY: number, actorZ: number, out: InteractionTarget[]) => number
    /** 交互提供者实现：按目标键激活 */
    activateInteraction: (key: string) => boolean
    /** 可破坏道具目标提供（供战斗执行器查询） */
    collectBreakableTargets: () => readonly WorldDamageTarget[]
    getSave: () => InteractableSaveEntry[]
    /** 批量恢复；返回与输入等长的 id 列表（非法条目为 undefined） */
    loadSave: (entries: readonly InteractableSaveEntry[]) => Array<number | undefined>
}


