import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BuildingPropKind} from '../../props/kinds.ts'
import type {CastlePrefabId, CastleSocketDir} from '../castle_prefabs/types.ts'

export type Vec3Tuple = readonly [number, number, number]

/** 45° 斜面块落位（与 entity/slope_block 几何严格对齐：yawQuarter 仅取 0 或 2） */
export interface PlacedSlopeSpec {
    readonly id: string
    /** 占据的整数体素包围盒最小角 */
    readonly boxMin: Vec3Tuple
    /** 斜面块整数边长（高差 = 水平跨度 = 宽度） */
    readonly size: number
    /** 爬升朝向（从低端到高端的方向） */
    readonly riseDir: CastleSocketDir
    /** 对应 SlopeBlockConfig.axis */
    readonly axis: 'x' | 'z'
    /** 对应 SlopeBlockNode.yawQuarter（0 或 2） */
    readonly yawQuarter: 0 | 2
    /** 对应 SlopeBlockNode.position（实体低角原点） */
    readonly origin: Vec3Tuple
    readonly material: SurfaceMaterialId
    /** 低端平地衔接点（可站立坐标） */
    readonly lowStand: Vec3Tuple
    /** 高端平地衔接点（可站立坐标） */
    readonly highStand: Vec3Tuple
}

export interface PlacedLadderSpec {
    readonly id: string
    readonly x: number
    readonly z: number
    readonly bottomY: number
    readonly topY: number
    /** 梯子朝向（指向角色攀爬所在一侧） */
    readonly facingDir: CastleSocketDir
    readonly yawQuarter: number
    readonly initiallyDeployed: boolean
    readonly bottomStand: Vec3Tuple
    readonly topStand: Vec3Tuple
}

export interface PlacedElevatorSpec {
    readonly id: string
    readonly x: number
    readonly z: number
    readonly bottomY: number
    readonly topY: number
    readonly channel: string
    readonly bottomStand: Vec3Tuple
    readonly topStand: Vec3Tuple
    readonly lowSwitchPos: Vec3Tuple
    readonly highSwitchPos: Vec3Tuple
}

export type CastleDoorPlacementKind = 'gate' | 'one_way' | 'locked'

export interface PlacedDoorSpec {
    readonly id: string
    readonly kind: CastleDoorPlacementKind
    readonly position: Vec3Tuple
    readonly spanAxis: 'x' | 'z'
    /** 门槽位朝向（用于人口装配计算实体 yaw 与单向门朝向） */
    readonly dir: CastleSocketDir
    readonly yawQuarter: number
    readonly width: number
    readonly height: number
    /** 单向开启侧（门局部 +z / -z） */
    readonly oneWaySide?: '+z' | '-z'
    readonly requiredKeyId?: string
    readonly channel?: string
    readonly switchPos?: Vec3Tuple
}

export interface PlacedPropSpec {
    readonly kind: BuildingPropKind
    readonly material: SurfaceMaterialId
    readonly position: Vec3Tuple
    readonly yawQuarter: number
}

export type CastleSpawnRole = 'player' | 'guard' | 'sniper' | 'ambush' | 'key_guard' | 'boss'

export interface PlacedCharacterSpec {
    readonly id: string
    readonly role: CastleSpawnRole
    readonly position: Vec3Tuple
    readonly dir: CastleSocketDir
    readonly keyDropId?: string
}

export interface PlacedChestSpec {
    readonly id: string
    readonly tier: 'rooftop' | 'tower' | 'vault' | 'boss'
    readonly position: Vec3Tuple
    readonly dir: CastleSocketDir
}

export interface PlacedBonfireSpec {
    readonly id: string
    readonly name: string
    readonly position: Vec3Tuple
}

export interface PlacedTeleportSpec {
    readonly id: string
    readonly name: string
    readonly position: Vec3Tuple
}

export interface PlacedBreakableSpec {
    readonly id: string
    readonly position: Vec3Tuple
}

export interface ExternalPortalSpec {
    readonly id: string
    readonly role: 'entry' | 'exit_lower' | 'exit_side'
    readonly position: Vec3Tuple
    readonly dir: CastleSocketDir
    readonly width: number
    readonly targetHint?: string
}

export type VerifiedPathCategory = 'main' | 'parkour' | 'shortcut' | 'key_lock'

/** 经过真实 3D 体素网格双轨寻路验证通过的三维通行折线 */
export interface VerifiedPathSpec {
    readonly id: string
    readonly fromNodeId: string
    readonly toNodeId: string
    readonly category: VerifiedPathCategory
    readonly track: 'walk' | 'parkour'
    readonly points: readonly Vec3Tuple[]
}

export interface MacroCastleNode {
    readonly id: string
    readonly gx: number
    readonly gz: number
    readonly role: CastlePrefabId
    readonly tier: number
    readonly depth: number
    /** 节点在统一体素画布内的包围盒 */
    readonly x0: number
    readonly z0: number
    readonly sizeX: number
    readonly sizeZ: number
    /** 节点主地面可站立 Y 坐标（实心地板位于 floorY - 1） */
    readonly floorY: number
    /** 节点可站立屋顶 / 城墙马道 Y 坐标（若存在） */
    readonly roofY?: number
    /** 节点主枢纽可站立锚点（所有连通寻路均以此点为验证点） */
    readonly hub: Vec3Tuple
    /** 节点屋顶可站立锚点（供跑酷轨验证） */
    readonly roofHub?: Vec3Tuple
}

export interface MacroCastleEdge {
    readonly id: string
    readonly fromId: string
    readonly toId: string
    readonly kind: 'open' | 'gate' | 'one_way' | 'locked' | 'kick_ladder' | 'parkour'
    readonly requiredKeyId?: string
}

export interface StormveilCompositeLayout {
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
    readonly seed: number
    readonly nodes: readonly MacroCastleNode[]
    readonly edges: readonly MacroCastleEdge[]
    readonly slopes: readonly PlacedSlopeSpec[]
    readonly ladders: readonly PlacedLadderSpec[]
    readonly elevators: readonly PlacedElevatorSpec[]
    readonly doors: readonly PlacedDoorSpec[]
    readonly props: readonly PlacedPropSpec[]
    readonly characters: readonly PlacedCharacterSpec[]
    readonly chests: readonly PlacedChestSpec[]
    readonly bonfires: readonly PlacedBonfireSpec[]
    readonly teleports: readonly PlacedTeleportSpec[]
    readonly breakables: readonly PlacedBreakableSpec[]
    readonly externalPortals: readonly ExternalPortalSpec[]
    /** 全部经真实 3D 体素寻路验证通过的三维折线（供单测断言与箱庭游玩可视化） */
    readonly verifiedPaths: readonly VerifiedPathSpec[]
    /** 双轨真实体素校验汇总 */
    readonly connectivity: {
        readonly walkReachableCount: number
        readonly totalNodes: number
        readonly bossWalkReachable: boolean
        readonly exitWalkReachable: boolean
        readonly parkourPathsVerified: number
        readonly repairedEdges: number
    }
}
