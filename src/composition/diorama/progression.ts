export type ProgressionEdgeKind = 'open' | 'one_way' | 'key_locked' | 'switch_gated' | 'ladder_kickdown'

export interface ProgressionEdge {
    readonly from: string
    readonly to: string
    /** 通行条件：普通通行 / 单向（开启后双向） / 需指定钥匙 / 仅开启机关后 / 高位踢落梯 */
    readonly kind: ProgressionEdgeKind
    readonly keyId?: string
}

/** 风格无关的箱庭推进拓扑图（可用于任意含锁钥 / 单向捷径 / 踢落梯机制的箱庭配方） */
export interface DioramaProgressionGraph {
    readonly startNode: string
    readonly goalNode: string
    readonly exitNode?: string
    readonly nodes: readonly string[]
    readonly edges: readonly ProgressionEdge[]
    /** 在特定节点击败守卫/搜刮可获得的钥匙列表 */
    readonly keySources: Readonly<Record<string, readonly string[]>>
}

export interface ProgressionReport {
    readonly ok: boolean
    readonly reachableWithoutKeys: ReadonlySet<string>
    readonly reachableWithProgression: ReadonlySet<string>
    readonly goalReachable: boolean
    readonly exitReachable: boolean
    readonly issues: readonly string[]
}

/**
 * 确定性推进可达性校验（带锁钥 / 单向门 / 踢落梯状态不动点迭代 BFS）：
 * 验证玩家无需作弊即可从出生点推进至主目标节点（如 Boss 主殿），并在拿到对应钥匙后抵达出口节点。
 */
export const verifyDioramaProgression = (graph: DioramaProgressionGraph): ProgressionReport => {
    const visited = new Set<string>([graph.startNode])
    const keys = new Set<string>()
    const openedOneWays = new Set<number>()
    const collectKeysAt = (node: string): void => {
        for (const key of graph.keySources[node] ?? []) keys.add(key)
    }
    collectKeysAt(graph.startNode)

    /* 先计算无钥匙可达集（确保不需要钥匙就能推进到关键钥匙点与前期目标） */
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
    const goalReachable = visited.has(graph.goalNode)
    const exitReachable = graph.exitNode === undefined ? true : visited.has(graph.exitNode)
    if (!goalReachable) issues.push(`无法从起点 ${graph.startNode} 抵达目标节点 ${graph.goalNode}`)
    if (!exitReachable && graph.exitNode !== undefined) issues.push(`无法经推进闭环抵达出口节点 ${graph.exitNode}`)
    for (const edge of graph.edges) {
        if (edge.kind === 'key_locked' && !visited.has(edge.to)) {
            issues.push(`锁门目标节点 ${edge.to} 无法经推进闭环抵达（钥匙 ${edge.keyId ?? '无'}）`)
        }
    }

    return {
        ok: issues.length === 0,
        reachableWithoutKeys,
        reachableWithProgression: visited,
        goalReachable,
        exitReachable,
        issues,
    }
}
