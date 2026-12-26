import {EDGE_INTERVALS, WORLD_FORMAT} from '../constants.ts'
import {biomeHeight} from '../planning/biome.ts'
import type {RegionKey} from '../coordinates'
import {compareIds, compareRegions, freezeData, regionId} from '../region/spatial.ts'

export interface BoundaryCrossing {
    readonly connectionId: string
    readonly offset: number
    readonly elevation: number
    readonly width: number
    readonly kind: 'road' | 'bridge' | 'tunnel' | 'river'
}

export interface RegionBoundary {
    readonly id: string
    readonly formatVersion: number
    readonly revision: number
    readonly regions: readonly [RegionKey, RegionKey]
    readonly terrainEdge: readonly number[]
    readonly crossings: readonly BoundaryCrossing[]
}

export const orderedPair = (a: RegionKey, b: RegionKey): readonly [RegionKey, RegionKey] => {
    if (Math.abs(a.rx - b.rx) + Math.abs(a.rz - b.rz) !== 1) throw new RangeError('共享边界要求两区共边')
    return compareRegions(a, b) < 0 ? [a, b] : [b, a]
}

export const boundaryId = (worldId: string, a: RegionKey, b: RegionKey): string =>
    JSON.stringify([worldId, ...orderedPair(a, b).map(regionId)])

export interface BoundaryOptions {
    readonly worldId: string
    readonly seed: number
    readonly regionSize: number
    readonly heightAt?: (x: number, z: number, seed: number) => number
}

/** 已发布记录优先；端点按统一世界顶点复用，不能由后来的生成器重写。 */
export const createBoundaryRegistry = (options: BoundaryOptions, locked: readonly RegionBoundary[]) => {
    const {worldId, regionSize: size, seed, heightAt = biomeHeight} = options
    const edges = new Map<string, RegionBoundary>()
    const corners = new Map<string, number>()
    const sample = (a: RegionKey, b: RegionKey, previous?: readonly number[]): number[] => {
        const x = b.rx * size
        const z = b.rz * size
        return Array.from({length: EDGE_INTERVALS + 1}, (_, i) => {
            const offset = size * i / EDGE_INTERVALS
            const px = a.rx === b.rx ? x + offset : x
            const pz = a.rz === b.rz ? z + offset : z
            const key = `${px},${pz}`
            const known = corners.get(key)
            const value = previous ? previous[i] : known ?? heightAt(px, pz, seed)
            if (!Number.isFinite(value) || (known !== undefined && known !== value)) throw new Error('边界高程冲突')
            if (i === 0 || i === EDGE_INTERVALS) corners.set(key, value)
            return value
        })
    }
    const checkCrossings = (crossings: readonly BoundaryCrossing[]): void => {
        const ids = new Set<string>()
        for (const c of crossings) {
            if (!c.connectionId || ids.has(c.connectionId) || ![c.width, c.elevation, c.offset].every(Number.isFinite)
                || c.width <= 0 || c.offset < c.width / 2 || c.offset + c.width / 2 > size) {
                throw new Error('边界交点越界')
            }
            ids.add(c.connectionId)
        }
    }
    for (const edge of locked) {
        const [a, b] = edge.regions
        if (edge.id !== boundaryId(worldId, a, b) || compareRegions(a, b) >= 0 || edge.formatVersion !== WORLD_FORMAT
            || edges.has(edge.id) || edge.terrainEdge.length !== EDGE_INTERVALS + 1
            || !Number.isSafeInteger(edge.revision) || edge.revision < 1) throw new Error('共享边界记录非法')
        sample(a, b, edge.terrainEdge)
        checkCrossings(edge.crossings)
        edges.set(edge.id, freezeData(structuredClone(edge)))
    }
    const resolve = (first: RegionKey, second: RegionKey, requests: readonly BoundaryCrossing[]): RegionBoundary => {
        const [a, b] = orderedPair(first, second)
        const id = boundaryId(worldId, a, b)
        const existing = edges.get(id)
        if (existing) return existing
        checkCrossings(requests)
        const crossings = structuredClone([...requests]).sort((l, r) => l.offset - r.offset || compareIds(l.connectionId, r.connectionId))
        const edge: RegionBoundary = freezeData({
            id, formatVersion: WORLD_FORMAT, revision: 1, regions: [{...a}, {...b}],
            terrainEdge: sample(a, b), crossings,
        })
        edges.set(id, edge)
        return edge
    }
    return {resolve, all: () => [...edges.values()].sort((a, b) => compareIds(a.id, b.id))}
}
