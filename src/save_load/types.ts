import type {BoxConfig, BoxEntityContext, CollisionRecord} from '../entity/box/types'
import type {AreaConfig, AreaEntityContext} from '../entity/area/types'
import type {BaseTerrainConfig, TerrainContext} from '../entity/terrain/base/types'
import type {BuildingGeneratorContext, BuildingWorldSaveData} from '../entity/building_generator/types/index.ts'
import type {InteractableConfig, InteractableContext} from '../entity/interactable/types.ts'
import type {ItemEntityContext} from '../entity/item/types.ts'
import type {InventorySaveData} from '../inventory/types.ts'
import type {FragmentConfig, FragmentEntityContext} from '../entity/fragment/common/types'
import type {CharacterEntitySystem} from '../entity/character/physics/world.ts'
import type {DefenseProfile} from '../character/combat/defense.ts'
import type {DamageTypeProfile} from '../character/combat/damage_type.ts'
import type {EquipmentState} from '../character/equipment/types.ts'
import type {LockPointConfig} from '../character/lock_point.ts'
import type {StaminaConfig} from '../character/stamina/types.ts'
import type {CharacterDropEntry} from '../character/state/types.ts'
import type {DioramaOwner} from '../types/ownership_store.ts'
import type {DioramaContext, DioramaBlueprint} from '../composition/diorama/types.ts'
import type {SlopeBlockConfig} from '../entity/slope_block/validation.ts'
import type {SlopeBlockContext} from '../entity/slope_block/types.ts'

/** 当前存档格式版本：v3 起 character 的攻击配置由「技能槽 attackSlot」改为「武器 + 数值覆写 attack」；
 *  v4 起 character 增加基础防御 defense 与护甲装备 armor；
 *  v5 起 character 增加额外锁定点 lockPoints；
 *  v6 起 character 增加副手武器 offhand；
 *  v7 起 character 增加肢体组件装备 limb；
 *  v7 起新增 building_generator 实体（显式压缩体素 block 数据，均为可选字段，旧档加载时安全回退默认）；
 *  v8 起新增 interactable / item 实体与 play 背包 inventory、传送点 teleports（modeInfo.play），均为可选，旧档安全回退；
 *  v10 起 character 增加惯用手 handedness（可选，旧档安全回退右撇子）；
 *  v11 起 character 增加行为原点策略 originStrategy、漫游间隔 originInterval、追击半径 chaseLeashRadius（均可选，旧档安全回退默认）；
 * v12 起 character 增加基础攻击加成 baseAttack（可选，旧档安全回退 0/0）；
 * v13 起 5 种箱子变体（box/common、box/destruction、box/burning、box/magnet、box/elasticity）合并为统一 `box` 实体
 *  （`config` 携带可选特性对象），旧的 `box/*` 元素在加载时作为未知类型按元素粒度跳过；
 * v14 起 `area/water` 统一为 `area` 实体（`config` 携带几何 + 视觉材质 + 可选物理场），
 *  旧的 `area/water` 元素在加载时作为未知类型按元素粒度跳过；
 * v15 起 character 增加 AI 反应式举盾窗口 aiBlockDuration、举盾冷却 aiBlockCooldown（均可选，旧档安全回退默认）；
 * v16 起 character 增加体形计划 bodyFormId（可选，缺省 / 未知 id 安全回退 humanoid）；
 * v17 起 character 增加吐息模组 breathModuleId（可选，未知 id 安全视为未装备）。
 * v18 起 character 改用 `bodyFormId + bodyState + equipment`（limb/weapon/armor 分层）：
 *  删除顶层 attack / offhand / holdMode / handedness / armor / limb / breathModuleId。
 * v19 起 `bodyState` 使用 `attackModule`（跨体形攻击模组）；天然武器写入角色装备槽；
 *  缺失 / 非法武器槽加载时回填体形天然默认；不做旧 `holdMode` 语义迁移。
 * v20 起 character 增加飞行开关 flightEnabled 与体力基础配置 stamina（均可选，旧档安全回退默认）。
 * v21 起新增 diorama 实体（蓝图 + 根变换），可保存实体增加可选 owner，建筑世界存档增加可选 owner。
 * v22 起新增 slope_block 预制斜面块实体。
 * v23 起新增交互物单向门 / 锁钥门 / 梯子 / 宝箱预置掉落与解锁态、角色击败掉落物 drops、箱庭三轴尺寸与外部世界接口、斜面块节点（均可选，旧档安全回退）。
 * v24 起新增角色稳定出生键和游玩区域演化进度，旧档首次游玩时建立索引。
 */
export const SAVE_FORMAT_VERSION = 24

/** JSON-safe 坐标三元组 */
export type Vec3JSON = [number, number, number]
/** JSON-safe 四元数 */
export type QuatJSON = [number, number, number, number]

