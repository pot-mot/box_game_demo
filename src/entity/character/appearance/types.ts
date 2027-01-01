import type {Group, Mesh} from 'three'
import type {WeaponConfig} from '../../../character/weapon/catalog.ts'
import type {WeaponMeshConfig} from './weapon_mesh.ts'
import type {WeaponAttackBoxSpec} from '../../../character/weapon/mesh_config.ts'
import type {EquipmentMountSpec} from '../../../character/equipment/types.ts'
import type {TrackedBoxPart} from '../../../render/box_parts.ts'
import type {AttackPhaseName} from '../../../character/combat/attack_phases.ts'
import type {WeaponSwitchKind} from '../../../character/combat/types.ts'
import type {AttackSegment} from '../../../character/weapon/attack_chain.ts'
import type {HoldMode} from '../../../character/weapon/hold_mode.ts'
import type {Handedness} from '../../../character/handedness.ts'
import type {ResolvedArmorLoadout, ResolvedLimbLoadout} from '../../../character/armor/types.ts'
import type {BoxPartPalette} from '../../../render/box_parts.ts'
import type {BoneEventRecord} from '../../../skeleton/anim/types.ts'
import type {CharacterStateName} from '../../../character/state_machine/types.ts'

/** 角色配色 palette（方块人部件共享，见 render/box_parts） */
export type CharacterColorPalette = BoxPartPalette

/** 非激活武器槽的额外挂载配置（非人形多武器槽并存用，如狼口咬剑 + 爪刃） */
export interface ExtraWeaponSlotEquip {
    readonly slotId: string
    readonly mesh: WeaponMeshConfig
    readonly mountJointId?: string
    readonly mountRotation?: readonly [number, number, number]
    readonly mounts?: readonly EquipmentMountSpec<WeaponMeshConfig>[]
    /** 是否收到背部挂点（若模型有 backMount） */
    readonly stowed?: boolean
}

/** 武器装配：主手（右手）必备，副手（左手）仅单持 / 双持时提供 */
export interface WeaponEquipConfig {
    /** 主手武器网格；undefined = 空手（卸下） */
    readonly main: WeaponMeshConfig | undefined
    /** 主手是否挂背（收起武器 = true；缺省 = 握在主手） */
    readonly mainStowed?: boolean
    /** 副手武器网格（单持 / 双持；双手共持 / 收起挂背）；undefined = 无副手武器 */
    readonly offhand?: WeaponMeshConfig
    /** 副手是否挂背（双手共持 / 收起武器 = true；缺省 = 握在左手） */
    readonly offhandStowed?: boolean
    /** 主手武器挂点关节 id 覆盖（生物体形用；缺省 = 模型默认主挂点） */
    readonly mainMountJointId?: string
    /** 主手武器挂点局部旋转覆盖（生物体形用；缺省 = 握持屈角） */
    readonly mainMountRotation?: readonly [number, number, number]
    /** 副手武器挂点关节 id 覆盖（生物体形用；缺省 = 模型默认副挂点） */
    readonly offMountJointId?: string
    /** 主手逐骨骼节点挂载配置（多肢体天然武器） */
    readonly mainMounts?: readonly EquipmentMountSpec<WeaponMeshConfig>[]
    /** 主手攻击箱数组（显式声明优先；缺省由武器网格生成） */
    readonly mainAttackBoxes?: readonly WeaponAttackBoxSpec[]
    /** 副手攻击箱数组（显式声明优先；缺省由武器网格生成） */
    readonly offhandAttackBoxes?: readonly WeaponAttackBoxSpec[]
    /** 非当前激活槽位的额外实体武器渲染（非人形切模组时不丢失其他槽位装备） */
    readonly extraSlots?: readonly ExtraWeaponSlotEquip[]
}

/**
 * 体形渲染模型门面（**跨体形公共契约**）：世界主循环 / 近战执行器 / 动画系统只依赖这些成员，
 * 不感知具体体形。人形专属关节 getter 见 `forms/humanoid/types.ts` 的 `CharacterModel`；
 * 狼 / 马 / wyvern 各自实现本接口。
 */
export interface CreatureModel {
    readonly group: Group

    /** 关节 id → 关节 Group（骨骼层级，含武器挂点 / 受击 / 物理节点） */
    readonly jointGroups: ReadonlyMap<string, Group>
    /** 关节 id → 该关节上挂载的部件（仅外观/拾取；受击块不读取该几何） */
    readonly jointParts: ReadonlyMap<string, TrackedBoxPart>
    /** 物理碰撞块的半胶囊可视化 mesh（edit 模式显示；play 模式隐藏） */
    readonly colliderMeshes: readonly Mesh[]

