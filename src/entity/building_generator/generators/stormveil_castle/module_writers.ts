import {createRng} from '../rng.ts'
import {pointedArchOpening} from '../architecture.ts'
import type {SocketDir, VoxelCanvas} from '../composite/index.ts'
import {stampBuildingIntoNode} from './building_pool.ts'
import type {MacroGraphResult} from './macro_graph.ts'
import type {MacroCastleNode, PlacedPropSpec} from './types.ts'

/** 为所有活跃宏格铺设连续、带天然岩壁切面的微缩海崖基座，并在入口前方铺平出生前庭台地 */
export const writeCliffFoundation = (
    canvas: VoxelCanvas,
    graph: MacroGraphResult,
    seed: number,
): void => {
    const rng = createRng(seed ^ 0x22446688)
    for (const node of graph.nodes) {
        const topFloor = node.floorY - 1
        const sx0 = node.sliceX0
        const sx1 = node.sliceX0 + node.sliceSizeX - 1
        const sz0 = node.sliceZ0
        const sz1 = node.sliceZ0 + node.sliceSizeZ - 1
        for (let y = 0; y <= topFloor; y++) {
            /* 越靠近海平面，基座向外微扩形成稳固陡峭的断崖岩脚，并严格钳位在本节点切片边界内 */
            const skirt = y <= 2 ? 2 : y <= topFloor - 2 ? 1 : 0
            const x0 = Math.max(sx0, node.x0 - skirt)
            const x1 = Math.min(sx1, node.x0 + node.sizeX - 1 + skirt)
            const z0 = Math.max(sz0, node.z0 - skirt)
            const z1 = Math.min(sz1, node.z0 + node.sizeZ - 1 + skirt)
            for (let x = x0; x <= x1; x++) {
                for (let z = z0; z <= z1; z++) {
                    const edge = x === x0 || x === x1 || z === z0 || z === z1
                    if (y < topFloor && edge && rng() < 0.22) continue
                    const mat = y === topFloor
                        ? (rng() < 0.18 ? 'mossy_stone' : 'dark_stone')
                        : y <= 2
                            ? (rng() < 0.45 ? 'mossy_stone' : 'rock')
                            : (rng() < 0.16 ? 'cracked_brick' : 'dark_stone')
                    canvas.set(x, y, z, mat)
                }
            }
        }
    }
}

/** 写单座节点的破败哥特建筑主体（经建筑池调用参数化预制体与独立建筑，保障底板、枢纽平台与屋顶跑酷平面） */
export const writeMacroNodeArchitecture = (
    canvas: VoxelCanvas,
    node: MacroCastleNode,
    seed: number,
    propsOut: PlacedPropSpec[],
): void => {
    const {x0, z0, sizeX: w, sizeZ: d, floorY, roofY} = node
    const x1 = x0 + w - 1
    const z1 = z0 + d - 1
    const cx = x0 + Math.floor(w / 2)
    const cz = z0 + Math.floor(d / 2)

    /* 1. 调用建筑池写入预制体 / 独立建筑 */
    stampBuildingIntoNode(canvas, node, node.buildingRecipe, seed, propsOut)

    /* 2. 夯实主底板，确保所有建筑类型在 floorY 均无缝承重 */
    canvas.fillBox(x0, floorY - 1, z0, x1, floorY - 1, z1, 'dark_stone')

    /* 3. 若规划了可跑酷屋顶层，则补充屋顶走道与屋顶梯，保证双轨连通稳定 */
    if (roofY !== undefined) {
        const rimMat = node.role === 'cliff_walkway' ? 'aged_wood' : 'slate'
        canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z1 - 1, rimMat)
        if (node.roofLadder) {
            canvas.placeLadder(`${node.id}_roof_ladder`, x0 + 2, cz, floorY, roofY, '+x', true, node.id)
        }
        propsOut.push(
            {kind: 'brazier', material: 'wrought_iron', position: [cx, roofY, cz], yawQuarter: 0},
        )
    }

    /* 4. 确保主枢纽点与屋顶枢纽点始终带 3×3 实心站立平台与净空 */
    canvas.ensureWalkablePad(node.hub[0], node.hub[1], node.hub[2], 1, 'dark_stone')
    if (node.roofHub !== undefined) {
        canvas.ensureWalkablePad(node.roofHub[0], node.roofHub[1], node.roofHub[2], 1, 'slate')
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

/** 为后山崖底密室沿最靠城堡外缘的一侧开凿观景大拱门与接驳露台（钳位在本节点切片边界内，避免丢失） */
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
