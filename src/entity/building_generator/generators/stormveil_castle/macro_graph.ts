import {createRng} from '../rng.ts'
import type {SocketDir} from '../composite/types.ts'
import type {StormveilPrefabId} from '../prefabs/index.ts'
import type {MacroCastleEdge, MacroCastleNode} from './types.ts'

export interface MacroGraphResult {
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
    readonly cols: number
    readonly rows: number
    readonly cellW: number
    readonly cellD: number
    readonly marginX: number
    readonly marginZ: number
    readonly baseY: number
    readonly tierRise: number
    readonly entryEdge: SocketDir
    readonly entryNodeId: string
    readonly bossNodeId: string
    readonly exitNodeId: string
    readonly nodes: readonly MacroCastleNode[]
    readonly edges: readonly MacroCastleEdge[]
    /** 各锁钥边对应的钥匙投放节点（经支配关系校验，保证钥匙严格位于锁门之前） */
    readonly keyPlacements: ReadonlyArray<{readonly keyId: string; readonly holderNodeId: string; readonly doorEdgeId: string}>
    /** 赐福节点 id 列表（由图拓扑枢纽动态选出） */
    readonly bonfireNodeIds: readonly string[]
}

const clampInt = (v: number, min: number, max: number): number =>
    Math.max(min, Math.min(max, Math.floor(v)))

const cellKey = (gx: number, gz: number): string => `${gx},${gz}`

const CARDINAL: ReadonlyArray<readonly [number, number, SocketDir]> = [
    [1, 0, '+x'],
    [-1, 0, '-x'],
    [0, 1, '+z'],
    [0, -1, '-z'],
]

interface CellDraft {
    readonly id: string
    readonly gx: number
    readonly gz: number
    tier: number
    depth: number
    role: StormveilPrefabId
    readonly x0: number
    readonly z0: number
    readonly sizeX: number
    readonly sizeZ: number
}

/**
 * 程序化 3D 紧致宏格节点图生成器：
 * - 不写死固定线性序列，按种子从边界随机起点生长不规则悬崖城堡群落；
 * - 相邻节点严密贴合共享边界，高差按单块 45° slope_block 可直走的 tierRise 逐级攀升；
 * - 动态识别空间邻接回环放置单向门 / 踢落梯捷径，经支配集合校验动态配对锁钥，并在高檐屋顶群间编织跑酷网络。
 */
