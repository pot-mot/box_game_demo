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

interface BspRect {
    readonly x0: number
    readonly z0: number
    readonly w: number
    readonly d: number
}

interface CellDraft {
    id: string
    gx: number
    gz: number
    tier: number
    depth: number
    role: StormveilPrefabId
    variant: number
    yawQuarter: 0 | 1 | 2 | 3
    roofLadder: boolean
    x0: number
    z0: number
    sizeX: number
    sizeZ: number
    readonly sliceX0: number
    readonly sliceZ0: number
    readonly sliceSizeX: number
    readonly sliceSizeZ: number
}

/**
 * 递归 BSP 非棋盘分区：把 [0, sizeX) × [0, sizeZ) 切分为两两互不重叠且严格铺满全图的区域叶子。
 * 相比 cols×rows 笛卡尔网格，BSP 分割线不会贯穿全城，视觉上彻底消除井字格棋盘感。
 */
const partitionCastleBsp = (
    sizeX: number,
    sizeZ: number,
    targetLeaves: number,
    minLeafW: number,
    minLeafD: number,
    rng: () => number,
): BspRect[] => {
    const leaves: BspRect[] = [{x0: 0, z0: 0, w: sizeX, d: sizeZ}]
    while (leaves.length < targetLeaves) {
        let bestIdx = -1
        let bestScore = -1
        for (let i = 0; i < leaves.length; i++) {
            const r = leaves[i]
            const canX = r.w >= minLeafW * 2
            const canZ = r.d >= minLeafD * 2
            if (!canX && !canZ) continue
            const score = r.w * r.d * (0.85 + rng() * 0.3)
            if (score > bestScore) {
                bestScore = score
                bestIdx = i
            }
        }
        if (bestIdx === -1) break
        const target = leaves.splice(bestIdx, 1)[0]
        const canX = target.w >= minLeafW * 2
        const canZ = target.d >= minLeafD * 2
        let splitX: boolean
        if (canX && !canZ) splitX = true
        else if (!canX && canZ) splitX = false
        else {
            const preferX = target.w >= target.d
            splitX = rng() < 0.75 ? preferX : !preferX
        }
        const ratio = 0.36 + rng() * 0.28
        if (splitX) {
            const leftW = clampInt(Math.round(target.w * ratio), minLeafW, target.w - minLeafW)
            leaves.push({x0: target.x0, z0: target.z0, w: leftW, d: target.d})
            leaves.push({x0: target.x0 + leftW, z0: target.z0, w: target.w - leftW, d: target.d})
        } else {
            const frontD = clampInt(Math.round(target.d * ratio), minLeafD, target.d - minLeafD)
            leaves.push({x0: target.x0, z0: target.z0, w: target.w, d: frontD})
            leaves.push({x0: target.x0, z0: target.z0 + frontD, w: target.w, d: target.d - frontD})
        }
    }
    return leaves
}

/** 判定两个 BSP 切片是否共享一段长度 >= 4 的正交边界 */
const areRectsAdjacent = (a: CellDraft, b: CellDraft): boolean => {
    const ax1 = a.sliceX0 + a.sliceSizeX
    const az1 = a.sliceZ0 + a.sliceSizeZ
    const bx1 = b.sliceX0 + b.sliceSizeX
    const bz1 = b.sliceZ0 + b.sliceSizeZ
    if (ax1 === b.sliceX0 || bx1 === a.sliceX0) {
        const overlap = Math.min(az1, bz1) - Math.max(a.sliceZ0, b.sliceZ0)
        return overlap >= 4
    }
    if (az1 === b.sliceZ0 || bz1 === a.sliceZ0) {
        const overlap = Math.min(ax1, bx1) - Math.max(a.sliceX0, b.sliceX0)
        return overlap >= 4
    }
    return false
}

