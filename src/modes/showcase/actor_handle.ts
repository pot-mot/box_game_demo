import type {Group} from 'three'
import type {EquipmentState} from '../../character/equipment/types.ts'
import type {SharedWorld} from '../../physics/world.ts'
import type {NameLabel} from './label.ts'
import type {ActorStatus} from './actor.ts'
import type {ShowcaseDebugKind} from './actor_debug.ts'
import {BASE_CLIP_STATES, type BaseClipState} from '../../character/state_machine/state_names.ts'

/** 外观展示可切换的动作：全部非攻击基础状态（含游泳 / 漂浮 / 死亡 / 倒地等） */
export const SHOWCASE_ACTIONS: readonly BaseClipState[] = BASE_CLIP_STATES
export type ShowcaseAction = BaseClipState

/** 运行时校验面板回传值是否属于可切换动作 */
export const isShowcaseAction = (value: string): value is ShowcaseAction =>
    SHOWCASE_ACTIONS.some(action => action === value)

/** 模型与动作展台使用的角色控制接口。 */
export interface ShowcaseActorHandle {
    readonly id: number
    readonly anchor: Group
    /** 推进一帧 */
    update: (dt: number) => void
    /** 当前动作与计时器快照 */
    readonly status?: () => ActorStatus
    /** 切换基础动作，undefined 恢复攻击循环 */
    readonly setAction?: (action: ShowcaseAction | undefined) => void
    /** 只读时间轴拖动，定位当前动作内的秒数。 */
    readonly seekAction?: (time: number) => void
    /** 获取当前基础动作覆盖（undefined = 攻击循环） */
    readonly getAction?: () => ShowcaseAction | undefined
    /** 更新装备（护甲 / 肢体）；缺省不支持 */
    readonly setEquipment?: (equipment: EquipmentState) => void
    /** 获取当前装备状态 */
    readonly getEquipment?: () => EquipmentState
    /** 切换调试箱可见（物理碰撞箱 / 受击箱 / 攻击箱；缺省不支持） */
    readonly setDebugVisible?: (kind: ShowcaseDebugKind, on: boolean) => void
    /** 清空该角色生成的在飞弹丸（Tab 切换 / 离开展示时调用；缺省不支持） */
    readonly clearProjectiles?: () => void
    /** 立即清除全部刀光与攻击特效（Tab 切换隐藏角色时调用，避免特效悬空残留） */
    readonly clearEffects?: () => void
    /** 逐帧同步调试箱（在动画写完之后调用；缺省不支持） */
    readonly debugTick?: () => void
    /** 挂载头顶名称标签（label 资源句柄由本驱动器持有，随 dispose 统一回收） */
    attachLabel: (label: NameLabel) => void
    /** 控制头顶名称标签显隐（聚焦单角色时隐藏头顶描述） */
    readonly setLabelVisible?: (visible: boolean) => void
    /** 绑定足部贴地验证用的物理世界（聚焦时挂载 2×2 地板世界，取消时解绑） */
    readonly setGroundingWorld?: (world: SharedWorld | undefined) => void
    /** 聚焦模式下变暗/恢复（遍历材质透明度，含武器、标签与刀光） */
    setDimmed: (on: boolean) => void
    dispose: () => void
}