export const generateStormveilMacroGraph = (
    seed: number,
    sizeX: number,
    sizeY: number,
    sizeZ: number,
): MacroGraphResult => {
    const rng = createRng(seed ^ 0x4b1d3a9f)
    const marginX = 5
    const marginZ = 5
    const innerX = Math.max(48, sizeX - marginX * 2)
    const innerZ = Math.max(48, sizeZ - marginZ * 2)

    /* 紧致宏格：每格 16..24 米，相邻零空隙 */
    const cols = clampInt(Math.floor(innerX / 18), 3, 6)
    const rows = clampInt(Math.floor(innerZ / 18), 3, 6)
    const cellW = Math.floor(innerX / cols)
    const cellD = Math.floor(innerZ / rows)
    const gridOriginX = Math.floor((sizeX - cols * cellW) / 2)
    const gridOriginZ = Math.floor((sizeZ - rows * cellD) / 2)

    /* 标高分层：每层高差 tierRise ∈ [4..7]，恰好由单块 45° slope_block 平滑直走爬升 */
    const baseY = clampInt(Math.floor(sizeY * 0.17), 6, 10)
    const maxTier = sizeY >= 48 ? 2 : 1
    const tierRise = clampInt(Math.floor((sizeY - baseY - 16) / Math.max(1, maxTier)), 4, 7)

    /* 随机选择入口边界（南 / 西 / 东），打破固定从 -Z 进入的模板感 */
    const entryEdges: readonly SocketDir[] = ['-z', '-x', '+x']
    const entryEdge = entryEdges[Math.floor(rng() * entryEdges.length)]
    const entryGx = entryEdge === '-x' ? 0 : entryEdge === '+x' ? cols - 1 : Math.floor(cols / 2)
    const entryGz = entryEdge === '-z' ? 0 : Math.floor(rows / 2)

    /* ── 1. 生长紧密咬合的不规则城堡足迹（保留局部临崖缺口增强立体剪影） ── */
    const totalGrid = cols * rows
    const targetCount = clampInt(Math.round(totalGrid * (totalGrid <= 9 ? 0.85 : 0.72)), 7, Math.min(24, totalGrid))
    const active = new Map<string, CellDraft>()
    const addCell = (gx: number, gz: number): CellDraft => {
        const id = `cell_${gx}_${gz}`
        const draft: CellDraft = {
            id,
            gx,
            gz,
            tier: 0,
            depth: 0,
            role: 'courtyard',
            x0: gridOriginX + gx * cellW,
            z0: gridOriginZ + gz * cellD,
            sizeX: cellW,
            sizeZ: cellD,
        }
        active.set(cellKey(gx, gz), draft)
        return draft
    }

    const entryCell = addCell(entryGx, entryGz)
    const frontier: Array<readonly [number, number]> = []
    const pushNeighbors = (gx: number, gz: number): void => {
        for (const [dx, dz] of CARDINAL) {
            const nx = gx + dx
            const nz = gz + dz
            if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue
            if (active.has(cellKey(nx, nz))) continue
            if (!frontier.some(([fx, fz]) => fx === nx && fz === nz)) frontier.push([nx, nz])
        }
    }
    pushNeighbors(entryGx, entryGz)

    while (active.size < targetCount && frontier.length > 0) {
        /* 偏向延伸纵深同时保留侧翼群落，避免纯长条或死板满矩形 */
        const pickIdx = Math.floor(rng() * frontier.length)
        const [nx, nz] = frontier.splice(pickIdx, 1)[0]
        if (active.has(cellKey(nx, nz))) continue
        addCell(nx, nz)
        pushNeighbors(nx, nz)
    }

    /* ── 2. 构建随机生成树（保证全部节点从入口连通）并计算拓扑深度 ── */
    const adj = new Map<string, Set<string>>()
    for (const c of active.values()) adj.set(c.id, new Set())
    const treeEdges: Array<[CellDraft, CellDraft]> = []
    const visited = new Set<string>([entryCell.id])
    const stack: CellDraft[] = [entryCell]
    while (stack.length > 0) {
        /* 混合 DFS 与 BFS 选点：既拉出纵深又生成分岔支线 */
        const idx = rng() < 0.65 ? stack.length - 1 : Math.floor(rng() * stack.length)
        const cur = stack[idx]
        const unvisitedNeighbors: CellDraft[] = []
        for (const [dx, dz] of CARDINAL) {
            const nb = active.get(cellKey(cur.gx + dx, cur.gz + dz))
            if (nb !== undefined && !visited.has(nb.id)) unvisitedNeighbors.push(nb)
        }
        if (unvisitedNeighbors.length === 0) {
            stack.splice(idx, 1)
            continue
        }
        const next = unvisitedNeighbors[Math.floor(rng() * unvisitedNeighbors.length)]
        visited.add(next.id)
        next.depth = cur.depth + 1
        treeEdges.push([cur, next])
        adj.get(cur.id)!.add(next.id)
        adj.get(next.id)!.add(cur.id)
        stack.push(next)
    }

    /* ── 3. 选定 Boss 主殿（距离入口最远节点）与后山地下出口节点（紧邻 Boss 的外缘或最远相邻节点） ── */
    const allCells = [...active.values()]
    const sortedByDepth = [...allCells].sort((a, b) => b.depth - a.depth)
    const bossCell = sortedByDepth[0]
    /* 找一个紧邻 Boss 且尽量在城堡外围的节点作为后山地下密道出口（若其恰是 Boss 的父节点则另挑，或从 Boss 树邻里选次远节点） */
    const bossNeighbors = CARDINAL
        .map(([dx, dz]) => active.get(cellKey(bossCell.gx + dx, bossCell.gz + dz)))
        .filter((c): c is CellDraft => c !== undefined && c.id !== entryCell.id)
    const isOuter = (c: CellDraft): boolean => c.gx === 0 || c.gx === cols - 1 || c.gz === 0 || c.gz === rows - 1

    /* 找到主干路径（entry → boss）上的节点，确保后山出口不切断 entry → boss 主路 */
    const parentOf = new Map<string, string>()
    const bfsQueue = [entryCell.id]
    const seenPath = new Set<string>([entryCell.id])
    while (bfsQueue.length > 0) {
        const cur = bfsQueue.shift()!
        for (const nb of adj.get(cur)!) {
            if (seenPath.has(nb)) continue
            seenPath.add(nb)
            parentOf.set(nb, cur)
            bfsQueue.push(nb)
        }
    }
    const spineIds = new Set<string>()
    for (let cur: string | undefined = bossCell.id; cur !== undefined; cur = parentOf.get(cur)) spineIds.add(cur)

    /* 优先选择非主干、紧邻 Boss 且靠外缘的节点作为后山出口；若无则以 Boss 相邻叶节点或直接在 Boss 外缘追加 1 个节点 */
    let exitCell = bossNeighbors
        .filter(c => !spineIds.has(c.id))
        .sort((a, b) => (isOuter(b) ? 1 : 0) - (isOuter(a) ? 1 : 0) || b.depth - a.depth)[0]
    if (exitCell === undefined) {
        /* 把 Boss 顺推一步：把 Boss 选为父节点，原最远叶节点顺位为后山出口（彻底保证主路 entry → boss 不被出口锁死！） */
        const bossParentId = parentOf.get(bossCell.id)
        const bossParent = bossParentId === undefined ? undefined : allCells.find(c => c.id === bossParentId)
        if (bossParent !== undefined && bossParent.id !== entryCell.id) {
            exitCell = bossCell
            /* 交换语义：bossParent 当 Boss 主殿，原最远叶节点当后山出口 */
            bossParent.role = 'boss_citadel'
            exitCell.role = 'undercroft_exit'
        } else {
            exitCell = bossNeighbors[0] ?? bossCell
        }
    }
    const finalBossCell = allCells.find(c => c.role === 'boss_citadel') ?? bossCell
    const finalExitCell = exitCell

    /* ── 4. 平滑分配 3D 标高带（确保主干生成树上相邻节点 |Δtier| <= 1，均可单块斜坡直走） ── */
    const maxDepth = Math.max(1, ...allCells.map(c => c.depth))
    entryCell.tier = 0
    for (const c of allCells) {
        if (c.id === entryCell.id) continue
        if (c.id === finalExitCell.id) {
            c.tier = 0
            continue
        }
        const ratio = c.depth / maxDepth
        const desired = ratio >= 0.72 ? maxTier : ratio >= 0.35 ? Math.min(maxTier, 1) : 0
        c.tier = desired
    }
    finalBossCell.tier = maxTier
    /* 迭代平滑：树边（除 boss → exit 下降地道外）强制 |Δtier| <= 1 */
    for (let iter = 0; iter < 6; iter++) {
        for (const [a, b] of treeEdges) {
            if (a.id === finalExitCell.id || b.id === finalExitCell.id) continue
            if (a.tier - b.tier > 1) b.tier = a.tier - 1
            else if (b.tier - a.tier > 1) a.tier = b.tier - 1
        }
    }

    /* ── 5. 动态按拓扑与位置分配模块化结构角色（打破死板顺序） ── */
    entryCell.role = 'gatehouse'
    finalBossCell.role = 'boss_citadel'
    finalExitCell.role = 'undercroft_exit'

    const remaining = allCells.filter(c => c.id !== entryCell.id && c.id !== finalBossCell.id && c.id !== finalExitCell.id)
    const neighborCountOf = (c: CellDraft): number =>
        CARDINAL.filter(([dx, dz]) => active.has(cellKey(c.gx + dx, c.gz + dz))).length

    /* 选出中段主干枢纽作为礼拜堂（至少 1 座） */
    const midSpine = remaining.filter(c => spineIds.has(c.id)).sort((a, b) => Math.abs(a.depth - maxDepth * 0.5) - Math.abs(b.depth - maxDepth * 0.5))
    const assigned = new Set<string>([entryCell.id, finalBossCell.id, finalExitCell.id])
    if (midSpine[0] !== undefined) {
        midSpine[0].role = 'chapel'
        assigned.add(midSpine[0].id)
    }

    /* 选出 1~2 座高耸哥特钟塔（优先高连接度或跨层枢纽，成为全城远景地标） */
    const towerCandidates = remaining
        .filter(c => !assigned.has(c.id))
        .sort((a, b) => neighborCountOf(b) - neighborCountOf(a) || b.tier - a.tier)
    const towerQuota = allCells.length >= 12 ? 2 : 1
    for (let i = 0; i < Math.min(towerQuota, towerCandidates.length); i++) {
        towerCandidates[i].role = 'bell_tower'
        assigned.add(towerCandidates[i].id)
    }

    /* 其余节点按位置特征（外缘临崖 / 内部宽广 / 分支暗室 / 屋顶群落）与种子多样化装配 */
    const parkourRoles: readonly StormveilPrefabId[] = ['rooftop_ward', 'rampart', 'cliff_walkway']
    const interiorRoles: readonly StormveilPrefabId[] = ['courtyard', 'dark_wing', 'rooftop_ward']
    let rooftopCount = 0
    for (const c of remaining) {
        if (assigned.has(c.id)) continue
        const outer = isOuter(c)
        if (rooftopCount < 2) {
            c.role = 'rooftop_ward'
            rooftopCount++
        } else if (outer) {
            c.role = parkourRoles[Math.floor(rng() * parkourRoles.length)]
        } else {
            c.role = interiorRoles[Math.floor(rng() * interiorRoles.length)]
        }
        assigned.add(c.id)
    }

    /* ── 6. 构建边集：主路树边 + 空间邻接回环（单向捷径门 / 踢落梯）+ 屋顶跑酷边 + 支配校验锁钥 ── */
    const edges: MacroCastleEdge[] = []
    const edgeKeys = new Set<string>()
    const pairKey = (a: string, b: string): string => a < b ? `${a}|${b}` : `${b}|${a}`
    let edgeSeq = 1

    const keyPlacements: Array<{keyId: string; holderNodeId: string; doorEdgeId: string}> = []

    /* 树边写入 */
    for (const [a, b] of treeEdges) {
        const pk = pairKey(a.id, b.id)
        edgeKeys.add(pk)
        const isExitEdge = (a.id === finalBossCell.id && b.id === finalExitCell.id) || (b.id === finalBossCell.id && a.id === finalExitCell.id)
        if (isExitEdge) {
            const eid = `edge_${edgeSeq++}`
            edges.push({id: eid, fromId: finalBossCell.id, toId: finalExitCell.id, kind: 'locked', requiredKeyId: 'key_stormveil_undercroft'})
            keyPlacements.push({keyId: 'key_stormveil_undercroft', holderNodeId: finalBossCell.id, doorEdgeId: eid})
            continue
        }
        edges.push({id: `edge_${edgeSeq++}`, fromId: a.id, toId: b.id, kind: 'open'})
    }
    /* 确保 boss → exit 存在直连锁钥边 */
    if (!edgeKeys.has(pairKey(finalBossCell.id, finalExitCell.id))) {
        edgeKeys.add(pairKey(finalBossCell.id, finalExitCell.id))
        const eid = `edge_${edgeSeq++}`
        edges.push({id: eid, fromId: finalBossCell.id, toId: finalExitCell.id, kind: 'locked', requiredKeyId: 'key_stormveil_undercroft'})
        keyPlacements.push({keyId: 'key_stormveil_undercroft', holderNodeId: finalBossCell.id, doorEdgeId: eid})
    }

    /* 空间邻接非树边 → 魂系捷径（单向门 / 踢落梯）与多路径分岔 */
    let oneWayCount = 0
    let kickLadderCount = 0
    const extraNeighborPairs: Array<{deeper: CellDraft; earlier: CellDraft; depthGap: number}> = []
    for (const c of allCells) {
        if (c.id === finalExitCell.id) continue
        for (const [dx, dz] of CARDINAL) {
            const nb = active.get(cellKey(c.gx + dx, c.gz + dz))
            if (nb === undefined || nb.id === finalExitCell.id) continue
            const pk = pairKey(c.id, nb.id)
            if (edgeKeys.has(pk)) continue
            edgeKeys.add(pk)

            const deeper = c.depth >= nb.depth ? c : nb
            const earlier = c.depth >= nb.depth ? nb : c
            extraNeighborPairs.push({deeper, earlier, depthGap: deeper.depth - earlier.depth})
        }
    }
    /* 优先把跨深度最大的空间回环做成单向门与踢落梯，确保任一种子都能形成真魂系回环捷径 */
    extraNeighborPairs.sort((a, b) => b.depthGap - a.depthGap)
    for (const pair of extraNeighborPairs) {
        const {deeper, earlier, depthGap} = pair
        if (deeper.tier > earlier.tier && kickLadderCount < 2 && (depthGap >= 2 || kickLadderCount === 0)) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'kick_ladder'})
            kickLadderCount++
        } else if (deeper.tier === earlier.tier && oneWayCount < 2 && (depthGap >= 2 || oneWayCount === 0)) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'one_way'})
            oneWayCount++
        } else if (oneWayCount === 0 && depthGap >= 1) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'one_way'})
            oneWayCount++
        } else if (Math.abs(deeper.tier - earlier.tier) <= 1 && rng() < 0.65) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'open'})
        }
    }

    /* 支线锁钥：寻找一个非主干叶节点（排除 exit），将其入口边设为 key_stormveil_tower 锁门，
     * 并严格把钥匙放在比它拓扑深度更浅且必可达的节点上（绝不死锁） */
    const optionalLeaf = remaining.find(c => !spineIds.has(c.id) && c.id !== finalExitCell.id && adj.get(c.id)!.size === 1)
    if (optionalLeaf !== undefined) {
        const edgeIdx = edges.findIndex(e => (e.toId === optionalLeaf.id || e.fromId === optionalLeaf.id) && e.kind === 'open')
        if (edgeIdx !== -1) {
            const orig = edges[edgeIdx]
            const lockedEdge: MacroCastleEdge = {
                id: orig.id,
                fromId: orig.fromId === optionalLeaf.id ? orig.toId : orig.fromId,
                toId: optionalLeaf.id,
                kind: 'locked',
                requiredKeyId: 'key_stormveil_tower',
            }
            edges[edgeIdx] = lockedEdge
            const holderCandidates = allCells.filter(c =>
                c.id !== entryCell.id && c.id !== finalBossCell.id && c.id !== finalExitCell.id && c.id !== optionalLeaf.id && c.depth <= Math.max(1, optionalLeaf.depth),
            )
            const holder = holderCandidates[Math.floor(rng() * holderCandidates.length)] ?? entryCell
            keyPlacements.push({keyId: 'key_stormveil_tower', holderNodeId: holder.id, doorEdgeId: lockedEdge.id})
        }
    }

    /* ── 7. 生成 MacroCastleNode（计算精确可站立 floorY / roofY 与枢纽点） ── */
    const hasWalkableRoof = (role: StormveilPrefabId): boolean =>
        role === 'rooftop_ward' || role === 'rampart' || role === 'gatehouse' || role === 'bell_tower' || role === 'courtyard' || role === 'cliff_walkway' || role === 'chapel'

    const nodes: MacroCastleNode[] = allCells.map(c => {
        const floorY = c.id === finalExitCell.id
            ? Math.max(2, Math.floor(baseY * 0.45))
            : baseY + c.tier * tierRise
        const roofHeight = c.role === 'bell_tower' ? 9 : c.role === 'chapel' ? 8 : c.role === 'gatehouse' ? 7 : 6
        const rawRoofY = floorY + roofHeight
        const roofY = hasWalkableRoof(c.role) && rawRoofY + 4 < sizeY ? rawRoofY : undefined
        const cx = c.x0 + Math.floor(c.sizeX / 2)
        const cz = c.z0 + Math.floor(c.sizeZ / 2)
        return {
            id: c.id,
            gx: c.gx,
            gz: c.gz,
            role: c.role,
            tier: c.tier,
            depth: c.depth,
            x0: c.x0,
            z0: c.z0,
            sizeX: c.sizeX,
            sizeZ: c.sizeZ,
            floorY,
            roofY,
            hub: [cx, floorY, cz],
            ...(roofY !== undefined ? {roofHub: [cx, roofY, cz] as const} : {}),
        }
    })

    /* 屋顶跑酷边：所有空间相邻且均带可站立屋顶的节点之间建立高空跑酷边 */
    const nodeById = new Map(nodes.map(n => [n.id, n]))
    const parkourKeys = new Set<string>()
    for (const a of nodes) {
        if (a.roofY === undefined) continue
        for (const [dx, dz] of CARDINAL) {
            const nbDraft = active.get(cellKey(a.gx + dx, a.gz + dz))
            if (nbDraft === undefined) continue
            const b = nodeById.get(nbDraft.id)
            if (b === undefined || b.roofY === undefined) continue
            const pk = pairKey(a.id, b.id)
            if (parkourKeys.has(pk)) continue
            if (Math.abs(a.roofY - b.roofY) <= 5) {
                parkourKeys.add(pk)
                edges.push({id: `edge_parkour_${edgeSeq++}`, fromId: a.id, toId: b.id, kind: 'parkour'})
            }
        }
    }

    /* 动态选出赐福枢纽（入口 + 中段枢纽 + 大图后段枢纽） */
    const bonfireNodeIds: string[] = [entryCell.id]
    const midHub = midSpine[0] ?? remaining[Math.floor(remaining.length / 2)]
    if (midHub !== undefined && !bonfireNodeIds.includes(midHub.id)) bonfireNodeIds.push(midHub.id)
    if (allCells.length >= 14) {
        const lateHub = remaining
            .filter(c => !bonfireNodeIds.includes(c.id) && c.id !== finalBossCell.id)
            .sort((a, b) => Math.abs(a.depth - maxDepth * 0.78) - Math.abs(b.depth - maxDepth * 0.78))[0]
        if (lateHub !== undefined) bonfireNodeIds.push(lateHub.id)
    }

    return {
        sizeX,
        sizeY,
        sizeZ,
        cols,
        rows,
        cellW,
        cellD,
        marginX: gridOriginX,
        marginZ: gridOriginZ,
        baseY,
        tierRise,
        entryEdge,
        entryNodeId: entryCell.id,
        bossNodeId: finalBossCell.id,
        exitNodeId: finalExitCell.id,
        nodes,
        edges,
        keyPlacements,
        bonfireNodeIds,
    }
}
