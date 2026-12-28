import type {Group, Vector3} from 'three'

export interface RuntimeLimbChain {
    readonly id: string
    readonly joints: readonly Group[]
    readonly end: Group
    readonly contactOffset: Vector3
    readonly reachableLength: number
    solve(worldTarget: Vector3, worldNormal: Vector3, weight: number, alignDistal?: boolean): void
}
