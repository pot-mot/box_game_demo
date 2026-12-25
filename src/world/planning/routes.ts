import {worldPosition, type RegionKey, type WorldPosition} from '../coordinates'
import {MAX_REGIONS_PER_FOOTPRINT} from '../constants.ts'
import {regionAt} from '../region/spatial.ts'
import type {Connection, WorldNode} from './types.ts'

export interface RoutePart {
    readonly key: RegionKey
    start: WorldPosition
    end: WorldPosition
}

/** 用途经网格线的参数切割折线；边界上的折点按相邻段中点确定归属。 */
export const splitRoute = (points: readonly WorldPosition[], size: number): RoutePart[] => {
    const parts: RoutePart[] = []
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i]
        const dx = b.x - a.x, dz = b.z - a.z
        if (!Number.isFinite(Math.hypot(dx, dz, b.y - a.y)) || (dx === 0 && dz === 0)) throw new Error('路径段无效')
        const cuts = new Set([0, 1])
        const cut = (from: number, to: number): void => {
            const low = Math.floor(Math.min(from, to) / size)
            const high = Math.ceil(Math.max(from, to) / size)
            if (![low, high].every(Number.isSafeInteger) || high - low > MAX_REGIONS_PER_FOOTPRINT) throw new Error('路径过长')
            for (let k = low + 1; k < high; k++) cuts.add((k * size - from) / (to - from))
        }
        cut(a.x, b.x)
        cut(a.z, b.z)
        const at = (t: number) => worldPosition(a.x + dx * t, a.y + (b.y - a.y) * t, a.z + dz * t)
        let start = a
        for (const t of [...cuts].sort((x, y) => x - y).slice(1)) {
            const end = t === 1 ? b : at(t)
            const key = regionAt((start.x + end.x) / 2, (start.z + end.z) / 2, size)
            parts.push({key, start, end})
            start = end
        }
    }
    return parts
}

export const endpoint = (nodes: Map<string, WorldNode>, ref: Connection['from']) => {
    const node = nodes.get(ref.nodeId)
    const socket = node?.sockets.find(s => s.id === ref.socketId)
    if (!node || !socket) throw new Error('路径引用未知节点或出口')
    const [x, y, z] = socket.position
    return {socket, point: worldPosition(node.anchor.x + x, node.anchor.y + y, node.anchor.z + z)}
}

/** 只合并确实带回起点的钥匙。两条互锁的单向支路不能隔空交换钥匙。 */
export const verifyProgression = (nodes: Map<string, WorldNode>, links: readonly Connection[], start: string): void => {
    if (!nodes.has(start)) throw new Error('起点不存在')
    interface Edge {
        readonly target: string
        readonly required: readonly string[]
    }
    const graph = new Map<string, Edge[]>()
    const add = (source: string, target: string, required: string[]): void => {
        const edges = graph.get(source) ?? []
        edges.push({target, required})
        graph.set(source, edges)
    }
    for (const link of links) {
        if (link.kind === 'river') continue
        const {from, to} = link
        const required = [endpoint(nodes, from).socket.requires, endpoint(nodes, to).socket.requires]
            .filter(key => key !== undefined)
        add(from.nodeId, to.nodeId, required)
        if (!link.oneWay) add(to.nodeId, from.nodeId, required)
    }
    const permanent = new Set(nodes.get(start)?.grants)
    const contains = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
        for (const key of b) if (!a.has(key)) return false
        return true
    }
    while (true) {
        const states = new Map<string, Set<string>[]>()
        const queue = [{id: start, keys: permanent}]
        const back = new Map<string, string[]>()
        const initial = permanent.size
        for (const {id, keys} of queue) {
            const seen = states.get(id) ?? []
            if (seen.some(previous => contains(previous, keys))) continue
            seen.push(keys)
            states.set(id, seen)
            if (id === start && keys.size > permanent.size) {
                for (const key of keys) permanent.add(key)
                break
            }
            for (const {target, required} of graph.get(id) ?? []) {
                if (!required.every(key => keys.has(key))) continue
                const grants = nodes.get(target)?.grants
                const next = grants?.some(key => !keys.has(key)) ? new Set([...keys, ...grants]) : keys
                queue.push({id: target, keys: next})
                if (keys === permanent) {
                    const sources = back.get(target) ?? []
                    sources.push(id)
                    back.set(target, sources)
                }
            }
        }
        if (permanent.size !== initial) continue
        const returns = new Set([start])
        for (const id of returns) for (const source of back.get(id) ?? []) returns.add(source)
        for (const [id, node] of nodes) {
            if (!node.minor && (!states.has(id) || !returns.has(id))) throw new Error(`主要节点无法往返：${id}`)
        }
        break
    }
}