/** 碎片凸包几何数据（JSON-safe 版 FragmentData） */
export interface FragmentDataJSON {
    renderVertices: number[]
    renderIndices: number[]
    hullVertices: Vec3JSON[]
    hullFaces: number[][]
    centroid: Vec3JSON
    massRatio: number
    boxSize: Vec3JSON
}

// ── 各实体类型的存档格式 ──

/** 统一箱子存档：刚体配置 + 各特性可选运行态（存在即该特性启用） */
export interface SavableBox {
    type: 'box'
    config: BoxConfig
    position: Vec3JSON
    quaternion: QuatJSON
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
    /** 可破坏特性运行态（生命 / 碰撞恢复数据） */
    destructible?: {
        health?: number
        collisions?: CollisionRecord[]
        collisionHistory?: CollisionRecord[]
        cooldowns?: [number, number][]
    }
    /** 燃烧特性运行态（生命） */
    burning?: {health?: number}
    /** 弹性特性运行态（形变 / 形变速度） */
    elastic?: {
        def: [number, number, number]
        vel: [number, number, number]
    }
}

export interface SavableArea {
    type: 'area'
    config: AreaConfig
    position: Vec3JSON
    quaternion: QuatJSON
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
}

export interface SavableTerrain {
    type: 'terrain'
    config: BaseTerrainConfig
    position: Vec3JSON
    quaternion: QuatJSON
    heights: number[][]
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
}

export interface SavableFragment {
    type: 'fragment/common'
    config: FragmentConfig
    position: Vec3JSON
    quaternion: QuatJSON
    data: FragmentDataJSON
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
}

/** 建筑生成器：显式体素数据（palette + 每 chunk Base64 RLE），与生成器代码版本解耦 */
export interface SavableBuildingGenerator {
    type: 'building_generator'
    worlds: BuildingWorldSaveData[]
}

/** 交互物：显式配置 + 运行态（进度 / 开关 / 容器内容 / 生命） */
export interface SavableInteractable {
    type: 'interactable'
    config: InteractableConfig
    position: Vec3JSON
    yawQuarter: number
    progress: number
    target: number
    on: boolean
    /** 锁门是否已解锁（可选；旧档缺失回退 false） */
    unlocked?: boolean
    /** 容器内容（仅 chest；缺省 = 空容器） */
    container?: InventorySaveData
    health: number
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
}

/** 斜面块：配置含可选水平延伸倍数，旧档按 1:1 恢复。 */
export interface SavableSlopeBlock {
    type: 'slope_block'
    config: SlopeBlockConfig
    position: Vec3JSON
    quaternion: QuatJSON
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
}

export interface SavableDiorama {
    type: 'diorama'
    dioramaId: string
    blueprint: DioramaBlueprint
    seed: number
    origin: Vec3JSON
    yawQuarter: number
    /** 箱庭自身通常不带 owner（子实体各自携带） */
    owner?: DioramaOwner
}

export interface SavableItem {
    type: 'item'
    config: {defId: string; count: number}
    position: Vec3JSON
    quaternion: QuatJSON
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
}

export type SavableEntity = SavableBox | SavableArea | SavableTerrain
    | SavableFragment | SavableBuildingGenerator | SavableInteractable | SavableItem | SavableCharacter
    | SavableDiorama | SavableSlopeBlock

// ── 角色 ──

