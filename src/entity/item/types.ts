import type {Group, Vector3} from 'three'
import type {ItemDef} from '../../inventory/items.ts'
import type RAPIER from '@dimforge/rapier3d-compat'
import type {EntityInfoSource} from '../common/types/entity_info.ts'
import type {InteractionTarget} from '../../character/interaction/types.ts'

/** 由模式装配层提供居中的可见模型，掉落物系统不直接引用其他实体。 */
export type ItemModelFactory = (def: ItemDef) => {
    readonly group: Group
    readonly size: Vector3
    readonly dispose: () => void
}

/** 掉落物实例（固定传感器与独立可视模型） */
export interface DroppedItemEntity {
    id: number
    defId: string
    count: number
    mesh: Group
    readonly disposeModel: () => void
    readonly lift: number
    body: RAPIER.RigidBody
    /** 动画时间（只在物理步内累加，避免被渲染插值写回污染） */
    elapsed: number
    rowText: string
}

/** 掉落物存档条目 */
export interface SavableItemEntry {
    /** 运行时 id（仅序列化归属用，不写入存档字段） */
    id?: number
    defId: string
    count: number
    position: [number, number, number]
    quaternion: [number, number, number, number]
}

/** 掉落物实体系统公开接口 */
export interface ItemEntityContext extends EntityInfoSource {
    drop: (defId: string, count: number, x: number, y: number, z: number) => {id: number} | undefined
    getAll: () => readonly DroppedItemEntity[]
    getById: (id: number) => DroppedItemEntity | undefined
    collectInteractionTargets: (actorX: number, actorY: number, actorZ: number, out: InteractionTarget[]) => number
    activateInteraction: (key: string) => boolean
    /** 实体 tick：漂浮/自转动画（注册进 main.ts systems 后由物理循环调用） */
    preSync: (dt: number, time: number) => void
    /** 拾取回调：返回 true 表示已拾取（实体移除），false 表示背包满（实体保留） */
    setPickupHandler: (handler: (defId: string, count: number) => boolean) => void
    getSave: () => SavableItemEntry[]
    /** 批量恢复；返回与输入等长的 id 列表（未知物品 / 非法条目为 undefined） */
    loadSave: (items: readonly SavableItemEntry[]) => Array<number | undefined>
}
