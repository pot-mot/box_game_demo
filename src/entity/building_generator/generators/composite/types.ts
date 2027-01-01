import type {SlopeRunRatio} from '../../../common/types/slope.ts'
import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BuildingPropKind} from '../../props/kinds.ts'

export type Vec3Tuple = readonly [number, number, number]

export type SocketDir = '+x' | '-x' | '+z' | '-z'

/** 斜面块落位（与 entity/slope_block 几何严格对齐：yawQuarter 仅取 0 或 2） */
export interface PlacedSlopeSpec {
    readonly id: string
    readonly boxMin: Vec3Tuple
    readonly size: number
    readonly width: number
    readonly runRatio: SlopeRunRatio
    readonly riseDir: SocketDir
    readonly axis: 'x' | 'z'
    readonly yawQuarter: 0 | 2
    readonly origin: Vec3Tuple
    readonly material: SurfaceMaterialId
    readonly lowStand: Vec3Tuple
    readonly highStand: Vec3Tuple
    readonly edgeId?: string
    readonly fromNodeId?: string
    readonly toNodeId?: string
    readonly ownerNodeId?: string
}

export interface PlacedLadderSpec {
    readonly id: string
    readonly x: number
    readonly z: number
    readonly bottomY: number
    readonly topY: number
    readonly facingDir: SocketDir
    readonly yawQuarter: number
    readonly initiallyDeployed: boolean
    readonly bottomStand: Vec3Tuple
    readonly topStand: Vec3Tuple
    readonly ownerNodeId?: string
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
    readonly ownerNodeId?: string
}

export type DoorPlacementKind = 'gate' | 'one_way' | 'locked'

export interface PlacedDoorSpec {
    readonly id: string
    readonly kind: DoorPlacementKind
    readonly position: Vec3Tuple
    readonly spanAxis: 'x' | 'z'
    readonly dir: SocketDir
    readonly yawQuarter: number
    readonly width: number
    readonly height: number
    readonly oneWaySide?: '+z' | '-z'
    readonly requiredKeyId?: string
    readonly channel?: string
    readonly switchPos?: Vec3Tuple
    readonly ownerNodeId?: string
}

/** 装饰件表面吸附模式：地面站立 / 屋顶尖端 / 墙面背贴 / 吊顶悬挂 */
export type PropAttachmentMode = 'floor' | 'roof_top' | 'wall' | 'ceiling'

export interface PlacedPropSpec {
    readonly kind: BuildingPropKind
    readonly material: SurfaceMaterialId
    /** 体素格整数坐标（渲染中心位于 [x + 0.5, y + 0.5, z + 0.5]） */
    readonly position: Vec3Tuple
    readonly yawQuarter: number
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
