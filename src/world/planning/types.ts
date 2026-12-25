import type {RegionKey, WorldPosition} from '../coordinates'
import type {BoundaryCrossing, BoundaryOptions, RegionBoundary} from '../connection/boundary.ts'
import type {Bounds} from '../region/spatial.ts'

export interface NodeSocket {
    readonly id: string
    readonly position: readonly [number, number, number]
    readonly dir: '+x' | '-x' | '+z' | '-z'
    readonly width: number
    readonly requires?: string
}

export interface WorldNode {
    readonly nodeId: string
    readonly anchor: WorldPosition
    readonly bounds: Bounds
    readonly sockets: readonly NodeSocket[]
    readonly grants?: readonly string[]
    readonly minor?: boolean
}

interface Endpoint {
    readonly nodeId: string
    readonly socketId: string
}

export interface Connection {
    readonly connectionId: string
    readonly from: Endpoint
    readonly to: Endpoint
    readonly kind: BoundaryCrossing['kind']
    readonly width: number
    readonly clearance: number
    readonly oneWay?: boolean
    readonly via?: readonly WorldPosition[]
}

export interface RouteSection {
    readonly connectionId: string
    readonly start: WorldPosition
    readonly end: WorldPosition
}

export interface RegionPlan {
    readonly key: RegionKey
    readonly fragments: readonly {readonly nodeId: string; readonly bounds: Bounds}[]
    readonly sections: readonly RouteSection[]
    readonly boundaryIds: readonly string[]
}

export interface WorldPlan {
    readonly worldId: string
    readonly regionSize: number
    readonly seed: number
    readonly startNodeId: string
    readonly nodes: readonly (WorldNode & {readonly regions: readonly RegionKey[]})[]
    readonly connections: readonly Connection[]
    readonly boundaries: readonly RegionBoundary[]
    readonly regions: readonly RegionPlan[]
}

export interface PlanInput extends BoundaryOptions {
    readonly nodes: readonly WorldNode[]
    readonly startNodeId: string
    readonly connections: readonly Connection[]
    readonly emptyRegions?: readonly RegionKey[]
    readonly lockedBoundaries?: readonly RegionBoundary[]
    /** 为尚未规划的相邻区预留出口，未来连接沿用同一编号和交点。 */
    readonly frontier?: readonly {
        readonly inside: RegionKey
        readonly outside: RegionKey
        readonly crossings: readonly BoundaryCrossing[]
    }[]
    readonly walker?: {readonly diameter: number; readonly height: number; readonly maxGrade: number}
    /** 装配层可注入实际地形、净空及障碍物检测。 */
    readonly canTraverse?: (section: RouteSection, connection: Connection) => boolean
}