    /** 装配武器（主手 + 可选副手，会先移除旧武器；offhandStowed = 副手挂背） */
    equipWeapon: (config: WeaponEquipConfig) => void
    /** 投掷离手期间由模型管理手持副本。阶段结束或中断时恢复。 */
    syncThrownWeapon?: (weapon: WeaponConfig, phase: AttackPhaseName | undefined) => void
    showDrinkProp?: (visible: boolean) => void

    /** 主手武器挂背 / 回手（仅换父节点，不重建几何；无此能力的体形可省略） */
    setMainStowed?: (stowed: boolean) => void

    /** 副手武器挂背 / 回手（仅换父节点，不重建几何；无副手武器时可省略） */
    setOffhandStowed?: (stowed: boolean) => void

    /**
     * 切换惯用手：主 / 副手槽位内容互换、重挂武器挂点并重设非对称网格镜像。
     * 动作镜像由 clip 层按 handedness 处理（模型本身不播放动画）。无副手 / 单手体形可为空操作。
     */
    setHandedness?: (handedness: Handedness) => void

    /** 移除全部武器 */
    removeWeapon: () => void

    /** 装备护甲（人形能力；无护甲体形不实现） */
    equipArmor?: (loadout: ResolvedArmorLoadout) => void

    /** 移除全部护甲（人形能力） */
    removeArmor?: () => void

    /** 装备肢体组件（人形能力；无肢体体形不实现） */
    equipLimbs?: (loadout: ResolvedLimbLoadout) => void

    /** 通用装备外观同步（按体形槽位挂载外观；人形内部转 equipArmor/equipLimbs） */
    equipEquipmentState?: (state: import('../../../character/equipment/types.ts').EquipmentState) => void

    /** 移除全部肢体组件（人形能力） */
    removeLimbs?: () => void

    /** 当前武器命中检测标记点（null = 未装备），供 melee_executor 使用 */
    readonly weaponMesh: Mesh | null

    /** 当前武器刀尖采样点（null = 未装备），供刀光轨迹使用 */
    readonly weaponTip: Mesh | null

    /** 当前武器模型根节点（null = 未装备），命中箱 OBB 的世界变换来源 */
    readonly weaponGroup: Group | null

    /** 当前装配的全部武器根，含多挂点及额外槽。换装后重新读取。 */
    readonly weaponGroups: readonly Group[]

    /** 当前武器攻击判定箱数组（每项绑定骨骼节点 + 局部坐标 / 旋转；空数组 = 未装备） */
    readonly weaponAttackBoxes: readonly WeaponAttackBoxSpec[]

    /** 原始几何中的主握把 Y 坐标（未装备 = 0），用于检视实际模型握点 */
    readonly weaponGripY: number
    /** 武器模型原点对齐主握把后，副握点沿本地 +Y 相对主握点的距离 */
    readonly weaponSupportGripOffset: number

    /** 副手武器命中检测标记点（null = 无副手；无副手能力的体形可省略） */
    readonly offhandWeaponMesh?: Mesh | null
    /** 副手武器刀尖采样点（null = 无副手） */
    readonly offhandWeaponTip?: Mesh | null
    /** 副手武器模型根节点（null = 无副手） */
    readonly offhandWeaponGroup?: Group | null
    /** 副手武器攻击判定箱数组（空数组 = 无副手） */
    readonly offhandWeaponAttackBoxes?: readonly WeaponAttackBoxSpec[]
    /** 副手握把中心在武器本地 Y 轴上的坐标（无副手 = 0） */
    readonly offhandWeaponGripY?: number

    /** 逐帧更新依赖骨骼变换的程序化部件（翅膜拉伸等；无此类部件时 undefined） */
    readonly updateDeform?: () => void

    /** 根据新调色板原地更新所有部位材质颜色（不重建几何体） */
    recolor: (palette: CharacterColorPalette) => void

    /** 释放所有几何体和材质 */
    dispose: () => void
}

/** 通用体形模型门面（跨体形公共契约） */
export type FormModel = CreatureModel

/** 人形模型：在通用门面之上要求副手 / 护甲 / 肢体 / 惯用手能力 */
export interface HumanoidModel extends FormModel {
    readonly setOffhandStowed: (stowed: boolean) => void
    readonly setHandedness: (handedness: Handedness) => void
    readonly equipArmor: (loadout: ResolvedArmorLoadout) => void
    readonly removeArmor: () => void
    readonly equipLimbs: (loadout: ResolvedLimbLoadout) => void
    readonly removeLimbs: () => void
    readonly offhandWeaponMesh: Mesh | null
    readonly offhandWeaponTip: Mesh | null
    readonly offhandWeaponGroup: Group | null
    readonly offhandWeaponAttackBoxes: readonly WeaponAttackBoxSpec[]
    readonly offhandWeaponGripY: number
}