/** 根据角色与切片尺寸在 BSP 叶子内自由内缩定位，保留外城墙边距与建筑间负空间（街道/广场） */
const placeFootprintInSlice = (
    c: CellDraft,
    sizeX: number,
    sizeZ: number,
    rng: () => number,
): void => {
    const touchW = c.sliceX0 === 0 ? 4 : 1
    const touchE = c.sliceX0 + c.sliceSizeX === sizeX ? 4 : 1
    const touchS = c.sliceZ0 === 0 ? 4 : 1
    const touchN = c.sliceZ0 + c.sliceSizeZ === sizeZ ? 4 : 1
    const availX = Math.max(10, c.sliceSizeX - touchW - touchE)
    const availZ = Math.max(10, c.sliceSizeZ - touchS - touchN)

    let targetW = availX
    let targetD = availZ
    if (c.role === 'bell_tower') {
        targetW = clampInt(10 + Math.floor(rng() * 4), 10, availX)
        targetD = clampInt(10 + Math.floor(rng() * 4), 10, availZ)
    } else if (c.role === 'boss_citadel') {
        targetW = clampInt(Math.round(availX * 0.92), Math.min(18, availX), availX)
        targetD = clampInt(Math.round(availZ * 0.92), Math.min(18, availZ), availZ)
    } else if (c.role === 'courtyard') {
        targetW = clampInt(Math.round(availX * 0.92), Math.min(12, availX), availX)
        targetD = clampInt(Math.round(availZ * 0.92), Math.min(12, availZ), availZ)
    } else if (c.role === 'rampart' || c.role === 'cliff_walkway') {
        if (availX >= availZ) {
            targetW = clampInt(Math.round(availX * 0.9), Math.min(12, availX), availX)
            targetD = clampInt(Math.round(availZ * (0.58 + rng() * 0.2)), Math.min(9, availZ), availZ)
        } else {
            targetW = clampInt(Math.round(availX * (0.58 + rng() * 0.2)), Math.min(9, availX), availX)
            targetD = clampInt(Math.round(availZ * 0.9), Math.min(12, availZ), availZ)
        }
    } else if (c.role === 'gatehouse') {
        targetW = clampInt(Math.round(availX * 0.86), Math.min(12, availX), availX)
        targetD = clampInt(Math.round(availZ * 0.82), Math.min(10, availZ), availZ)
    } else {
        targetW = clampInt(Math.round(availX * (0.72 + rng() * 0.2)), Math.min(10, availX), availX)
        targetD = clampInt(Math.round(availZ * (0.72 + rng() * 0.2)), Math.min(10, availZ), availZ)
    }

    const slackX = Math.max(0, availX - targetW)
    const slackZ = Math.max(0, availZ - targetD)
    const ox = Math.floor(rng() * (slackX + 1))
    const oz = Math.floor(rng() * (slackZ + 1))
    c.x0 = c.sliceX0 + touchW + ox
    c.z0 = c.sliceZ0 + touchS + oz
    c.sizeX = targetW
    c.sizeZ = targetD
}

