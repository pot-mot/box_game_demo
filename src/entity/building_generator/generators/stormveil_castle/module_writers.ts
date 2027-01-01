import {createRng} from '../rng.ts'
import {gothicSpire, pointedArchOpening} from '../architecture.ts'
import type {SocketDir, VoxelCanvas} from '../composite/index.ts'
import {stampBuildingIntoNode} from './building_pool.ts'
import type {MacroGraphResult} from './macro_graph.ts'
import type {MacroCastleNode, PlacedPropSpec} from './types.ts'

/* 轻量确定性 2D 平滑值噪声（用于有机海崖轮廓，无外部依赖） */
const hash2D = (ix: number, iz: number, seed: number): number => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ seed
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t)

const valueNoise2D = (x: number, z: number, seed: number): number => {
    const ix = Math.floor(x)
    const iz = Math.floor(z)
    const fx = smoothstep(x - ix)
    const fz = smoothstep(z - iz)
    const a = hash2D(ix, iz, seed)
    const b = hash2D(ix + 1, iz, seed)
    const c = hash2D(ix, iz + 1, seed)
    const d = hash2D(ix + 1, iz + 1, seed)
    return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz
}

const fbm2D = (x: number, z: number, seed: number): number =>
    valueNoise2D(x, z, seed) * 0.65 + valueNoise2D(x * 2.13, z * 2.13, seed ^ 0x51a7) * 0.35

/** 到节点足迹矩形的最近距离（内部为 0） */
const distToNodeRect = (x: number, z: number, n: MacroCastleNode): number => {
    const dx = x < n.x0 ? n.x0 - x : x >= n.x0 + n.sizeX ? x - (n.x0 + n.sizeX - 1) : 0
    const dz = z < n.z0 ? n.z0 - z : z >= n.z0 + n.sizeZ ? z - (n.z0 + n.sizeZ - 1) : 0
    return Math.hypot(dx, dz)
}

/** 计算有机海崖顶面高度图（-1 表示海上空地，>= 0 表示崖顶 y 索引） */
const buildOrganicCliffHeightMap = (
    sizeX: number,
    sizeZ: number,
    nodes: readonly MacroCastleNode[],
    seed: number,
): Int16Array => {
    const heights = new Int16Array(sizeX * sizeZ)
    heights.fill(-1)
    for (let x = 0; x < sizeX; x++) {
        for (let z = 0; z < sizeZ; z++) {
            let bestDist = Infinity
            let bestFloor = 4
            for (const n of nodes) {
                const d = distToNodeRect(x, z, n)
                if (d < bestDist) {
                    bestDist = d
                    bestFloor = n.floorY - 1
                }
            }
            const noise = (fbm2D(x / 14, z / 14, seed ^ 0x337799) - 0.5) * 6.5
            const reach = 4.2 + noise
            if (bestDist <= reach) {
                const edgeDrop = bestDist > reach - 1.8 ? 1 : 0
                heights[x * sizeZ + z] = Math.max(1, bestFloor - edgeDrop)
            }
        }
    }
    return heights
}

/** 构建整座城堡的有机多阶海崖基座（彻底取代按格子切直角的矩形石墩） */
export const writeCliffFoundation = (
    canvas: VoxelCanvas,
    graph: MacroGraphResult,
    seed: number,
): Int16Array => {
    const rng = createRng(seed ^ 0x22446688)
    const heights = buildOrganicCliffHeightMap(canvas.sizeX, canvas.sizeZ, graph.nodes, seed)
    for (let x = 0; x < canvas.sizeX; x++) {
        for (let z = 0; z < canvas.sizeZ; z++) {
            const topY = heights[x * canvas.sizeZ + z]
            if (topY < 0) continue
            for (let y = 0; y <= topY; y++) {
                const mat = y === topY
                    ? (rng() < 0.24 ? 'mossy_stone' : 'dark_stone')
                    : y <= 2
                        ? (rng() < 0.5 ? 'mossy_stone' : 'rock')
                        : (rng() < 0.16 ? 'cracked_brick' : 'dark_stone')
                canvas.set(x, y, z, mat)
            }
        }
    }
    return heights
}

/**
 * 沿有机海崖台地外缘构建一圈连续哥特外城墙、锯齿垛口与转角尖塔，
 * 把散落在 BSP 切片里的建筑群包裹融合成一座完整城堡。
 */
