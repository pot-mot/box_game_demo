import type {StormveilPrefabId} from '../prefabs/index.ts'
import type {
    DoorPlacementKind,
    PlacedDoorSpec,
    PlacedElevatorSpec,
    PlacedLadderSpec,
    PlacedPropSpec,
    PlacedSlopeSpec,
    SocketDir,
    Vec3Tuple,
    VerifiedPathCategory,
    VerifiedPathSpec,
} from '../composite/types.ts'

export type {
    DoorPlacementKind,
    PlacedDoorSpec,
    PlacedElevatorSpec,
    PlacedLadderSpec,
    PlacedPropSpec,
    PlacedSlopeSpec,
    SocketDir,
    Vec3Tuple,
    VerifiedPathCategory,
    VerifiedPathSpec,
}

export type CastleSpawnRole = 'player' | 'guard' | 'sniper' | 'ambush' | 'key_guard' | 'boss'

export type MacroTransitKind = 'corridor' | 'slope' | 'ladder' | 'elevator' | 'parkour_gap'

export interface PlacedCharacterSpec {
    readonly id: string
    readonly role: CastleSpawnRole
    readonly position: Vec3Tuple
    readonly dir: SocketDir
    readonly keyDropId?: string
    readonly ownerNodeId?: string
}

export interface PlacedChestSpec {
    readonly id: string
    readonly tier: 'rooftop' | 'tower' | 'vault' | 'boss'
    readonly position: Vec3Tuple
    readonly dir: SocketDir
    readonly ownerNodeId?: string
}

export interface PlacedBonfireSpec {
    readonly id: string
    readonly name: string
    readonly position: Vec3Tuple
    readonly ownerNodeId?: string
}

export interface PlacedTeleportSpec {
    readonly id: string
    readonly name: string
    readonly position: Vec3Tuple
    readonly ownerNodeId?: string
}

export interface PlacedBreakableSpec {
    readonly id: string
    readonly position: Vec3Tuple
    readonly ownerNodeId?: string
}

/** 物理交互箱体（可破坏木箱 / 燃烧火油桶 / 可推石块）落位 */
export interface PlacedPhysicsBoxSpec {
    readonly id: string
    readonly kind: 'crate_destructible' | 'burning_barrel' | 'heavy_block'
    readonly position: Vec3Tuple
    readonly ownerNodeId?: string
}

/** 场景拾取掉落物（屋顶跑酷/悬崖隐蔽奖励）落位 */
export interface PlacedPickupItemSpec {
    readonly id: string
    readonly defId: string
    readonly count: number
    readonly position: Vec3Tuple
    readonly ownerNodeId?: string
}

export interface ExternalPortalSpec {
    readonly id: string
    readonly role: 'entry' | 'exit_lower' | 'exit_side'
    readonly position: Vec3Tuple
    readonly dir: SocketDir
    readonly width: number
    readonly targetHint?: string
}

export interface MacroCastleNode {
    readonly id: string
    readonly gx: number
    readonly gz: number
    readonly role: StormveilPrefabId
    readonly buildingRecipe: string
    readonly tier: number
    readonly depth: number
    readonly variant: number
    readonly yawQuarter: 0 | 1 | 2 | 3
    readonly roofLadder: boolean
    readonly x0: number
    readonly z0: number
    readonly sizeX: number
    readonly sizeZ: number
    readonly sliceX0: number
    readonly sliceZ0: number
    readonly sliceSizeX: number
    readonly sliceSizeZ: number
    readonly floorY: number
    readonly roofY?: number
    readonly hub: Vec3Tuple
    readonly roofHub?: Vec3Tuple
}

export interface MacroCastleEdge {
    readonly id: string
    readonly fromId: string
    readonly toId: string
    readonly kind: 'open' | 'gate' | 'one_way' | 'locked' | 'kick_ladder' | 'parkour'
    readonly transit: MacroTransitKind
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
    readonly physicsBoxes: readonly PlacedPhysicsBoxSpec[]
    readonly pickups: readonly PlacedPickupItemSpec[]
    readonly externalPortals: readonly ExternalPortalSpec[]
    readonly verifiedPaths: readonly VerifiedPathSpec[]
    readonly connectivity: {
        readonly walkReachableCount: number
        readonly totalNodes: number
        readonly bossWalkReachable: boolean
        readonly exitWalkReachable: boolean
        readonly parkourPathsVerified: number
        readonly repairedEdges: number
    }
}
