import {DEFAULT_WALKER} from '../constants.ts'
import {worldPosition, type RegionKey} from '../coordinates'
import {boundaryId, createBoundaryRegistry, type BoundaryCrossing} from '../connection/boundary.ts'
import {clipRegions, compareIds, compareRegions, freezeData, regionId, type Bounds} from '../region/spatial.ts'
import {endpoint, splitRoute, verifyProgression, type RoutePart} from './routes.ts'
import type {PlanInput, RouteSection, WorldPlan} from './types.ts'

interface Cell {
    key: RegionKey
    fragments: {nodeId: string; bounds: Bounds}[]
    sections: RouteSection[]
    boundaryIds: string[]
}

interface CrossingRequest {
    crossing: BoundaryCrossing
    left: RoutePart
    right: RoutePart
}

export const planWorld = (input: PlanInput): WorldPlan => {
    const {worldId, seed, regionSize: size, startNodeId, walker = DEFAULT_WALKER} = input
    if (!worldId || !Number.isSafeInteger(seed) || !Number.isSafeInteger(size) || size <= 0
        || ![walker.diameter, walker.height, walker.maxGrade].every(n => Number.isFinite(n) && n > 0)) {
        throw new Error('世界参数非法')
    }
    const cells = new Map<string, Cell>()
    const cell = (key: RegionKey): Cell => {
        const id = regionId(key)
        const existing = cells.get(id)
        if (existing) return existing
        const created: Cell = {key: {...key}, fragments: [], sections: [], boundaryIds: []}
        cells.set(id, created)
        return created
    }
    for (const key of input.emptyRegions ?? []) cell(key)
    const nodes = structuredClone([...input.nodes]).sort((a, b) => compareIds(a.nodeId, b.nodeId))
    const byId = new Map(nodes.map(n => [n.nodeId, n]))
    if (nodes.length !== byId.size) throw new Error('节点编号重复')
    const indexed = nodes.map(node => {
        const {x, y, z} = node.anchor
        if (![x, y, z].every(Number.isFinite)) throw new Error('节点锚点非法')
        if (!node.nodeId || new Set(node.sockets.map(s => s.id)).size !== node.sockets.length
            || node.sockets.some(s => !s.id || s.width <= 0 || ![s.width, ...s.position].every(Number.isFinite))) {
            throw new Error('节点或出口非法')
        }
        const regions = clipRegions(node.bounds, size).map(({key, bounds}) => {
            cell(key).fragments.push({nodeId: node.nodeId, bounds})
            return key
        })
        return {...node, regions}
    })
    const connections = structuredClone([...input.connections]).sort((a, b) => compareIds(a.connectionId, b.connectionId))
    const requests = new Map<string, CrossingRequest[]>()
    const routes = connections.map((link, i) => {
        const {connectionId, width, kind, clearance} = link
        const from = endpoint(byId, link.from), to = endpoint(byId, link.to)
        if (!connectionId || connections[i - 1]?.connectionId === connectionId || !Number.isFinite(width)
            || width <= 0 || width > Math.min(from.socket.width, to.socket.width)
            || (kind !== 'river' && (width < walker.diameter || !Number.isFinite(clearance) || clearance < walker.height))) {
            throw new Error('连接编号、路宽或净空不合法')
        }
        const parts = splitRoute([from.point, ...link.via ?? [], to.point], size)
        const outward = (dir: typeof from.socket.dir, dx: number, dz: number): number => {
            switch (dir) {
                case '+x': return dx
                case '-x': return -dx
                case '+z': return dz
                case '-z': return -dz
            }
        }
        const first = parts[0], last = parts[parts.length - 1]
        if (outward(from.socket.dir, first.end.x - first.start.x, first.end.z - first.start.z) < 0
            || outward(to.socket.dir, last.start.x - last.end.x, last.start.z - last.end.z) < 0) {
            throw new Error('连接背离出口方向')
        }
        for (const part of parts) cell(part.key)
        for (let j = 1; j < parts.length; j++) {
            const left = parts[j - 1], right = parts[j]
            const a = left.key, b = right.key
            if (!compareRegions(a, b)) continue
            const id = boundaryId(worldId, a, b)
            const offset = a.rx === b.rx ? left.end.x - a.rx * size : left.end.z - a.rz * size
            const list = requests.get(id) ?? []
            if (list.some(r => r.crossing.connectionId === connectionId)) throw new Error('同一连接重复经过同一边界，请拆成独立连接')
            list.push({left, right, crossing: {connectionId, offset, elevation: left.end.y, width, kind}})
            requests.set(id, list)
        }
        return {link, parts}
    })
    const registry = createBoundaryRegistry(input, input.lockedBoundaries ?? [])
    const frontier = new Map<string, readonly BoundaryCrossing[]>()
    for (const {inside, outside, crossings} of input.frontier ?? []) {
        const id = boundaryId(worldId, inside, outside)
        if (!cells.has(regionId(inside)) || cells.has(regionId(outside)) || frontier.has(id)
            || input.lockedBoundaries?.some(b => b.id === id)) throw new Error('预留出口必须位于新规划的外围边界')
        frontier.set(id, crossings)
    }
    const resolved = new Set<string>()
    const regions = [...cells.values()].sort((a, b) => compareRegions(a.key, b.key))
    for (const region of regions) {
        const {rx, rz} = region.key
        for (const other of [{rx: rx - 1, rz}, {rx: rx + 1, rz}, {rx, rz: rz - 1}, {rx, rz: rz + 1}]) {
            const id = boundaryId(worldId, region.key, other)
            region.boundaryIds.push(id)
            if (resolved.has(id)) continue
            resolved.add(id)
            const list = requests.get(id) ?? []
            const edge = registry.resolve(region.key, other, frontier.get(id) ?? list.map(r => r.crossing))
            if (cells.has(regionId(other)) && edge.crossings.length !== list.length) throw new Error('旧边界存在未接续的连接')
            for (const {crossing, left, right} of list) {
                const fixed = edge.crossings.find(c => c.connectionId === crossing.connectionId)
                if (!fixed || fixed.kind !== crossing.kind || fixed.width !== crossing.width) throw new Error('连接与已固化边界冲突')
                const [a, b] = edge.regions
                const point = worldPosition(b.rx * size + (a.rx === b.rx ? fixed.offset : 0),
                    fixed.elevation, b.rz * size + (a.rz === b.rz ? fixed.offset : 0))
                left.end = right.start = point
            }
        }
        region.boundaryIds.sort(compareIds)
    }
    for (const {link, parts} of routes) {
        for (const {key, start, end} of parts) {
            const section = {connectionId: link.connectionId, start, end}
            const length = Math.hypot(start.x - end.x, start.z - end.z)
            if (link.kind !== 'river' && (!length || Math.abs(start.y - end.y) > walker.maxGrade * length
                || input.canTraverse?.(section, link) === false)) throw new Error('连接不可通行')
            cell(key).sections.push(section)
        }
    }
    verifyProgression(byId, connections, startNodeId)
    return freezeData({worldId, regionSize: size, seed, startNodeId, nodes: indexed, connections,
        boundaries: registry.all(), regions})
}
