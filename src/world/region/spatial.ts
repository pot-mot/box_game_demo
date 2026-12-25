import type {RegionKey} from '../coordinates'
import {MAX_REGIONS_PER_FOOTPRINT} from '../constants.ts'

export interface Bounds {
    readonly minX: number
    readonly minZ: number
    readonly maxX: number
    readonly maxZ: number
}

export const regionId = ({rx, rz}: RegionKey): string => {
    if (!Number.isSafeInteger(rx) || !Number.isSafeInteger(rz)) throw new RangeError('区号非法')
    return `${rx},${rz}`
}

export const compareRegions = (a: RegionKey, b: RegionKey): number => a.rx - b.rx || a.rz - b.rz
export const compareIds = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0
export const regionAt = (x: number, z: number, size: number): RegionKey =>
    ({rx: Math.floor(x / size), rz: Math.floor(z / size)})

export const regionBounds = ({rx, rz}: RegionKey, size: number): Bounds => ({
    minX: rx * size, minZ: rz * size, maxX: (rx + 1) * size, maxZ: (rz + 1) * size,
})

/** 半开矩形恰好贴边时不占用邻区。 */
export const clipRegions = (bounds: Bounds, size: number): readonly {key: RegionKey; bounds: Bounds}[] => {
    const {minX, minZ, maxX, maxZ} = bounds
    const first = regionAt(minX, minZ, size)
    const endX = Math.ceil(maxX / size)
    const endZ = Math.ceil(maxZ / size)
    if (!Number.isSafeInteger(size) || size <= 0 || !(minX < maxX && minZ < maxZ)
        || ![first.rx, first.rz, endX, endZ].every(Number.isSafeInteger)
        || (endX - first.rx) * (endZ - first.rz) > MAX_REGIONS_PER_FOOTPRINT) throw new RangeError('空间范围非法或过大')
    const parts = []
    for (let rx = first.rx; rx < endX; rx++) {
        for (let rz = first.rz; rz < endZ; rz++) {
            const key = {rx, rz}
            const cell = regionBounds(key, size)
            parts.push({key, bounds: {
                minX: Math.max(minX, cell.minX), minZ: Math.max(minZ, cell.minZ),
                maxX: Math.min(maxX, cell.maxX), maxZ: Math.min(maxZ, cell.maxZ),
            }})
        }
    }
    return parts
}

/** 只用于自有的纯数据快照，防止后续修改输入影响已发布内容。 */
export const freezeData = <T>(data: T): T => {
    if (data !== null && typeof data === 'object' && !Object.isFrozen(data)) {
        for (const child of Object.values(data)) freezeData(child)
        Object.freeze(data)
    }
    return data
}