export const writeCastleCurtainWall = (
    canvas: VoxelCanvas,
    graph: MacroGraphResult,
    cliffHeights: Int16Array,
    seed: number,
): void => {
    const rng = createRng(seed ^ 0x8833aa55)
    const {sizeX, sizeZ} = canvas
    const isLand = (x: number, z: number): boolean =>
        x >= 0 && x < sizeX && z >= 0 && z < sizeZ && cliffHeights[x * sizeZ + z] >= 0

    const isBorder = (x: number, z: number): boolean => {
        if (!isLand(x, z)) return false
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
            if (!isLand(x + dx, z + dz)) return true
        }
        return false
    }

    const wallCols: Array<readonly [number, number, number]> = []
    for (let x = 1; x < sizeX - 1; x++) {
        for (let z = 1; z < sizeZ - 1; z++) {
            if (!isBorder(x, z)) continue
            /* 避开正门入口外前庭与内部节点核心区 */
            const insideNode = graph.nodes.some(n =>
                x >= n.x0 && x < n.x0 + n.sizeX && z >= n.z0 && z < n.z0 + n.sizeZ,
            )
            if (insideNode) continue
            const baseH = cliffHeights[x * sizeZ + z]
            if (baseH < 2) continue
            const wallTop = Math.min(canvas.sizeY - 8, baseH + 4)
            /* 局部轻微风化残缺，保持连续感又不死板 */
            const weatheredDrop = rng() < 0.08 ? 1 : 0
            const top = Math.max(baseH + 2, wallTop - weatheredDrop)
            for (let y = baseH + 1; y <= top; y++) {
                const mat = y === top ? 'cracked_brick' : rng() < 0.14 ? 'mossy_stone' : 'dark_stone'
                canvas.set(x, y, z, mat)
            }
            if ((x + z) % 2 === 0 && weatheredDrop === 0) {
                canvas.set(x, top + 1, z, 'dark_stone')
            }
            wallCols.push([x, top, z])
        }
    }

    /* 在外城墙四个象限最外侧拐点各立一座转角棱堡尖塔，强化城堡包络剪影 */
    const writer = canvas.offsetWriter(0, 0, 0)
    const quadrants: ReadonlyArray<(x: number, z: number) => number> = [
        (x, z) => -x - z,
        (x, z) => x - z,
        (x, z) => -x + z,
        (x, z) => x + z,
    ]
    for (const scoreFn of quadrants) {
        let best: readonly [number, number, number] | undefined
        let bestScore = -Infinity
        for (const col of wallCols) {
            const s = scoreFn(col[0], col[2])
            if (s > bestScore) {
                bestScore = s
                best = col
            }
        }
        if (best === undefined) continue
        const [bx, topY, bz] = best
        const tx = Math.max(2, Math.min(sizeX - 6, bx - 2))
        const tz = Math.max(2, Math.min(sizeZ - 6, bz - 2))
        const towerTop = Math.min(canvas.sizeY - 8, topY + 6)
        canvas.fillBox(tx, Math.max(1, topY - 4), tz, tx + 3, towerTop, tz + 3, 'dark_stone')
        gothicSpire(writer, tx, towerTop + 1, tz, 4, 4, 5, 'slate', 'gilded_stone')
    }
}

