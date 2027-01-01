import {createRng} from '../rng.ts'
import type {SocketDir} from '../composite/types.ts'
import type {StormveilPrefabId} from '../prefabs/index.ts'
import {selectNodeBuildingRecipe} from './building_pool.ts'
import type {MacroCastleEdge, MacroCastleNode, MacroTransitKind} from './types.ts'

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
    id: string
    readonly gx: number
    readonly gz: number
    tier: number
    depth: number
    role: StormveilPrefabId
    variant: number
    roofLadder: boolean
    readonly x0: number
    readonly z0: number
    readonly sizeX: number
    readonly sizeZ: number
    readonly sliceX0: number
    readonly sliceZ0: number
    readonly sliceSizeX: number
    readonly sliceSizeZ: number
}

/** 按权重非均匀切分整数总长，保证每段不小于 minSeg 且总和严格等于 total */
const splitIrregularSpans = (total: number, count: number, minSeg: number, rng: () => number): number[] => {
    const safeMin = Math.min(minSeg, Math.floor(total / count))
    const weights = Array.from({length: count}, () => 0.7 + rng() * 0.75)
    const weightSum = weights.reduce((acc, w) => acc + w, 0)
    const remaining = total - safeMin * count
    const spans = weights.map(w => safeMin + Math.floor(remaining * (w / weightSum)))
    let diff = total - spans.reduce((acc, s) => acc + s, 0)
    let cursor = 0
    while (diff > 0) {
        spans[cursor % count] += 1
        diff -= 1
        cursor += 1
    }
    while (diff < 0) {
        const idx = cursor % count
        if (spans[idx] > safeMin) {
            spans[idx] -= 1
            diff += 1
        }
        cursor += 1
    }
    return spans
}

