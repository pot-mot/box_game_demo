import {SLOPE_RUN_RATIOS, type SlopeRunRatio} from '../../../common/types/slope.ts'
import {VOXEL_SHAPE_SLAB_BOTTOM} from '../../grid/block_shape.ts'
import {SLOPE_LANDING_SPAN, SLOPE_WIDTHS} from '../../constants.ts'
import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {PlacedSlopeSpec, SocketDir, Vec3Tuple} from './types.ts'
import type {VoxelCanvas} from './canvas.ts'

export type NavTrack = 'walk' | 'parkour'

interface SlopeEdge {
    readonly from: Vec3Tuple
    readonly to: Vec3Tuple
    readonly via: readonly Vec3Tuple[]
}

const keyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`

/** 校验斜面块全程净空是否真实无遮挡，并返回低端 ↔ 高端的可步行连接边 */
export const verifySlopeEdges = (canvas: VoxelCanvas, slope: PlacedSlopeSpec): SlopeEdge[] => {
    const [bx, by, bz] = slope.boxMin
    const n = slope.size
    const run = n * slope.runRatio
    for (let k = 0; k < run; k++) {
        for (let w = 0; w < slope.width; w++) {
            const x = slope.riseDir === '+x' ? bx + k : slope.riseDir === '-x' ? bx + (run - 1 - k) : bx + w
            const z = slope.riseDir === '+z' ? bz + k : slope.riseDir === '-z' ? bz + (run - 1 - k) : bz + w
            const surfaceY = by + Math.floor(k / slope.runRatio)
            if (canvas.getShape(x, surfaceY, z) === 0) return []
            for (let dy = 1; dy <= 3; dy++) {
                if (canvas.isSolid(x, surfaceY + dy, z)) return []
            }
        }
    }
    const edges: SlopeEdge[] = []
    for (let w = 0; w < slope.width; w++) {
        const lowX = slope.riseDir === '+x' ? bx - 1 : slope.riseDir === '-x' ? bx + run : bx + w
        const lowZ = slope.riseDir === '+z' ? bz - 1 : slope.riseDir === '-z' ? bz + run : bz + w
        const highX = slope.riseDir === '+x' ? bx + run : slope.riseDir === '-x' ? bx - 1 : bx + w
        const highZ = slope.riseDir === '+z' ? bz + run : slope.riseDir === '-z' ? bz - 1 : bz + w
        const low: Vec3Tuple = [lowX, by, lowZ]
        const high: Vec3Tuple = [highX, by + n, highZ]
        if (!canvas.isWalkableStand(low[0], low[1], low[2]) || !canvas.isWalkableStand(high[0], high[1], high[2])) continue
        const midX = Math.round((low[0] + high[0]) / 2)
        const midY = Math.round((low[1] + high[1]) / 2)
        const midZ = Math.round((low[2] + high[2]) / 2)
        edges.push({from: low, to: high, via: [[midX, midY, midZ]]})
        edges.push({from: high, to: low, via: [[midX, midY, midZ]]})
    }
    return edges
}

interface SpecialNavEntry {
    readonly to: Vec3Tuple
    readonly via: readonly Vec3Tuple[]
    readonly cost: number
}

const buildSpecialNavEdges = (canvas: VoxelCanvas): Map<string, SpecialNavEntry[]> => {
    const special = new Map<string, SpecialNavEntry[]>()
    const push = (from: Vec3Tuple, to: Vec3Tuple, via: readonly Vec3Tuple[], cost: number): void => {
        const k = keyOf(from[0], from[1], from[2])
        const list = special.get(k)
        if (list === undefined) special.set(k, [{to, via, cost}])
        else list.push({to, via, cost})
    }
    for (const slope of canvas.slopes) {
        for (const e of verifySlopeEdges(canvas, slope)) {
            push(e.from, e.to, e.via, Math.hypot(slope.size, slope.size * slope.runRatio))
        }
    }
    for (const ladder of canvas.ladders) {
        const b = ladder.bottomStand
        const t = ladder.topStand
        if (!canvas.isWalkableStand(b[0], b[1], b[2]) || !canvas.isWalkableStand(t[0], t[1], t[2])) continue
        let clear = true
        for (let y = ladder.bottomY; y <= ladder.topY + 2; y++) {
            if (canvas.isSolid(ladder.x, y, ladder.z)) { clear = false; break }
        }
        if (!clear) continue
        const mid: Vec3Tuple = [ladder.x, Math.round((ladder.bottomY + ladder.topY) / 2), ladder.z]
        const cost = (ladder.topY - ladder.bottomY) * 1.4
        push(t, b, [mid], cost)
        if (ladder.initiallyDeployed) push(b, t, [mid], cost)
    }
    for (const elev of canvas.elevators) {
        const b = elev.bottomStand
        const t = elev.topStand
        if (!canvas.isWalkableStand(b[0], b[1], b[2]) || !canvas.isWalkableStand(t[0], t[1], t[2])) continue
        const mid: Vec3Tuple = [elev.x, Math.round((elev.bottomY + elev.topY) / 2), elev.z]
        const cost = (elev.topY - elev.bottomY) * 1.1
        push(b, t, [mid], cost)
        push(t, b, [mid], cost)
    }
    return special
}

const DIRS_4: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]

const parkourJumpNeighbors = (canvas: VoxelCanvas, x: number, y: number, z: number): Vec3Tuple[] => {
    const out: Vec3Tuple[] = []
    for (const [dx, dz] of DIRS_4) {
        for (let dist = 1; dist <= 3; dist++) {
            const tx = x + dx * dist
            const tz = z + dz * dist
            if (tx < 0 || tx >= canvas.sizeX || tz < 0 || tz >= canvas.sizeZ) break
            const maxDy = dist === 1 ? 2 : 1
            for (let dy = maxDy; dy >= -4; dy--) {
                if (dist === 1 && dy === 0) continue
                const ty = y + dy
                if (!canvas.isWalkableStand(tx, ty, tz)) continue
                const arcTop = Math.max(y, ty) + 2
                let blocked = false
                for (let step = 0; step <= dist; step++) {
                    const sx = x + dx * step
                    const sz = z + dz * step
                    for (let checkY = Math.max(y, ty) + 1; checkY <= arcTop; checkY++) {
                        if (canvas.isSolid(sx, checkY, sz)) { blocked = true; break }
                    }
                    if (blocked) break
                }
                if (!blocked) {
                    out.push([tx, ty, tz])
                    break
                }
            }
        }
    }
    return out
}

interface MinHeap<T> {
    readonly size: () => number
    readonly push: (f: number, value: T) => void
    readonly pop: () => T | undefined
}

const createMinHeap = <T>(): MinHeap<T> => {
    const items: Array<{f: number; value: T}> = []
    return {
        size: () => items.length,
        push: (f, value) => {
            items.push({f, value})
            let i = items.length - 1
            while (i > 0) {
                const p = (i - 1) >> 1
                if (items[p].f <= items[i].f) break
                const tmp = items[p]; items[p] = items[i]; items[i] = tmp
                i = p
            }
        },
        pop: () => {
            if (items.length === 0) return undefined
            const top = items[0].value
            const last = items.pop()!
            if (items.length > 0) {
                items[0] = last
                let i = 0
                while (true) {
                    const l = i * 2 + 1
                    const r = l + 1
                    let smallest = i
                    if (l < items.length && items[l].f < items[smallest].f) smallest = l
                    if (r < items.length && items[r].f < items[smallest].f) smallest = r
                    if (smallest === i) break
                    const tmp = items[i]; items[i] = items[smallest]; items[smallest] = tmp
                    i = smallest
                }
            }
            return top
        },
    }
}

const simplifyPolyline = (pts: readonly Vec3Tuple[]): Vec3Tuple[] => {
    if (pts.length <= 2) return [...pts]
    const out: Vec3Tuple[] = [pts[0]]
    for (let i = 1; i < pts.length - 1; i++) {
        const a = out[out.length - 1]
        const b = pts[i]
        const c = pts[i + 1]
        if (
            Math.sign(b[0] - a[0]) !== Math.sign(c[0] - b[0]) ||
            Math.sign(b[1] - a[1]) !== Math.sign(c[1] - b[1]) ||
            Math.sign(b[2] - a[2]) !== Math.sign(c[2] - b[2])
        ) out.push(b)
    }
    out.push(pts[pts.length - 1])
    return out
}

export interface WalkReachabilityField {
    readonly isReachable: (pos: Vec3Tuple) => boolean
    readonly pathTo: (goal: Vec3Tuple) => Vec3Tuple[] | undefined
    readonly visitedCount: number
}

/** 全局精确 3D 体素步行可达场（一次 BFS 扫完全图全部可站立格 + 实测净空斜坡/梯子/升降梯） */
export const computeWalkReachability = (canvas: VoxelCanvas, start: Vec3Tuple): WalkReachabilityField => {
    const s: Vec3Tuple = [Math.floor(start[0]), Math.floor(start[1]), Math.floor(start[2])]
    const startKey = keyOf(s[0], s[1], s[2])
    const visited = new Set<string>()
    const parent = new Map<string, {prevKey: string; pos: Vec3Tuple; via: readonly Vec3Tuple[]}>()

    if (canvas.isWalkableStand(s[0], s[1], s[2])) {
        const special = buildSpecialNavEdges(canvas)
        const queue: Vec3Tuple[] = [s]
        visited.add(startKey)
        let head = 0
        while (head < queue.length) {
            const cur = queue[head++]
            const ck = keyOf(cur[0], cur[1], cur[2])
            for (const [dx, dz] of DIRS_4) {
                const nx = cur[0] + dx
                const nz = cur[2] + dz
                if (!canvas.isWalkableStand(nx, cur[1], nz)) continue
                const nk = keyOf(nx, cur[1], nz)
                if (visited.has(nk)) continue
                visited.add(nk)
                parent.set(nk, {prevKey: ck, pos: cur, via: []})
                queue.push([nx, cur[1], nz])
            }
            const specials = special.get(ck)
            if (specials !== undefined) {
                for (const sp of specials) {
                    const nk = keyOf(sp.to[0], sp.to[1], sp.to[2])
                    if (visited.has(nk)) continue
                    visited.add(nk)
                    parent.set(nk, {prevKey: ck, pos: cur, via: sp.via})
                    queue.push(sp.to)
                }
            }
        }
    }

    const isReachable = (pos: Vec3Tuple): boolean =>
        visited.has(keyOf(Math.floor(pos[0]), Math.floor(pos[1]), Math.floor(pos[2])))

    const pathTo = (goal: Vec3Tuple): Vec3Tuple[] | undefined => {
        const g: Vec3Tuple = [Math.floor(goal[0]), Math.floor(goal[1]), Math.floor(goal[2])]
        const goalKey = keyOf(g[0], g[1], g[2])
        if (!visited.has(goalKey)) return undefined
        const raw: Vec3Tuple[] = [g]
        let traceKey = goalKey
        while (traceKey !== startKey) {
            const entry = parent.get(traceKey)
            if (entry === undefined) break
            for (let i = entry.via.length - 1; i >= 0; i--) raw.push(entry.via[i])
            raw.push(entry.pos)
            traceKey = entry.prevKey
        }
        raw.reverse()
        return simplifyPolyline(raw)
    }

    return {isReachable, pathTo, visitedCount: visited.size}
}

/** 真实 3D 体素双轨寻路（'walk' 步行无需跳跃 / 'parkour' 开放真实跳跃弧线） */
export const findVoxelPath = (
    canvas: VoxelCanvas,
    start: Vec3Tuple,
    goal: Vec3Tuple,
    track: NavTrack,
    maxExpansions = 80000,
): Vec3Tuple[] | undefined => {
    const s: Vec3Tuple = [Math.floor(start[0]), Math.floor(start[1]), Math.floor(start[2])]
    const g: Vec3Tuple = [Math.floor(goal[0]), Math.floor(goal[1]), Math.floor(goal[2])]
    if (!canvas.isWalkableStand(s[0], s[1], s[2]) || !canvas.isWalkableStand(g[0], g[1], g[2])) return undefined

    const special = buildSpecialNavEdges(canvas)
    const startKey = keyOf(s[0], s[1], s[2])
    const goalKey = keyOf(g[0], g[1], g[2])
    if (startKey === goalKey) return [s]

    const h = (p: Vec3Tuple): number => Math.abs(p[0] - g[0]) + Math.abs(p[1] - g[1]) * 1.4 + Math.abs(p[2] - g[2])
    const open = createMinHeap<Vec3Tuple>()
    const gScore = new Map<string, number>([[startKey, 0]])
    const parent = new Map<string, {prevKey: string; pos: Vec3Tuple; via: readonly Vec3Tuple[]}>()
    const closed = new Set<string>()
    open.push(h(s), s)

    let expanded = 0
    while (open.size() > 0 && expanded < maxExpansions) {
        const cur = open.pop()!
        const ck = keyOf(cur[0], cur[1], cur[2])
        if (closed.has(ck)) continue
        closed.add(ck)
        expanded++

        if (ck === goalKey) {
            const raw: Vec3Tuple[] = [cur]
            let traceKey = goalKey
            while (traceKey !== startKey) {
                const entry = parent.get(traceKey)
                if (entry === undefined) break
                for (let i = entry.via.length - 1; i >= 0; i--) raw.push(entry.via[i])
                raw.push(entry.pos)
                traceKey = entry.prevKey
            }
            raw.reverse()
            return simplifyPolyline(raw)
        }

        const curG = gScore.get(ck) ?? Number.POSITIVE_INFINITY
        const tryStep = (next: Vec3Tuple, stepCost: number, via: readonly Vec3Tuple[] = []): void => {
            const nk = keyOf(next[0], next[1], next[2])
            if (closed.has(nk)) return
            const ng = curG + stepCost
            if (ng < (gScore.get(nk) ?? Number.POSITIVE_INFINITY)) {
                gScore.set(nk, ng)
                parent.set(nk, {prevKey: ck, pos: cur, via})
                open.push(ng + h(next), next)
            }
        }

        for (const [dx, dz] of DIRS_4) {
            const nx = cur[0] + dx
            const nz = cur[2] + dz
            if (canvas.isWalkableStand(nx, cur[1], nz)) tryStep([nx, cur[1], nz], 1)
        }
        const specials = special.get(ck)
        if (specials !== undefined) {
            for (const sp of specials) tryStep(sp.to, sp.cost, sp.via)
        }
        if (track === 'parkour') {
            for (const jp of parkourJumpNeighbors(canvas, cur[0], cur[1], cur[2])) {
                tryStep(jp, 2.2)
            }
        }
    }
    return undefined
}

const carveHorizontalRun = (
    canvas: VoxelCanvas,
    x0: number, z0: number,
    x1: number, z1: number,
    y: number,
    floorMat: SurfaceMaterialId,
    halfW = 1,
): void => {
    const ix0 = Math.floor(x0)
    const iz0 = Math.floor(z0)
    const ix1 = Math.floor(x1)
    const iz1 = Math.floor(z1)
    const iy = Math.floor(y)
    const railOffset = halfW + 1
    const minXLeg = Math.min(ix0, ix1)
    const maxXLeg = Math.max(ix0, ix1)
    const minZLeg = Math.min(iz0, iz1)
    const maxZLeg = Math.max(iz0, iz1)
    const inRoadway = (rx: number, rz: number): boolean =>
        (rx >= minXLeg && rx <= maxXLeg && Math.abs(rz - iz0) <= halfW) ||
        (rz >= minZLeg && rz <= maxZLeg && Math.abs(rx - ix1) <= halfW)
    const decorateBridge = (x: number, z: number, axis: 'x' | 'z', stepIndex: number): void => {
        const isSpan = iy >= 3 && !canvas.isSolid(x, iy - 2, z)
        if (!isSpan) return
        if (stepIndex % 4 === 0) {
            for (let yy = iy - 2; yy >= 0; yy--) {
                if (canvas.isSolid(x, yy, z) || canvas.isSlopeOccupied(x, yy, z)) break
                canvas.set(x, yy, z, 'dark_stone')
            }
        }
        /* 仅在悬空桥段外侧点缀半砖矮护栏，绝不挤占 X/Z 任意一段通行路面 */
        for (const side of [-railOffset, railOffset] as const) {
            const rx = axis === 'z' ? x + side : x
            const rz = axis === 'x' ? z + side : z
            if (inRoadway(rx, rz)) continue
            if (canvas.inBounds(rx, iy, rz) && !canvas.isSolid(rx, iy, rz) && !canvas.isSlopeOccupied(rx, iy, rz)) {
                canvas.set(rx, iy - 1, rz, floorMat)
                canvas.set(rx, iy, rz, 'cracked_brick', VOXEL_SHAPE_SLAB_BOTTOM)
            }
        }
    }
    const stepX = ix1 >= ix0 ? 1 : -1
    const stepZ = iz1 >= iz0 ? 1 : -1
    /* 先铺满两段桥面，再装饰桥墩与外侧护栏，避免 L 拐角被后一段护栏阻断 */
    for (let x = ix0; ; x += stepX) {
        canvas.ensureWalkablePad(x, iy, iz0, halfW, floorMat, (Math.abs(x - ix0) % 4) === 0)
        if (x === ix1) break
    }
    for (let z = iz0; ; z += stepZ) {
        canvas.ensureWalkablePad(ix1, iy, z, halfW, floorMat, (Math.abs(z - iz0) % 4) === 0)
        if (z === iz1) break
    }
    for (let x = ix0; ; x += stepX) {
        decorateBridge(x, iz0, 'x', Math.abs(x - ix0))
        if (x === ix1) break
    }
    for (let z = iz0; ; z += stepZ) {
        decorateBridge(ix1, z, 'z', Math.abs(z - iz0))
        if (z === iz1) break
    }
}

export const buildDoorFrame = (
    canvas: VoxelCanvas,
    pos: Vec3Tuple,
    spanAxis: 'x' | 'z',
    mat: SurfaceMaterialId = 'gilded_stone',
): void => {
    const [cx, y, cz] = [Math.floor(pos[0]), Math.floor(pos[1]), Math.floor(pos[2])]
    for (let dy = 0; dy <= 3; dy++) {
        if (spanAxis === 'x') {
            canvas.set(cx - 2, y + dy, cz, mat)
            canvas.set(cx + 2, y + dy, cz, mat)
        } else {
            canvas.set(cx, y + dy, cz - 2, mat)
            canvas.set(cx, y + dy, cz + 2, mat)
        }
    }
    for (let k = -2; k <= 2; k++) {
        if (spanAxis === 'x') canvas.set(cx + k, y + 3, cz, mat)
        else canvas.set(cx, y + 3, cz + k, mat)
    }
    for (let k = -1; k <= 1; k++) {
        const x = spanAxis === 'x' ? cx + k : cx
        const z = spanAxis === 'z' ? cz + k : cz
        canvas.set(x, y - 1, z, 'dark_stone')
        canvas.clearBox(x, y, z, x, y + 2, z)
    }
}

const tryPlaceSlopeWithNudge = (
    canvas: VoxelCanvas,
    id: string,
    baseX: number,
    baseY: number,
    baseZ: number,
    size: number,
    riseDir: SocketDir,
    material: SurfaceMaterialId,
    runRatio: SlopeRunRatio = 1,
    width = size,
    meta?: {readonly edgeId?: string; readonly fromNodeId?: string; readonly toNodeId?: string; readonly ownerNodeId?: string},
): PlacedSlopeSpec | undefined => {
    const nudges = [0, 2, -2, 4, -4]
    const perpX = riseDir === '+z' || riseDir === '-z' ? 1 : 0
    const perpZ = riseDir === '+x' || riseDir === '-x' ? 1 : 0
    for (const d of nudges) {
        const res = canvas.placeSlopeRamp(id, baseX + perpX * d, baseY, baseZ + perpZ * d, size, riseDir, material, material, runRatio, width, meta)
        if (res !== undefined) return res
    }
    return undefined
}

export const buildAndVerifyWalkConnection = (
    canvas: VoxelCanvas,
    idPrefix: string,
    from: Vec3Tuple,
    to: Vec3Tuple,
    floorMat: SurfaceMaterialId,
    preferKickLadder = false,
    maxRunRatio: SlopeRunRatio = 3,
    preferredWidth?: number,
    preferredTransit?: 'corridor' | 'slope' | 'ladder' | 'elevator',
    meta?: {readonly edgeId?: string; readonly fromNodeId?: string; readonly toNodeId?: string; readonly ownerNodeId?: string},
): {
    readonly path: readonly Vec3Tuple[] | undefined
    readonly midDoorPos: Vec3Tuple
    readonly spanAxis: 'x' | 'z'
    readonly doorFromDir: SocketDir
    readonly repaired: boolean
} => {
    const dx = to[0] - from[0]
    const dz = to[2] - from[2]
    const majorAxis: 'x' | 'z' = Math.abs(dx) >= Math.abs(dz) ? 'x' : 'z'
    const spanAxis: 'x' | 'z' = majorAxis === 'x' ? 'z' : 'x'
    const doorFromDir: SocketDir = majorAxis === 'x'
        ? (dx >= 0 ? '-x' : '+x')
        : (dz >= 0 ? '-z' : '+z')
    const midX = Math.round((from[0] + to[0]) / 2)
    const midZ = Math.round((from[2] + to[2]) / 2)

    canvas.ensureWalkablePad(from[0], from[1], from[2], 1, floorMat)
    canvas.ensureWalkablePad(to[0], to[1], to[2], 1, floorMat)

    const dy = to[1] - from[1]
    if (dy === 0) {
        carveHorizontalRun(canvas, from[0], from[2], to[0], to[2], from[1], floorMat, 1)
    } else if (preferredTransit === 'elevator' && Math.abs(dy) >= 4) {
        const low = from[1] < to[1] ? from : to
        const high = from[1] < to[1] ? to : from
        const elevCandidates: ReadonlyArray<readonly [number, number]> = [
            [midX, midZ],
            [midX + 2, midZ],
            [midX - 2, midZ],
            [midX, midZ + 2],
            [midX, midZ - 2],
        ]
        let placedElevator = false
        for (const [ex, ez] of elevCandidates) {
            const elev = canvas.placeElevator(
                `${idPrefix}_elevator`,
                ex,
                ez,
                low[1],
                high[1],
                `elev_${idPrefix}`,
                meta?.ownerNodeId,
            )
            if (elev !== undefined) {
                carveHorizontalRun(canvas, low[0], low[2], elev.bottomStand[0], elev.bottomStand[2], low[1], floorMat, 1)
                carveHorizontalRun(canvas, elev.bottomStand[0], elev.bottomStand[2], low[0], low[2], low[1], floorMat, 1)
                carveHorizontalRun(canvas, high[0], high[2], elev.topStand[0], elev.topStand[2], high[1], floorMat, 1)
                carveHorizontalRun(canvas, elev.topStand[0], elev.topStand[2], high[0], high[2], high[1], floorMat, 1)
                placedElevator = true
                break
            }
        }
        if (!placedElevator) {
            const facingDir: SocketDir = majorAxis === 'x'
                ? (low[0] >= high[0] ? '+x' : '-x')
                : (low[2] >= high[2] ? '+z' : '-z')
            const ladder = canvas.placeLadder(`${idPrefix}_ladder`, midX, midZ, low[1], high[1], facingDir, true, meta?.ownerNodeId)
            if (ladder !== undefined) {
                carveHorizontalRun(canvas, low[0], low[2], ladder.bottomStand[0], ladder.bottomStand[2], low[1], floorMat, 1)
                carveHorizontalRun(canvas, high[0], high[2], ladder.topStand[0], ladder.topStand[2], high[1], floorMat, 1)
            }
        }
    } else if ((preferKickLadder || preferredTransit === 'ladder') && Math.abs(dy) >= 2) {
        const high = from[1] > to[1] ? from : to
        const low = from[1] > to[1] ? to : from
        const facingDir: SocketDir = majorAxis === 'x'
            ? (low[0] >= high[0] ? '+x' : '-x')
            : (low[2] >= high[2] ? '+z' : '-z')
        const lx = majorAxis === 'x' ? midX : high[0]
        const lz = majorAxis === 'z' ? midZ : high[2]
        const ladderId = preferKickLadder ? `${idPrefix}_kick_ladder` : `${idPrefix}_ladder`
        const ladder = canvas.placeLadder(ladderId, lx, lz, low[1], high[1], facingDir, !preferKickLadder, meta?.ownerNodeId)
        if (ladder !== undefined) {
            carveHorizontalRun(canvas, high[0], high[2], ladder.topStand[0], ladder.topStand[2], high[1], floorMat, 1)
            carveHorizontalRun(canvas, low[0], low[2], ladder.bottomStand[0], ladder.bottomStand[2], low[1], floorMat, 1)
        }
    } else {
        const low = from[1] < to[1] ? from : to
        const high = from[1] < to[1] ? to : from
        const rise = high[1] - low[1]
        const riseDir: SocketDir = majorAxis === 'x'
            ? (high[0] >= low[0] ? '+x' : '-x')
            : (high[2] >= low[2] ? '+z' : '-z')
        const horizSpan = majorAxis === 'x' ? Math.abs(high[0] - low[0]) : Math.abs(high[2] - low[2])

        let placedSlope = false
        if (rise >= 1 && rise <= 8) {
            const targetWidth = preferredWidth ?? rise
            for (const runRatio of SLOPE_RUN_RATIOS) {
                const run = rise * runRatio
                if (runRatio > maxRunRatio || horizSpan < run + SLOPE_LANDING_SPAN) continue
                let slope: PlacedSlopeSpec | undefined
                for (let width = targetWidth; width >= Math.min(targetWidth, SLOPE_WIDTHS[0]); width--) {
                    const halfW = Math.floor(width / 2)
                    const bx = majorAxis === 'x'
                        ? Math.round((low[0] + high[0] - run) / 2)
                        : Math.max(1, Math.min(canvas.sizeX - width - 2, low[0] - halfW))
                    const bz = majorAxis === 'z'
                        ? Math.round((low[2] + high[2] - run) / 2)
                        : Math.max(1, Math.min(canvas.sizeZ - width - 2, low[2] - halfW))
                    slope = tryPlaceSlopeWithNudge(canvas, idPrefix + '_slope', bx, low[1], bz, rise, riseDir, floorMat, runRatio, width, meta)
                    if (slope !== undefined) break
                }
                if (slope !== undefined) {
                    carveHorizontalRun(canvas, low[0], low[2], slope.lowStand[0], slope.lowStand[2], low[1], floorMat, 1)
                    carveHorizontalRun(canvas, slope.highStand[0], slope.highStand[2], high[0], high[2], high[1], floorMat, 1)
                    placedSlope = true
                    break
                }
            }
        }
        if (!placedSlope && rise > 8) {
            const midRise = Math.floor(rise / 2)
            const rem = rise - midRise
            if (midRise >= 2 && midRise <= 8 && rem >= 2 && rem <= 8 && horizSpan >= rise + 4) {
                const midY = low[1] + midRise
                const seg1 = tryPlaceSlopeWithNudge(
                    canvas,
                    `${idPrefix}_slope_a`,
                    majorAxis === 'x' ? Math.min(low[0], high[0]) + 2 : Math.max(1, low[0] - 2),
                    low[1],
                    majorAxis === 'z' ? Math.min(low[2], high[2]) + 2 : Math.max(1, low[2] - 2),
                    midRise,
                    riseDir,
                    floorMat,
                    1,
                    midRise,
                    meta,
                )
                const seg2 = tryPlaceSlopeWithNudge(
                    canvas,
                    `${idPrefix}_slope_b`,
                    majorAxis === 'x' ? Math.max(low[0], high[0]) - rem - 2 : Math.max(1, high[0] - 2),
                    midY,
                    majorAxis === 'z' ? Math.max(low[2], high[2]) - rem - 2 : Math.max(1, high[2] - 2),
                    rem,
                    riseDir,
                    floorMat,
                    1,
                    rem,
                    meta,
                )
                if (seg1 !== undefined && seg2 !== undefined) {
                    carveHorizontalRun(canvas, low[0], low[2], seg1.lowStand[0], seg1.lowStand[2], low[1], floorMat, 1)
                    carveHorizontalRun(canvas, seg1.highStand[0], seg1.highStand[2], seg2.lowStand[0], seg2.lowStand[2], midY, floorMat, 1)
                    carveHorizontalRun(canvas, seg2.highStand[0], seg2.highStand[2], high[0], high[2], high[1], floorMat, 1)
                    placedSlope = true
                }
            }
        }
        if (!placedSlope && rise >= 2) {
            const facingDir: SocketDir = majorAxis === 'x'
                ? (low[0] >= high[0] ? '+x' : '-x')
                : (low[2] >= high[2] ? '+z' : '-z')
            const ladder = canvas.placeLadder(`${idPrefix}_ladder`, midX, midZ, low[1], high[1], facingDir, true, meta?.ownerNodeId)
            if (ladder !== undefined) {
                carveHorizontalRun(canvas, low[0], low[2], ladder.bottomStand[0], ladder.bottomStand[2], low[1], floorMat, 1)
                carveHorizontalRun(canvas, high[0], high[2], ladder.topStand[0], ladder.topStand[2], high[1], floorMat, 1)
            }
        } else if (!placedSlope && rise === 1) {
            const slope = tryPlaceSlopeWithNudge(canvas, `${idPrefix}_slope_step`, midX, Math.max(1, low[1] - 1), midZ, 2, riseDir, floorMat, 1, 2, meta)
            if (slope !== undefined) {
                carveHorizontalRun(canvas, low[0], low[2], slope.lowStand[0], slope.lowStand[2], low[1] - 1, floorMat, 1)
                carveHorizontalRun(canvas, slope.highStand[0], slope.highStand[2], high[0], high[2], high[1], floorMat, 1)
            }
        }
    }

    let verified = findVoxelPath(canvas, from, to, 'walk')
    let repaired = false
    if (verified === undefined) {
        repaired = true
        const low = from[1] <= to[1] ? from : to
        const high = from[1] <= to[1] ? to : from
        if (high[1] === low[1]) {
            carveHorizontalRun(canvas, low[0], low[2], high[0], high[2], low[1], floorMat, 1)
        } else {
            const repairFacing: SocketDir = majorAxis === 'x'
                ? (low[0] >= high[0] ? '+x' : '-x')
                : (low[2] >= high[2] ? '+z' : '-z')
            const perpX = majorAxis === 'z' ? 1 : 0
            const perpZ = majorAxis === 'x' ? 1 : 0
            const candidates: Array<readonly [number, number]> = []
            for (const t of [0.5, 0.25, 0.75]) {
                const bx = Math.round(low[0] + (high[0] - low[0]) * t)
                const bz = Math.round(low[2] + (high[2] - low[2]) * t)
                for (const d of [0, 2, -2, 4, -4, 6, -6]) {
                    candidates.push([bx + perpX * d, bz + perpZ * d])
                }
            }
            for (const [cx, cz] of candidates) {
                const lx = Math.max(2, Math.min(canvas.sizeX - 3, cx))
                const lz = Math.max(2, Math.min(canvas.sizeZ - 3, cz))
                const ladder = canvas.placeLadder(`${idPrefix}_repair_ladder`, lx, lz, low[1], high[1], repairFacing, true, meta?.ownerNodeId)
                if (ladder !== undefined) {
                    carveHorizontalRun(canvas, low[0], low[2], ladder.bottomStand[0], ladder.bottomStand[2], low[1], floorMat, 1)
                    carveHorizontalRun(canvas, ladder.bottomStand[0], ladder.bottomStand[2], low[0], low[2], low[1], floorMat, 1)
                    carveHorizontalRun(canvas, high[0], high[2], ladder.topStand[0], ladder.topStand[2], high[1], floorMat, 1)
                    carveHorizontalRun(canvas, ladder.topStand[0], ladder.topStand[2], high[0], high[2], high[1], floorMat, 1)
                    break
                }
            }
        }
        verified = findVoxelPath(canvas, from, to, 'walk')
    }

    return {
        path: verified,
        midDoorPos: [midX, Math.min(from[1], to[1]), midZ],
        spanAxis,
        doorFromDir,
        repaired,
    }
}

export const buildAndVerifyParkourConnection = (
    canvas: VoxelCanvas,
    fromRoof: Vec3Tuple,
    toRoof: Vec3Tuple,
): readonly Vec3Tuple[] | undefined => {
    canvas.ensureWalkablePad(fromRoof[0], fromRoof[1], fromRoof[2], 1, 'slate')
    canvas.ensureWalkablePad(toRoof[0], toRoof[1], toRoof[2], 1, 'slate')

    const existing = findVoxelPath(canvas, fromRoof, toRoof, 'parkour', 22000)
    if (existing !== undefined) return existing

    const dx = toRoof[0] - fromRoof[0]
    const dz = toRoof[2] - fromRoof[2]
    const majorX = Math.abs(dx) >= Math.abs(dz)
    const high = fromRoof[1] >= toRoof[1] ? fromRoof : toRoof
    const low = fromRoof[1] >= toRoof[1] ? toRoof : fromRoof
    const midX = Math.round((fromRoof[0] + toRoof[0]) / 2)
    const midZ = Math.round((fromRoof[2] + toRoof[2]) / 2)

    if (majorX) {
        const dirToLow = low[0] >= high[0] ? 1 : -1
        carveHorizontalRun(canvas, high[0], high[2], midX - dirToLow, high[2], high[1], 'aged_wood', 1)
        carveHorizontalRun(canvas, midX + dirToLow, low[2], low[0], low[2], low[1], 'aged_wood', 1)
        if (high[1] - low[1] > 2) {
            canvas.ensureWalkablePad(midX, low[1] + 2, Math.round((high[2] + low[2]) / 2), 1, 'aged_wood', true)
        }
    } else {
        const dirToLow = low[2] >= high[2] ? 1 : -1
        carveHorizontalRun(canvas, high[0], high[2], high[0], midZ - dirToLow, high[1], 'aged_wood', 1)
        carveHorizontalRun(canvas, low[0], midZ + dirToLow, low[0], low[2], low[1], 'aged_wood', 1)
        if (high[1] - low[1] > 2) {
            canvas.ensureWalkablePad(Math.round((high[0] + low[0]) / 2), low[1] + 2, midZ, 1, 'aged_wood', true)
        }
    }

    let path = findVoxelPath(canvas, fromRoof, toRoof, 'parkour', 28000)
    if (path === undefined) {
        const midY = Math.round((high[1] + low[1]) / 2)
        carveHorizontalRun(canvas, high[0], high[2], midX, midZ, high[1], 'aged_wood', 1)
        canvas.ensureWalkablePad(midX, midY, midZ, 1, 'aged_wood', true)
        carveHorizontalRun(canvas, midX, midZ, low[0], low[2], low[1], 'aged_wood', 1)
        path = findVoxelPath(canvas, fromRoof, toRoof, 'parkour', 28000)
    }
    return path
}