/** 写单座节点建筑：去掉一刀切平顶盖板保留真实天际线，并为大型节点追加 L/T 型侧翼体量 */
export const writeMacroNodeArchitecture = (
    canvas: VoxelCanvas,
    node: MacroCastleNode,
    seed: number,
    propsOut: PlacedPropSpec[],
): void => {
    const rng = createRng(seed ^ (node.gx * 73856093) ^ (node.gz * 19349663) ^ 0x993311)
    const {x0, z0, sizeX: w, sizeZ: d, floorY, roofY} = node
    const x1 = x0 + w - 1
    const z1 = z0 + d - 1
    const cx = x0 + Math.floor(w / 2)

    /* 1. 调用建筑池写入旋转后的参数化预制体 / 独立建筑 / 露天庭院 */
    stampBuildingIntoNode(canvas, node, node.buildingRecipe, seed, propsOut)

    /* 2. 夯实主底板，确保所有建筑类型在 floorY 均无缝承重 */
    canvas.fillBox(x0, floorY - 1, z0, x1, floorY - 1, z1, 'dark_stone')

    /* 3. 大型建筑若切片边缘有余量，追加错位小附翼/角塔形成 L/T 型复合轮廓 */
    if (
        (node.role === 'boss_citadel' || node.role === 'chapel' || node.role === 'dark_wing' || node.role === 'rooftop_ward') &&
        node.sliceX0 + node.sliceSizeX - (x1 + 1) >= 5 &&
        d >= 12
    ) {
        const ax0 = x1 + 1
        const aw = Math.min(5, node.sliceX0 + node.sliceSizeX - ax0 - 1)
        const ad = Math.max(6, Math.floor(d * 0.42))
        const az0 = z0 + Math.floor(rng() * Math.max(1, d - ad))
        const wingTop = Math.min(canvas.sizeY - 6, floorY + (node.role === 'boss_citadel' ? 9 : 6))
        if (aw >= 3) {
            canvas.fillBox(ax0, floorY - 1, az0, ax0 + aw - 1, wingTop, az0 + ad - 1, 'dark_stone')
            canvas.clearBox(ax0 + 1, floorY, az0 + 1, ax0 + aw - 2, wingTop - 1, az0 + ad - 2)
            const writer = canvas.offsetWriter(0, 0, 0)
            gothicSpire(writer, ax0, wingTop + 1, az0, aw, ad, 4, 'slate', 'cracked_brick')
        }
    }

    /* 4. 不再铺设整块平顶盖板！仅在 roofHub 处设紧凑 3×3 观景台与屋顶梯，完整保留坡顶/尖塔天际线 */
    if (roofY !== undefined && node.roofHub !== undefined) {
        const [rx, ry, rz] = node.roofHub
        const deckMat = node.role === 'cliff_walkway' ? 'aged_wood' : 'slate'
        canvas.ensureWalkablePad(rx, ry, rz, 1, deckMat, true)
        if (node.roofLadder) {
            canvas.placeLadder(`${node.id}_roof_ladder`, Math.max(x0 + 1, rx - 1), rz, floorY, ry, '+x', true, node.id)
        }
        propsOut.push(
            {kind: 'brazier', material: 'wrought_iron', position: [rx, ry, rz], yawQuarter: 0},
        )
    }

    /* 5. 确保主枢纽点始终带 3×3 实心站立平台与净空 */
    canvas.ensureWalkablePad(node.hub[0], node.hub[1], node.hub[2], 1, 'dark_stone')
    if (node.role === 'bell_tower') {
        propsOut.push(
            {kind: 'tattered_banner', material: 'banner_cloth', position: [cx, floorY + 5, z0], yawQuarter: 2},
        )
    }
}

/** 根据入口边界朝向，在正门外侧开凿宏伟尖拱并修筑平坦前庭出生台地（绝不悬空） */
export const writeEntryApproach = (
    canvas: VoxelCanvas,
    entryNode: MacroCastleNode,
    entryEdge: SocketDir,
): {readonly spawnPos: readonly [number, number, number]; readonly bonfirePos: readonly [number, number, number]; readonly portalPos: readonly [number, number, number]} => {
    const {x0, z0, sizeX: w, sizeZ: d, floorY} = entryNode
    const cx = x0 + Math.floor(w / 2)
    const cz = z0 + Math.floor(d / 2)
    const writer = canvas.offsetWriter(0, 0, 0)

    if (entryEdge === '-z') {
        const padZ0 = Math.max(0, z0 - 5)
        canvas.fillBox(cx - 4, 0, padZ0, cx + 4, floorY - 1, z0, 'dark_stone')
        canvas.clearBox(cx - 4, floorY, padZ0, cx + 4, Math.min(canvas.sizeY - 1, floorY + 6), z0)
        pointedArchOpening(writer, cx, floorY, z0, 'x', 4, 5, 2, 'gilded_stone')
        return {
            spawnPos: [cx, floorY, Math.max(1, z0 - 3)],
            bonfirePos: [cx - 3, floorY, Math.max(1, z0 - 2)],
            portalPos: [cx, floorY, padZ0],
        }
    }
    if (entryEdge === '-x') {
        const padX0 = Math.max(0, x0 - 5)
        canvas.fillBox(padX0, 0, cz - 4, x0, floorY - 1, cz + 4, 'dark_stone')
        canvas.clearBox(padX0, floorY, cz - 4, x0, Math.min(canvas.sizeY - 1, floorY + 6), cz + 4)
        pointedArchOpening(writer, x0, floorY, cz, 'z', 4, 5, 2, 'gilded_stone')
        return {
            spawnPos: [Math.max(1, x0 - 3), floorY, cz],
            bonfirePos: [Math.max(1, x0 - 2), floorY, cz - 3],
            portalPos: [padX0, floorY, cz],
        }
    }
    const x1 = x0 + w - 1
    const padX1 = Math.min(canvas.sizeX - 1, x1 + 5)
    canvas.fillBox(x1, 0, cz - 4, padX1, floorY - 1, cz + 4, 'dark_stone')
    canvas.clearBox(x1, floorY, cz - 4, padX1, Math.min(canvas.sizeY - 1, floorY + 6), cz + 4)
    pointedArchOpening(writer, x1, floorY, cz, 'z', 4, 5, 2, 'gilded_stone')
    return {
        spawnPos: [Math.min(canvas.sizeX - 2, x1 + 3), floorY, cz],
        bonfirePos: [Math.min(canvas.sizeX - 2, x1 + 2), floorY, cz - 3],
        portalPos: [padX1, floorY, cz],
    }
}

