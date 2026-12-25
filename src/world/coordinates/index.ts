import {REBASE_DISTANCE, REGION_SIZE} from './constants.ts'

interface Position {
    readonly x: number
    readonly y: number
    readonly z: number
}

export interface WorldPosition extends Position {
    readonly space: 'world'
}

export interface RuntimePosition extends Position {
    readonly space: 'runtime'
}

export interface RegionPosition extends Position {
    readonly space: 'region'
}

export interface RegionKey {
    readonly rx: number
    readonly rz: number
}

export interface OriginShift {
    readonly dx: number
    readonly dz: number
    readonly revision: number
}

export interface WorldCoordinates {
    readonly originRevision: number
    readonly originOffset: WorldPosition
    readonly regionSize: number
    readonly toWorld: (position: RuntimePosition) => WorldPosition
    readonly toRuntime: (position: WorldPosition) => RuntimePosition
    readonly splitWorld: (position: WorldPosition) => {readonly region: RegionKey; readonly local: RegionPosition}
    readonly joinWorld: (region: RegionKey, local: RegionPosition) => WorldPosition
    readonly rebaseIfNeeded: (focus: RuntimePosition, destination?: WorldPosition) => boolean
}

const validate = ({x, y, z}: Position): void => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) throw new RangeError('坐标必须为有限数')
}

export const worldPosition = (x: number, y: number, z: number): WorldPosition => {
    const position: WorldPosition = {space: 'world', x, y, z}
    validate(position)
    return position
}

/** 每个世界独立装配。平移端口必须同步完成，执行期间禁止查询或重新换原点。 */
export const createWorldCoordinates = (
    shift: (change: OriginShift) => void,
    regionSize = REGION_SIZE,
    threshold = REBASE_DISTANCE,
): WorldCoordinates => {
    if (!Number.isSafeInteger(regionSize) || regionSize <= 0 || !Number.isFinite(threshold) || threshold < regionSize) {
        throw new RangeError('分片边长须为正整数，换原点距离不得小于边长')
    }
    let origin = Object.freeze(worldPosition(0, 0, 0))
    let revision = 0
    let shifting = false
    const toWorld = ({x, y, z}: RuntimePosition): WorldPosition => worldPosition(x + origin.x, y, z + origin.z)
    const toRuntime = (position: WorldPosition): RuntimePosition => {
        validate(position)
        return {space: 'runtime', x: position.x - origin.x, y: position.y, z: position.z - origin.z}
    }
    const splitWorld: WorldCoordinates['splitWorld'] = position => {
        validate(position)
        const {x, y, z} = position
        const rx = Math.floor(x / regionSize)
        const rz = Math.floor(z / regionSize)
        return {region: {rx, rz}, local: {space: 'region', x: x - rx * regionSize, y, z: z - rz * regionSize}}
    }
    const joinWorld: WorldCoordinates['joinWorld'] = ({rx, rz}, {x, y, z}) => {
        if (!Number.isSafeInteger(rx) || !Number.isSafeInteger(rz) || x < 0 || x >= regionSize || z < 0 || z >= regionSize) {
            throw new RangeError('区号或局部位置越界')
        }
        return worldPosition(rx * regionSize + x, y, rz * regionSize + z)
    }
    const rebaseIfNeeded: WorldCoordinates['rebaseIfNeeded'] = (focus, destination) => {
        if (shifting) throw new Error('禁止重入换原点流程')
        validate(focus)
        if (!destination && focus.x * focus.x + focus.z * focus.z < threshold * threshold) return false
        const target = destination ?? toWorld(focus)
        // 就近选整区锚点，避免负方向贴近区界时反复触发。
        const next = Object.freeze(worldPosition(
            Math.round(target.x / regionSize) * regionSize || 0,
            0,
            Math.round(target.z / regionSize) * regionSize || 0,
        ))
        if (next.x === origin.x && next.z === origin.z) return false
        shifting = true
        try {
            shift({dx: origin.x - next.x, dz: origin.z - next.z, revision: revision + 1})
            origin = next
            revision++
            return true
        } finally {
            shifting = false
        }
    }
    return {
        get originRevision() { return revision },
        get originOffset() { return origin },
        regionSize, toWorld, toRuntime, splitWorld, joinWorld, rebaseIfNeeded,
    }
}