export interface CharacterSaveConfig {
    speed: number
    /** 基础跑速，旧配置缺省时按体形补齐。 */
    sprintSpeed?: number
    jumpHeight: number
    scale: number
    /** 体形计划 id（基础模组）：缺省 / 未知 id 加载时安全回退 humanoid */
    bodyFormId?: string
    /** 体形专属状态（通用 attackModule；人形额外 handedness） */
    bodyState?: Readonly<Record<string, string>>
    /** 装备状态（limb / weapon / armor 分层；槽位键 = kind:bodyPart） */
    equipment?: EquipmentState
    peaceStrategy?: 'patrol' | 'build'
    combatStrategy?: 'tactical' | 'aggressive' | 'cowardly'
    tendency: {
        tendencyId: 'hostileAll' | 'hostileExceptSelf' | 'hostileTo' | 'hostileExcept' | 'pacifist'
        targetFactions?: number[]
    }
    faction: number
    maxHealth: number
    loadCapacity?: number
    /** 基础防御（逐攻击类别固定减伤；缺省 = 0/0，旧存档无此字段时安全回退） */
    defense?: DefenseProfile
    /** 基础攻击加成（逐攻击类别，角色固有；缺省 = 0/0，旧存档无此字段时安全回退） */
    baseAttack?: DamageTypeProfile
    /** 额外锁定点（关节 id + 关节本地偏移；缺省 = 仅默认身体中心点，非法条目加载时安全剔除） */
    lockPoints?: LockPointConfig[]
    /** 韧性上界基础值（缺省 = 默认，旧存档无此字段时安全回退） */
    poiseMax?: number
    /** 受击后延迟开始回充（秒；缺省 = 默认，安全回退） */
    poiseRegenDelay?: number
    /** 韧性回充速率（/秒；缺省 = 默认，安全回退） */
    poiseRegenPerSec?: number
    /** 倒地时长（秒；缺省 = 默认，安全回退） */
    knockdownDuration?: number
    /** 起身时长（秒；缺省 = 默认，安全回退） */
    getUpDuration?: number
    isPlayer: boolean
    navEnabled?: boolean
    /** 该角色的 AI 是否启用：缺省 true；旧存档无此字段时安全回退 */
    aiEnabled?: boolean
    /**
     * 行为原点更新策略（持久化）：缺省 = resident（恒以初始原点为准）；
     * 旧存档无此字段时安全回退，非法值加载时安全丢弃。
     */
    originStrategy?: 'resident' | 'fighter' | 'hunter' | 'roamer'
    /** 漫游者原点更新间隔（秒）：缺省 = 20；旧存档无此字段时安全回退 */
    originInterval?: number
    /** 追击活动半径（m）：缺省 = 20；旧存档无此字段时安全回退 */
    chaseLeashRadius?: number
    /** AI 反应式举盾窗口时长（秒）：缺省 = 0.4；旧存档无此字段时安全回退 */
    aiBlockDuration?: number
    /** AI 反应式举盾冷却（秒）：缺省 = 1.2；旧存档无此字段时安全回退 */
    aiBlockCooldown?: number
    /** 近战 AI 收招后停顿秒数与耗尽后恢复比例（0～1）。 */
    aiMeleePause?: number
    aiResumeRatio?: number
    /** 是否允许飞行：缺省 false；旧存档无此字段时安全回退 */
    flightEnabled?: boolean
    /** 体力基础配置（上限 / 消耗 / 恢复；旧存档缺失回退默认） */
    stamina?: StaminaConfig
    /** 击败后掉落物品列表（可选；旧存档缺失无掉落） */
    drops?: readonly CharacterDropEntry[]
}

export interface SavableCharacter {
    spawnId?: string
    type: 'character'
    config: CharacterSaveConfig
    health: number
    position: Vec3JSON
    quaternion: QuatJSON
    /** 朝向角（度，0-360，0 = 世界 +Z 前方）；刚体 lockRotations 不参与旋转，朝向单独持久化 */
    facing?: number
    /** 箱庭归属（可选） */
    owner?: DioramaOwner
}

// ── 模式信息（强类型嵌套）──

export interface CameraInfoJSON {
    position: Vec3JSON
    rotate: Vec3JSON
}

export interface ModeInfoJSON {
    edit?: {
        cameraInfo?: CameraInfoJSON
    }
    play?: {
        cameraInfo?: CameraInfoJSON
        /** 玩家背包（可选；旧档缺失 = 空背包） */
        inventory?: InventorySaveData
        /** 已解锁传送点键（可选；旧档缺失 = 未解锁） */
        teleports?: string[]
        simulation?: import('../world').SimulationSave
    }
    boneEdit?: {
        cameraInfo?: CameraInfoJSON
    }
}

/** 完整存档数据结构 */
export interface SaveData {
    /** 存档格式版本（缺省视为 v1：character 位置为身体中心，加载时迁移） */
    version?: number
    entities: SavableEntity[]
    modeInfo?: ModeInfoJSON
}

// ── 存档模块使用的实体源访问接口 ──

/** 存档/读档所需的最小实体结构 */
export interface SaveLoadEntry {
    id?: number
    config: unknown
    body?: { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number } }
    mesh?: { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number } }
    health?: number
    def?: [number, number, number]
    vel?: [number, number, number]
    heights?: number[][]
}

/** 存档模块使用的实体源访问接口 */
export interface SaveLoadSource {
    getAll(): ReadonlyArray<SaveLoadEntry>
    add(config: unknown, x: number, y: number, z: number, quat?: { x: number; y: number; z: number; w: number }): { id: number }
    remove(id: number): void
    setHealth?(id: number, health: number): void
    setHeights?(id: number, heights: number[][]): void
}

/** EntityType → 具体 Context 类型的强类型映射 */
export type EntitySourceMap = {
    'box': BoxEntityContext
    'area': AreaEntityContext
    'fragment/common': FragmentEntityContext
    'character': CharacterEntitySystem
    'terrain': TerrainContext
    'building_generator': BuildingGeneratorContext
    'interactable': InteractableContext
    'item': ItemEntityContext
    'diorama': DioramaContext
    'slope_block': SlopeBlockContext
}