/** 为后山崖底密室沿最靠城堡外缘的一侧开凿观景大拱门与接驳露台（钳位在本节点切片边界内） */
export const writeExitPortalArch = (
    canvas: VoxelCanvas,
    exitNode: MacroCastleNode,
    graph: MacroGraphResult,
): {readonly dir: SocketDir; readonly position: readonly [number, number, number]} => {
    const {x0, z0, sizeX: w, sizeZ: d, floorY, sliceX0, sliceZ0, sliceSizeX, sliceSizeZ} = exitNode
    const x1 = x0 + w - 1
    const z1 = z0 + d - 1
    const sx0 = sliceX0
    const sx1 = sliceX0 + sliceSizeX - 1
    const sz0 = sliceZ0
    const sz1 = sliceZ0 + sliceSizeZ - 1
    const cx = x0 + Math.floor(w / 2)
    const cz = z0 + Math.floor(d / 2)
    const writer = canvas.offsetWriter(0, 0, 0)

    const rawCandidates: Array<{dir: SocketDir; dist: number; fitsSlice: boolean}> = [
        {dir: '+z', dist: canvas.sizeZ - 1 - z1, fitsSlice: sz1 - z1 >= 3},
        {dir: '+x', dist: canvas.sizeX - 1 - x1, fitsSlice: sx1 - x1 >= 3},
        {dir: '-x', dist: x0, fitsSlice: x0 - sx0 >= 3},
        {dir: '-z', dist: z0, fitsSlice: z0 - sz0 >= 3},
    ]
    const candidates = rawCandidates.filter(c => c.dir !== graph.entryEdge)
    candidates.sort((a, b) => (a.fitsSlice === b.fitsSlice ? a.dist - b.dist : a.fitsSlice ? -1 : 1))
    const dir = candidates[0]?.dir ?? '+z'

    if (dir === '+z') {
        const padZ1 = Math.min(sz1, z1 + 3)
        canvas.fillBox(cx - 3, 0, z1, cx + 3, floorY - 1, padZ1, 'mossy_stone')
        canvas.clearBox(cx - 3, floorY, z1, cx + 3, Math.min(canvas.sizeY - 1, floorY + 5), padZ1)
        pointedArchOpening(writer, cx, floorY, z1, 'x', 5, 5, 2, 'gilded_stone')
        return {dir, position: [cx, floorY, padZ1]}
    }
    if (dir === '-z') {
        const padZ0 = Math.max(sz0, z0 - 3)
        canvas.fillBox(cx - 3, 0, padZ0, cx + 3, floorY - 1, z0, 'mossy_stone')
        canvas.clearBox(cx - 3, floorY, padZ0, cx + 3, Math.min(canvas.sizeY - 1, floorY + 5), z0)
        pointedArchOpening(writer, cx, floorY, z0, 'x', 5, 5, 2, 'gilded_stone')
        return {dir, position: [cx, floorY, padZ0]}
    }
    if (dir === '+x') {
        const padX1 = Math.min(sx1, x1 + 3)
        canvas.fillBox(x1, 0, cz - 3, padX1, floorY - 1, cz + 3, 'mossy_stone')
        canvas.clearBox(x1, floorY, cz - 3, padX1, Math.min(canvas.sizeY - 1, floorY + 5), cz + 3)
        pointedArchOpening(writer, x1, floorY, cz, 'z', 5, 5, 2, 'gilded_stone')
        return {dir, position: [padX1, floorY, cz]}
    }
    const padX0 = Math.max(sx0, x0 - 3)
    canvas.fillBox(padX0, 0, cz - 3, x0, floorY - 1, cz + 3, 'mossy_stone')
    canvas.clearBox(padX0, floorY, cz - 3, x0, Math.min(canvas.sizeY - 1, floorY + 5), cz + 3)
    pointedArchOpening(writer, x0, floorY, cz, 'z', 5, 5, 2, 'gilded_stone')
    return {dir, position: [padX0, floorY, cz]}
}
