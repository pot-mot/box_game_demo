export interface TopologyEdge {
    readonly from: string
    readonly to: string
    /** 通行条件：普通通行 / 单向（开启后双向） / 需指定钥匙 / 仅开启机关后 */
    readonly kind: 'open' | 'one_way' | 'key_locked' | 'switch_gated' | 'ladder_kickdown'
    readonly keyId?: string
}

export interface StormveilTopologyGraph {
    readonly startNode: string
    readonly bossNode: string
    readonly exitNode: string
    readonly nodes: readonly string[]
    readonly edges: readonly TopologyEdge[]
    /** 在特定节点击败守卫/搜刮可获得的钥匙列表 */
    readonly keySources: Readonly<Record<string, readonly string[]>>
}

export interface ReachabilityReport {
    readonly ok: boolean
    readonly reachableWithoutKeys: ReadonlySet<string>
    readonly reachableWithProgression: ReadonlySet<string>
    readonly bossReachable: boolean
    readonly exitReachable: boolean
    readonly issues: readonly string[]
}

/**
 * 确定性可达性校验（带锁钥/单向门/踢落梯状态迭代 BFS）：
 * 验证玩家无需作弊即可从出生点沿侧路/屋顶/正路抵达 Boss 主殿，击败 Boss 拿到密道钥匙后抵达后山低地出口。
 */
export const verifyStormveilReachability = (graph: StormveilTopologyGraph): ReachabilityReport => {
    const visited = new Set<string>([graph.startNode])
    const keys = new Set<string>()
    const openedOneWays = new Set<number>()
    const collectKeysAt = (node: string): void => {
        for (const key of graph.keySources[node] ?? []) keys.add(key)
    }
    collectKeysAt(graph.startNode)

    /* 先计算无钥匙可达集（确保不需要钥匙就能推进到关键钥匙点与 Boss） */
    const bfsNoKeys = (): Set<string> => {
        const seen = new Set<string>([graph.startNode])
        const queue = [graph.startNode]
        while (queue.length > 0) {
            const cur = queue.shift()!
            for (const edge of graph.edges) {
                if (edge.kind === 'key_locked' || edge.kind === 'switch_gated') continue
                if (edge.from === cur && !seen.has(edge.to)) {
                    seen.add(edge.to)
                    queue.push(edge.to)
                }
                if (edge.kind === 'open' && edge.to === cur && !seen.has(edge.from)) {
                    seen.add(edge.from)
                    queue.push(edge.from)
                }
            }
        }
        return seen
    }
    const reachableWithoutKeys = bfsNoKeys()

    /* 带钥匙与单向门解锁的不动点迭代 */
    let changed = true
    while (changed) {
        changed = false
        for (let i = 0; i < graph.edges.length; i++) {
            const edge = graph.edges[i]
            const canCross =
                edge.kind === 'open'
                || (edge.kind === 'one_way' && visited.has(edge.from))
                || (edge.kind === 'ladder_kickdown' && visited.has(edge.from))
                || (edge.kind === 'key_locked' && (edge.keyId === undefined || keys.has(edge.keyId)))
            if (!canCross) continue
            if (edge.kind === 'one_way' || edge.kind === 'ladder_kickdown') openedOneWays.add(i)
            if (visited.has(edge.from) && !visited.has(edge.to)) {
                visited.add(edge.to)
                collectKeysAt(edge.to)
                changed = true
            }
            if ((edge.kind === 'open' || edge.kind === 'key_locked' || openedOneWays.has(i)) && visited.has(edge.to) && !visited.has(edge.from)) {
                visited.add(edge.from)
                collectKeysAt(edge.from)
                changed = true
            }
        }
    }

    const issues: string[] = []
    const bossReachable = visited.has(graph.bossNode)
    const exitReachable = visited.has(graph.exitNode)
    if (!bossReachable) issues.push(`无法从起点 ${graph.startNode} 抵达 Boss 主殿 ${graph.bossNode}`)
    if (!exitReachable) issues.push(`无法经主殿与钥匙闭环抵达后山出口 ${graph.exitNode}`)

    return {
        ok: issues.length === 0,
        reachableWithoutKeys,
        reachableWithProgression: visited,
        bossReachable,
        exitReachable,
        issues,
    }
}