/** 程序化非棋盘 BSP 城堡宏观布局生成器 */
export const generateStormveilMacroGraph = (
    seed: number,
    sizeX: number,
    sizeY: number,
    sizeZ: number,
): MacroGraphResult => {
    const rng = createRng(seed ^ 0x4b1d3a9f)
    const minLeaf = sizeX <= 72 || sizeZ <= 72 ? 16 : sizeX <= 128 && sizeZ <= 128 ? 20 : 22
    const targetLeaves = sizeX <= 72 || sizeZ <= 72
        ? clampInt(8, 7, 10)
        : sizeX <= 128 && sizeZ <= 128
            ? clampInt(Math.round((sizeX * sizeZ) / 1150), 10, 15)
            : clampInt(Math.round((sizeX * sizeZ) / 1450), 14, 22)

    const rects = partitionCastleBsp(sizeX, sizeZ, targetLeaves, minLeaf, minLeaf, rng)
    const allCells: CellDraft[] = rects.map((r, i) => ({
        id: `cell_${i}`,
        gx: Math.floor((r.x0 + r.w / 2) / 12),
        gz: Math.floor((r.z0 + r.d / 2) / 12),
        tier: 0,
        depth: 0,
        role: 'courtyard',
        variant: Math.floor(rng() * 3),
        yawQuarter: Math.floor(rng() * 4) as 0 | 1 | 2 | 3,
        roofLadder: false,
        x0: r.x0,
        z0: r.z0,
        sizeX: r.w,
        sizeZ: r.d,
        sliceX0: r.x0,
        sliceZ0: r.z0,
        sliceSizeX: r.w,
        sliceSizeZ: r.d,
    }))
    const cellById = new Map(allCells.map(c => [c.id, c]))

    /* 标高分层 */
    const baseY = clampInt(Math.floor(sizeY * 0.17), 6, 10)
    const maxTier = sizeY >= 48 ? 2 : 1
    const tierRise = clampInt(Math.floor((sizeY - baseY - 16) / Math.max(1, maxTier)), 4, 7)

    /* 构建 BSP 邻接图 */
    const bspNeighbors = new Map<string, CellDraft[]>()
    for (const c of allCells) bspNeighbors.set(c.id, [])
    for (let i = 0; i < allCells.length; i++) {
        for (let j = i + 1; j < allCells.length; j++) {
            if (areRectsAdjacent(allCells[i], allCells[j])) {
                bspNeighbors.get(allCells[i].id)!.push(allCells[j])
                bspNeighbors.get(allCells[j].id)!.push(allCells[i])
            }
        }
    }

    const isOuter = (c: CellDraft): boolean =>
        c.sliceX0 === 0 || c.sliceX0 + c.sliceSizeX === sizeX || c.sliceZ0 === 0 || c.sliceZ0 + c.sliceSizeZ === sizeZ

    /* 随机选择入口边界并挑该边最靠中的叶子作为正门 */
    const entryEdges: readonly SocketDir[] = ['-z', '-x', '+x']
    const entryEdge = entryEdges[Math.floor(rng() * entryEdges.length)]
    const entryCandidates = allCells.filter(c => {
        if (entryEdge === '-z') return c.sliceZ0 === 0
        if (entryEdge === '-x') return c.sliceX0 === 0
        return c.sliceX0 + c.sliceSizeX === sizeX
    })
    entryCandidates.sort((a, b) => {
        const da = entryEdge === '-z'
            ? Math.abs((a.sliceX0 + a.sliceSizeX / 2) - sizeX / 2)
            : Math.abs((a.sliceZ0 + a.sliceSizeZ / 2) - sizeZ / 2)
        const db = entryEdge === '-z'
            ? Math.abs((b.sliceX0 + b.sliceSizeX / 2) - sizeX / 2)
            : Math.abs((b.sliceZ0 + b.sliceSizeZ / 2) - sizeZ / 2)
        return da - db
    })
    const entryCell = entryCandidates[0] ?? allCells[0]
    entryCell.yawQuarter = entryEdge === '-z' ? 0 : entryEdge === '-x' ? 1 : 3

    /* ── 2. 构建随机生成树并计算拓扑深度 ── */
    const adj = new Map<string, Set<string>>()
    for (const c of allCells) adj.set(c.id, new Set())
    const treeEdges: Array<[CellDraft, CellDraft]> = []
    const visited = new Set<string>([entryCell.id])
    const stack: CellDraft[] = [entryCell]
    while (stack.length > 0) {
        const idx = rng() < 0.65 ? stack.length - 1 : Math.floor(rng() * stack.length)
        const cur = stack[idx]
        const unvisitedNeighbors = (bspNeighbors.get(cur.id) ?? []).filter(nb => !visited.has(nb.id))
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
    const sortedByDepth = [...allCells].sort((a, b) => b.depth - a.depth || b.sliceSizeX * b.sliceSizeZ - a.sliceSizeX * a.sliceSizeZ)
    const bossCell = sortedByDepth[0]
    const bossNeighbors = (bspNeighbors.get(bossCell.id) ?? []).filter(c => c.id !== entryCell.id)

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
        const bossParent = bossParentId === undefined ? undefined : cellById.get(bossParentId)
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

    /* ── 4. 分配 3D 标高带 ── */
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
        .sort((a, b) => (bspNeighbors.get(b.id)?.length ?? 0) - (bspNeighbors.get(a.id)?.length ?? 0) || b.tier - a.tier)
    const towerQuota = allCells.length >= 11 ? 2 : 1
    for (let i = 0; i < Math.min(towerQuota, towerCandidates.length); i++) {
        towerCandidates[i].role = 'bell_tower'
        if (maxTier >= 2 && rng() < 0.65) towerCandidates[i].tier = maxTier
        assigned.add(towerCandidates[i].id)
    }

    const parkourRoles: readonly StormveilPrefabId[] = ['rooftop_ward', 'rampart', 'cliff_walkway']
    const interiorRoles: readonly StormveilPrefabId[] = ['courtyard', 'dark_wing', 'rooftop_ward']
    let courtyardCount = 0
    let rooftopCount = 0
    for (const c of remaining) {
        if (assigned.has(c.id)) continue
        if (courtyardCount < 1 && c.sliceSizeX >= 18 && c.sliceSizeZ >= 18) {
            c.role = 'courtyard'
            courtyardCount++
        } else if (rooftopCount < 2) {
            c.role = 'rooftop_ward'
            rooftopCount++
        } else if (isOuter(c)) {
            c.role = parkourRoles[Math.floor(rng() * parkourRoles.length)]
        } else {
            c.role = interiorRoles[Math.floor(rng() * interiorRoles.length)]
        }
        assigned.add(c.id)
    }

    /* 主干节点平滑（仅放过钟塔大落差） */
    for (let iter = 0; iter < 5; iter++) {
        for (const [a, b] of treeEdges) {
            if (a.id === finalExitCell.id || b.id === finalExitCell.id) continue
            if (a.role === 'bell_tower' || b.role === 'bell_tower') continue
            if (a.tier - b.tier > 1) b.tier = a.tier - 1
            else if (b.tier - a.tier > 1) a.tier = b.tier - 1
        }
    }

    /* 在各自 BSP 切片内自由内缩定位（营造真实街道/广场负空间） */
    for (const c of allCells) {
        placeFootprintInSlice(c, sizeX, sizeZ, rng)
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

    const newIdToOld = new Map<string, string>()
    for (const [oldId, newId] of oldToNewId) newIdToOld.set(newId, oldId)
    const remapSet = (set: Set<string>): Set<string> => new Set([...set].map(id => oldToNewId.get(id) ?? id))
    const semanticSpineIds = remapSet(spineIds)
    const semanticAdj = new Map<string, Set<string>>()
    for (const [oldId, neighbors] of adj) {
        semanticAdj.set(oldToNewId.get(oldId) ?? oldId, remapSet(neighbors))
    }

    /* ── 7. 构建边集并前置规划交通形态 ── */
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
        const oldKey = newIdToOld.get(c.id)
        const nbs = oldKey !== undefined ? (bspNeighbors.get(oldKey) ?? []) : []
        for (const nb of nbs) {
            if (nb.id === finalExitCell.id) continue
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

    /* 支线锁钥 */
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

    /* ── 8. 生成 MacroCastleNode（带真实屋顶高差天际线与 roofHub 观景台） ── */
    const hasWalkableRoof = (role: StormveilPrefabId): boolean =>
        role === 'rooftop_ward' || role === 'rampart' || role === 'gatehouse' || role === 'bell_tower' || role === 'cliff_walkway' || role === 'chapel'

    const usedRecipes = new Set<string>()
    const nodes: MacroCastleNode[] = allCells.map(c => {
        const baseFloorY = c.id === finalExitCell.id
            ? Math.max(2, Math.floor(baseY * 0.45))
            : baseY + c.tier * tierRise
        const floorJitter = (c.id === entryCell.id || c.id === finalExitCell.id || c.id === finalBossCell.id)
            ? 0
            : (Math.floor(rng() * 3) - 1)
        const floorY = Math.max(2, Math.min(sizeY - 14, baseFloorY + floorJitter))
        const maxAvailH = Math.max(1, sizeY - (floorY - 1))
        const reqW = c.yawQuarter % 2 === 1 ? c.sizeZ : c.sizeX
        const reqD = c.yawQuarter % 2 === 1 ? c.sizeX : c.sizeZ
        const buildingRecipe = selectNodeBuildingRecipe(
            c.role,
            seed,
            usedRecipes,
            c.gx,
            c.gz,
            reqW,
            maxAvailH,
            reqD,
        )
        usedRecipes.add(buildingRecipe)
        const baseRoofH = c.role === 'bell_tower' ? 12 : c.role === 'chapel' ? 9 : c.role === 'gatehouse' ? 7 : 6
        const jitter = Math.floor(rng() * 4) - 1
        const roofHeight = Math.max(5, baseRoofH + jitter)
        const rawRoofY = floorY + roofHeight
        const roofY = hasWalkableRoof(c.role) && rawRoofY + 4 < sizeY ? rawRoofY : undefined
        const roofLadder = roofY !== undefined && (
            c.role === 'gatehouse' ||
            c.role === 'bell_tower' ||
            c.role === 'chapel' ||
            c.role === 'rooftop_ward' ||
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
            yawQuarter: c.yawQuarter,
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

    /* 屋顶跑酷边（基于 BSP 邻接，不限于 4 向栅格） */
    const nodeById = new Map(nodes.map(n => [n.id, n]))
    const parkourKeys = new Set<string>()
    for (const a of nodes) {
        if (a.roofY === undefined) continue
        const oldKey = newIdToOld.get(a.id)
        const nbs = oldKey !== undefined ? (bspNeighbors.get(oldKey) ?? []) : []
        for (const nbDraft of nbs) {
            const b = nodeById.get(nbDraft.id)
            if (b === undefined || b.roofY === undefined) continue
            const pk = pairKey(a.id, b.id)
            if (parkourKeys.has(pk)) continue
            if (Math.abs(a.roofY - b.roofY) <= 6) {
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

    const avgCellW = Math.round(allCells.reduce((s, c) => s + c.sliceSizeX, 0) / allCells.length)
    const avgCellD = Math.round(allCells.reduce((s, c) => s + c.sliceSizeZ, 0) / allCells.length)

    return {
        sizeX,
        sizeY,
        sizeZ,
        cols: Math.max(1, Math.round(sizeX / Math.max(1, avgCellW))),
        rows: Math.max(1, Math.round(sizeZ / Math.max(1, avgCellD))),
        cellW: avgCellW,
        cellD: avgCellD,
        marginX: 4,
        marginZ: 4,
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