/**
 * 程序化 3D 非规整紧致宏格节点图生成器：
 * - 非均匀行列切分 + 建筑变体与屋顶高度扰动，打破规整棋盘格模板感；
 * - 生成语义化流程节点 ID（如 01_gatehouse / 02_courtyard_1 / 07_boss_citadel）；
 * - 统一把 corridor / slope / ladder / elevator / parkour_gap 与 floor↔roof 屋顶梯纳入宏图一等规划；
 * - 每个节点同时携带严格互不重叠的独立建筑切片边界（sliceX0/Z0/SizeX/SizeZ）。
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

    /* 非均匀宏格切分：每格宽高随机浮动，相邻严密贴合且切片互不重叠 */
    const cols = clampInt(Math.floor(innerX / 18), 3, 6)
    const rows = clampInt(Math.floor(innerZ / 18), 3, 6)
    const minColW = Math.max(12, Math.floor((innerX / cols) * 0.72))
    const minRowD = Math.max(12, Math.floor((innerZ / rows) * 0.72))
    const colWidths = splitIrregularSpans(innerX, cols, minColW, rng)
    const rowDepths = splitIrregularSpans(innerZ, rows, minRowD, rng)
    const gridOriginX = Math.floor((sizeX - innerX) / 2)
    const gridOriginZ = Math.floor((sizeZ - innerZ) / 2)

    const colX: number[] = [gridOriginX]
    for (let i = 0; i < cols; i++) colX.push(colX[i] + colWidths[i])
    const rowZ: number[] = [gridOriginZ]
    for (let i = 0; i < rows; i++) rowZ.push(rowZ[i] + rowDepths[i])

    const avgCellW = Math.floor(innerX / cols)
    const avgCellD = Math.floor(innerZ / rows)

    /* 标高分层：允许高塔与支线出现更大落差（由梯子/升降梯承接） */
    const baseY = clampInt(Math.floor(sizeY * 0.17), 6, 10)
    const maxTier = sizeY >= 48 ? 2 : 1
    const tierRise = clampInt(Math.floor((sizeY - baseY - 16) / Math.max(1, maxTier)), 4, 7)

    /* 随机选择入口边界（南 / 西 / 东） */
    const entryEdges: readonly SocketDir[] = ['-z', '-x', '+x']
    const entryEdge = entryEdges[Math.floor(rng() * entryEdges.length)]
    const entryGx = entryEdge === '-x' ? 0 : entryEdge === '+x' ? cols - 1 : Math.floor(cols / 2)
    const entryGz = entryEdge === '-z' ? 0 : Math.floor(rows / 2)

    /* ── 1. 生长紧密咬合的不规则城堡足迹 ── */
    const totalGrid = cols * rows
    const targetCount = clampInt(Math.round(totalGrid * (totalGrid <= 9 ? 0.85 : 0.72)), 7, Math.min(24, totalGrid))
    const active = new Map<string, CellDraft>()
    const addCell = (gx: number, gz: number): CellDraft => {
        const id = `cell_${gx}_${gz}`
        const sliceX0 = gx === 0 ? 0 : colX[gx]
        const sliceX1 = gx === cols - 1 ? sizeX : colX[gx + 1]
        const sliceZ0 = gz === 0 ? 0 : rowZ[gz]
        const sliceZ1 = gz === rows - 1 ? sizeZ : rowZ[gz + 1]
        const draft: CellDraft = {
            id,
            gx,
            gz,
            tier: 0,
            depth: 0,
            role: 'courtyard',
            variant: Math.floor(rng() * 3),
            roofLadder: false,
            x0: colX[gx],
            z0: rowZ[gz],
            sizeX: colWidths[gx],
            sizeZ: rowDepths[gz],
            sliceX0,
            sliceZ0,
            sliceSizeX: sliceX1 - sliceX0,
            sliceSizeZ: sliceZ1 - sliceZ0,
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
        const pickIdx = Math.floor(rng() * frontier.length)
        const [nx, nz] = frontier.splice(pickIdx, 1)[0]
        if (active.has(cellKey(nx, nz))) continue
        addCell(nx, nz)
        pushNeighbors(nx, nz)
    }

    /* ── 2. 构建随机生成树并计算拓扑深度 ── */
    const adj = new Map<string, Set<string>>()
    for (const c of active.values()) adj.set(c.id, new Set())
    const treeEdges: Array<[CellDraft, CellDraft]> = []
    const visited = new Set<string>([entryCell.id])
    const stack: CellDraft[] = [entryCell]
    while (stack.length > 0) {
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

    /* ── 3. 选定 Boss 主殿与后山地下出口 ── */
    const allCells = [...active.values()]
    const sortedByDepth = [...allCells].sort((a, b) => b.depth - a.depth)
    const bossCell = sortedByDepth[0]
    const bossNeighbors = CARDINAL
        .map(([dx, dz]) => active.get(cellKey(bossCell.gx + dx, bossCell.gz + dz)))
        .filter((c): c is CellDraft => c !== undefined && c.id !== entryCell.id)
    const isOuter = (c: CellDraft): boolean => c.gx === 0 || c.gx === cols - 1 || c.gz === 0 || c.gz === rows - 1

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

    let exitCell = bossNeighbors
        .filter(c => !spineIds.has(c.id))
        .sort((a, b) => (isOuter(b) ? 1 : 0) - (isOuter(a) ? 1 : 0) || b.depth - a.depth)[0]
    if (exitCell === undefined) {
        const bossParentId = parentOf.get(bossCell.id)
        const bossParent = bossParentId === undefined ? undefined : allCells.find(c => c.id === bossParentId)
        if (bossParent !== undefined && bossParent.id !== entryCell.id) {
            exitCell = bossCell
            bossParent.role = 'boss_citadel'
            exitCell.role = 'undercroft_exit'
        } else {
            exitCell = bossNeighbors[0] ?? bossCell
        }
    }
    const finalBossCell = allCells.find(c => c.role === 'boss_citadel') ?? bossCell
    const finalExitCell = exitCell

    /* ── 4. 分配 3D 标高带（保留局部大落差给钟塔/升降梯/梯井） ── */
    const maxDepth = Math.max(1, ...allCells.map(c => c.depth))
    entryCell.tier = 0
    for (const c of allCells) {
        if (c.id === entryCell.id) continue
        if (c.id === finalExitCell.id) {
            c.tier = 0
            continue
        }
        const ratio = c.depth / maxDepth
        c.tier = ratio >= 0.72 ? maxTier : ratio >= 0.35 ? Math.min(maxTier, 1) : 0
    }
    finalBossCell.tier = maxTier

    /* ── 5. 分配建筑角色 ── */
    entryCell.role = 'gatehouse'
    finalBossCell.role = 'boss_citadel'
    finalExitCell.role = 'undercroft_exit'

    const remaining = allCells.filter(c => c.id !== entryCell.id && c.id !== finalBossCell.id && c.id !== finalExitCell.id)
    const neighborCountOf = (c: CellDraft): number =>
        CARDINAL.filter(([dx, dz]) => active.has(cellKey(c.gx + dx, c.gz + dz))).length

    const midSpine = remaining
        .filter(c => spineIds.has(c.id))
        .sort((a, b) => Math.abs(a.depth - maxDepth * 0.5) - Math.abs(b.depth - maxDepth * 0.5))
    const assigned = new Set<string>([entryCell.id, finalBossCell.id, finalExitCell.id])
    if (midSpine[0] !== undefined) {
        midSpine[0].role = 'chapel'
        assigned.add(midSpine[0].id)
    }

    const towerCandidates = remaining
        .filter(c => !assigned.has(c.id))
        .sort((a, b) => neighborCountOf(b) - neighborCountOf(a) || b.tier - a.tier)
    const towerQuota = allCells.length >= 12 ? 2 : 1
    for (let i = 0; i < Math.min(towerQuota, towerCandidates.length); i++) {
        towerCandidates[i].role = 'bell_tower'
        // 钟塔允许拉高至最高层，形成 |Δtier| <= 2 的垂直升降梯/梯井地标
        if (maxTier >= 2 && rng() < 0.65) towerCandidates[i].tier = maxTier
        assigned.add(towerCandidates[i].id)
    }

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

    /* 主干节点平滑（仅放过钟塔大落差，避免主路全部退化为梯子） */
    for (let iter = 0; iter < 5; iter++) {
        for (const [a, b] of treeEdges) {
            if (a.id === finalExitCell.id || b.id === finalExitCell.id) continue
            if (a.role === 'bell_tower' || b.role === 'bell_tower') continue
            if (a.tier - b.tier > 1) b.tier = a.tier - 1
            else if (b.tier - a.tier > 1) a.tier = b.tier - 1
        }
    }

    /* ── 6. 按拓扑深度重命名为语义化流程节点 ID ── */
    const oldToNewId = new Map<string, string>()
    const roleCounter = new Map<StormveilPrefabId, number>()
    const orderedForNaming = [...allCells].sort((a, b) => a.depth - b.depth || a.gx - b.gx || a.gz - b.gz)
    orderedForNaming.forEach((c, idx) => {
        const order = String(idx + 1).padStart(2, '0')
        const isUnique = c.role === 'gatehouse' || c.role === 'boss_citadel' || c.role === 'undercroft_exit'
        const count = (roleCounter.get(c.role) ?? 0) + 1
        roleCounter.set(c.role, count)
        const semanticId = isUnique ? `${order}_${c.role}` : `${order}_${c.role}_${count}`
        oldToNewId.set(c.id, semanticId)
        c.id = semanticId
    })

    const remapSet = (set: Set<string>): Set<string> => new Set([...set].map(id => oldToNewId.get(id) ?? id))
    const semanticSpineIds = remapSet(spineIds)
    const semanticAdj = new Map<string, Set<string>>()
    for (const [oldId, neighbors] of adj) {
        semanticAdj.set(oldToNewId.get(oldId) ?? oldId, remapSet(neighbors))
    }

    /* ── 7. 构建边集并前置规划交通形态（corridor / slope / ladder / elevator / parkour_gap） ── */
    const edges: MacroCastleEdge[] = []
    const edgeKeys = new Set<string>()
    const pairKey = (a: string, b: string): string => a < b ? `${a}|${b}` : `${b}|${a}`
    let edgeSeq = 1
    let plannedElevators = 0

    const chooseTransit = (a: CellDraft, b: CellDraft, kind: MacroCastleEdge['kind']): MacroTransitKind => {
        const tierDiff = Math.abs(a.tier - b.tier)
        if (tierDiff === 0) return 'corridor'
        if (kind === 'kick_ladder') return 'ladder'
        const rise = tierDiff * tierRise
        const span = Math.max(Math.abs((a.x0 + a.sizeX / 2) - (b.x0 + b.sizeX / 2)), Math.abs((a.z0 + a.sizeZ / 2) - (b.z0 + b.sizeZ / 2)))
        if ((tierDiff >= 2 || a.role === 'bell_tower' || b.role === 'bell_tower') && plannedElevators < 2 && rise >= 5) {
            plannedElevators++
            return 'elevator'
        }
        if (tierDiff >= 2) return 'ladder'
        const onSpine = semanticSpineIds.has(a.id) && semanticSpineIds.has(b.id)
        if (!onSpine && (span < 16 || rng() < 0.35)) return 'ladder'
        return 'slope'
    }

    const keyPlacements: Array<{keyId: string; holderNodeId: string; doorEdgeId: string}> = []

    for (const [a, b] of treeEdges) {
        const pk = pairKey(a.id, b.id)
        edgeKeys.add(pk)
        const isExitEdge = (a.id === finalBossCell.id && b.id === finalExitCell.id) || (b.id === finalBossCell.id && a.id === finalExitCell.id)
        if (isExitEdge) {
            const eid = `edge_${edgeSeq++}`
            edges.push({
                id: eid,
                fromId: finalBossCell.id,
                toId: finalExitCell.id,
                kind: 'locked',
                transit: chooseTransit(finalBossCell, finalExitCell, 'locked'),
                requiredKeyId: 'key_stormveil_undercroft',
            })
            keyPlacements.push({keyId: 'key_stormveil_undercroft', holderNodeId: finalBossCell.id, doorEdgeId: eid})
            continue
        }
        edges.push({
            id: `edge_${edgeSeq++}`,
            fromId: a.id,
            toId: b.id,
            kind: 'open',
            transit: chooseTransit(a, b, 'open'),
        })
    }

    if (!edgeKeys.has(pairKey(finalBossCell.id, finalExitCell.id))) {
        edgeKeys.add(pairKey(finalBossCell.id, finalExitCell.id))
        const eid = `edge_${edgeSeq++}`
        edges.push({
            id: eid,
            fromId: finalBossCell.id,
            toId: finalExitCell.id,
            kind: 'locked',
            transit: chooseTransit(finalBossCell, finalExitCell, 'locked'),
            requiredKeyId: 'key_stormveil_undercroft',
        })
        keyPlacements.push({keyId: 'key_stormveil_undercroft', holderNodeId: finalBossCell.id, doorEdgeId: eid})
    }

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
    extraNeighborPairs.sort((a, b) => b.depthGap - a.depthGap)
    for (const pair of extraNeighborPairs) {
        const {deeper, earlier, depthGap} = pair
        if (deeper.tier > earlier.tier && kickLadderCount < 2 && (depthGap >= 2 || kickLadderCount === 0)) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'kick_ladder', transit: 'ladder'})
            kickLadderCount++
        } else if (deeper.tier === earlier.tier && oneWayCount < 2 && (depthGap >= 2 || oneWayCount === 0)) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'one_way', transit: 'corridor'})
            oneWayCount++
        } else if (oneWayCount === 0 && depthGap >= 1) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'one_way', transit: chooseTransit(deeper, earlier, 'one_way')})
            oneWayCount++
        } else if (Math.abs(deeper.tier - earlier.tier) <= 1 && rng() < 0.65) {
            edges.push({id: `edge_${edgeSeq++}`, fromId: deeper.id, toId: earlier.id, kind: 'open', transit: chooseTransit(deeper, earlier, 'open')})
        }
    }

    /* 支线锁钥：钥匙守卫严格从「不经该锁门无钥匙可达」集合抽取 */
    const optionalLeaf = remaining.find(c =>
        !semanticSpineIds.has(c.id) &&
        c.id !== finalExitCell.id &&
        (semanticAdj.get(c.id)?.size ?? 0) === 1,
    )
    if (optionalLeaf !== undefined) {
        const edgeIdx = edges.findIndex(e => (e.toId === optionalLeaf.id || e.fromId === optionalLeaf.id) && e.kind === 'open')
        if (edgeIdx !== -1) {
            const orig = edges[edgeIdx]
            const lockedEdge: MacroCastleEdge = {
                id: orig.id,
                fromId: orig.fromId === optionalLeaf.id ? orig.toId : orig.fromId,
                toId: optionalLeaf.id,
                kind: 'locked',
                transit: orig.transit,
                requiredKeyId: 'key_stormveil_tower',
            }
            edges[edgeIdx] = lockedEdge

            // 计算移除所有锁门边后从入口可达的节点集合
            const reachableNoKeys = new Set<string>([entryCell.id])
            const queue = [entryCell.id]
            while (queue.length > 0) {
                const cur = queue.shift()!
                for (const e of edges) {
                    if (e.kind === 'locked') continue
                    if (e.fromId === cur && !reachableNoKeys.has(e.toId)) {
                        reachableNoKeys.add(e.toId)
                        queue.push(e.toId)
                    } else if (e.kind === 'open' && e.toId === cur && !reachableNoKeys.has(e.fromId)) {
                        reachableNoKeys.add(e.fromId)
                        queue.push(e.fromId)
                    }
                }
            }
            const holderCandidates = allCells.filter(c =>
                reachableNoKeys.has(c.id) &&
                c.id !== entryCell.id &&
                c.id !== finalBossCell.id &&
                c.id !== finalExitCell.id &&
                c.id !== optionalLeaf.id,
            )
            const holder = holderCandidates[Math.floor(rng() * holderCandidates.length)] ?? entryCell
            keyPlacements.push({keyId: 'key_stormveil_tower', holderNodeId: holder.id, doorEdgeId: lockedEdge.id})
        }
    }

    /* ── 8. 生成 MacroCastleNode（带屋顶高度扰动与显式 floor↔roof 屋顶梯规划） ── */
    const hasWalkableRoof = (role: StormveilPrefabId): boolean =>
        role === 'rooftop_ward' || role === 'rampart' || role === 'gatehouse' || role === 'bell_tower' || role === 'courtyard' || role === 'cliff_walkway' || role === 'chapel'

    const usedRecipes = new Set<string>()
    const nodes: MacroCastleNode[] = allCells.map(c => {
        const baseFloorY = c.id === finalExitCell.id
            ? Math.max(2, Math.floor(baseY * 0.45))
            : baseY + c.tier * tierRise
        /* 非关键入口/出口节点允许 ±1 格错层微高差，打破整排锁死同一标高 */
        const floorJitter = (c.id === entryCell.id || c.id === finalExitCell.id || c.id === finalBossCell.id)
            ? 0
            : (Math.floor(rng() * 3) - 1)
        const floorY = Math.max(2, Math.min(sizeY - 14, baseFloorY + floorJitter))
        const maxAvailH = Math.max(1, sizeY - (floorY - 1))
        const buildingRecipe = selectNodeBuildingRecipe(
            c.role,
            seed,
            usedRecipes,
            c.gx,
            c.gz,
            c.sizeX,
            maxAvailH,
            c.sizeZ,
        )
        usedRecipes.add(buildingRecipe)
        const baseRoofH = c.role === 'bell_tower' ? 9 : c.role === 'chapel' ? 8 : c.role === 'gatehouse' ? 7 : 6
        const jitter = Math.floor(rng() * 4) - 1 // -1..+2 屋顶错落高度扰动
        const roofHeight = Math.max(5, baseRoofH + jitter)
        const rawRoofY = floorY + roofHeight
        const roofY = hasWalkableRoof(c.role) && rawRoofY + 4 < sizeY ? rawRoofY : undefined
        const roofLadder = roofY !== undefined && (
            c.role === 'gatehouse' ||
            c.role === 'bell_tower' ||
            c.role === 'chapel' ||
            c.role === 'rooftop_ward' ||
            c.role === 'courtyard' ||
            rng() < 0.6
        )
        c.roofLadder = roofLadder
        const cx = c.x0 + Math.floor(c.sizeX / 2)
        const cz = c.z0 + Math.floor(c.sizeZ / 2)
        return {
            id: c.id,
            gx: c.gx,
            gz: c.gz,
            role: c.role,
            buildingRecipe,
            tier: c.tier,
            depth: c.depth,
            variant: c.variant,
            roofLadder,
            x0: c.x0,
            z0: c.z0,
            sizeX: c.sizeX,
            sizeZ: c.sizeZ,
            sliceX0: c.sliceX0,
            sliceZ0: c.sliceZ0,
            sliceSizeX: c.sliceSizeX,
            sliceSizeZ: c.sliceSizeZ,
            floorY,
            roofY,
            hub: [cx, floorY, cz],
            ...(roofY !== undefined ? {roofHub: [cx, roofY, cz] as const} : {}),
        }
    })

    /* 屋顶跑酷边 */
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
                edges.push({id: `edge_parkour_${edgeSeq++}`, fromId: a.id, toId: b.id, kind: 'parkour', transit: 'parkour_gap'})
            }
        }
    }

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
        cellW: avgCellW,
        cellD: avgCellD,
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