/** 人形专属动画上下文：仅人形动画系统读取；非人形体形不携带 */
export interface HumanoidAnimationContext {
    /** 当前持握模式（决定上半身姿态组合与双持分支） */
    readonly holdMode: HoldMode
    /** 惯用手（决定主 / 副手槽位与动作镜像） */
    readonly handedness: Handedness
    /** 当前装备武器的 classId（支撑手预烘焙数据键；空手 = undefined） */
    readonly weaponClassId?: string
    /**
     * 各手持盾状态（主手 / 副手可能同时各持一盾，副手盾双手共持时挂背不计入）：
     * `blocking` 姿态据此决定举起哪只手臂；基础姿态据此校正所持盾的盾面朝向。
     */
    readonly shieldHands: Readonly<{main: boolean; off: boolean}>
}

/** 动画上下文，由 animation system 每帧传入（horizontalSpeed 用于行走步频变速与下落腿张开的体态随速度） */
export interface AnimationContext {
    /** 固定步仅更新骨架，渲染插值完成后统一刷新可变网格。 */
    readonly deferDeform?: boolean
    readonly stateTime: number
    /**
     * 当前状态配置时长（秒；仅倒地 / 起身这类可由角色属性配置时长的状态提供）。
     * 动画层据此按 `stateTime / stateDuration` 定位 clip 进度，保证手脚动作与状态根旋转同拍。
     */
    readonly stateDuration?: number
    /** 水平速度（m/s）：行走播放变速（步频随速度）、falling 腿张开随速度 */
    readonly horizontalSpeed: number
    readonly strideProgress?: number
    /** 空中攻击触地后才恢复地面步态。 */
    readonly attackGait?: 'air' | 'walking' | 'sprinting'
    /** 垂直速度（m/s，向上为正）：falling / 跳跃参数化 */
    readonly verticalSpeed?: number
    /** 梯身相邻横档的实际间距（米）。 */
    readonly rungSpacing?: number
    /** 朝向角速度（rad/s）：转向侧倾参数 */
    readonly turnRate?: number
    /** 瞄准方向（世界水平单位向量）：瞄准偏置参数 */
    readonly aimDirection?: {readonly x: number; readonly y: number; readonly z: number}
    /** 当前朝向 yaw（rad）：计算瞄准相对偏置 */
    readonly facingYaw?: number
    /** 冲击沿角色本地 X、Z 的分量，正 Z 指向角色前方。 */
    readonly impact?: {readonly side: number, readonly forward: number}
    /** 人形专属上下文（非人形体形缺省） */
    readonly humanoid?: HumanoidAnimationContext
    /**
     * 当前攻击段（仅 attacking 状态有效）—— 武器模组拥有的段定义：
     * id 作为动画键（段切换触发姿态混合）、时长/恢复/阶段/tilt 供攻击 clip 生成器使用。
     */
    readonly attackSegment: AttackSegment | undefined
    /** 已确认的下一段，只供后摇姿态衔接，不提前派发事件。 */
    readonly queuedAttack?: AttackSegment
    /** 当前攻击阶段名（仅在 attacking 状态有效，其他状态为 undefined） */
    readonly attackPhase: AttackPhaseName | undefined
    /** 当前阶段进度 0-1（phaseTimer / phaseDuration） */
    readonly attackPhaseProgress: number
    /** 攻击总进度 0-1（attackTimer / totalDuration） */
    readonly attackTotalProgress: number
    /** 当前阶段索引（与 attackSegment.phases 配套，越界表示全部阶段已完成） */
    readonly attackPhaseIndex: number
    /** 当前蓄力值 0-1（近战重击 / 远程蓄力；未蓄力 = 0） */
    readonly attackCharge: number
    /** 是否正冻结在蓄力锚点阶段（按住中）：为真时动画改为按蓄力值定位到攻击 clip 的蓄力段（近战抬手段 / 远程前段） */
    readonly attackHolding: boolean
    /** 是否持有武器（idle/walking 据此降低持械臂摆幅） */
    readonly weaponHeld: boolean
    /** 当前激活攻击模组 id（供兽形区分模组切换） */
    readonly attackModule?: string
    /** 武器 / 模组切换过渡进度 [0, 1]（undefined = 未处于切换过渡） */
    readonly weaponSwitchProgress?: number
    /** 武器 / 模组切换过渡类型 */
    readonly weaponSwitchKind?: WeaponSwitchKind
}

/** 攻击动画事件回调（hitbox_on/off → 近战命中窗口开关） */
export interface AppearanceSystemOptions {
    readonly onAttackEvent?: (record: BoneEventRecord) => void
}

/** 体形动画系统：世界主循环只调用 update */
export interface AppearanceSystem {
    /** 当前实际采样的步态相位，非移动动作不提供。 */
    readonly supportProgress?: number
    /** 实际采样的攻击姿态进度，包含蓄力和预输入衔接。 */
    readonly attackPoseProgress?: number
    update: (dt: number, model: CreatureModel, state: CharacterStateName, ctx: AnimationContext) => void
}
