import {createRng} from '../rng.ts'
import {gothicSpire, pillar, pitchedRoof, pointedArchOpening, wallShell} from '../architecture.ts'
import type {SocketDir, VoxelCanvas} from '../composite/index.ts'
import {mottlingStone} from '../prefabs/stormveil/helpers.ts'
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

/** 写单座节点的破败哥特建筑主体（严格遵守 floorY 可站立地面 + roofY 屋顶跑酷平面 + 内部净空） */
export const writeMacroNodeArchitecture = (
    canvas: VoxelCanvas,
    node: MacroCastleNode,
    seed: number,
    propsOut: PlacedPropSpec[],
): void => {
    const rng = createRng(seed ^ (node.gx * 73856093) ^ (node.gz * 19349663))
    const {x0, z0, sizeX: w, sizeZ: d, floorY, roofY} = node
    const x1 = x0 + w - 1
    const z1 = z0 + d - 1
    const cx = x0 + Math.floor(w / 2)
    const cz = z0 + Math.floor(d / 2)
    const wallTop = roofY !== undefined ? roofY - 1 : Math.min(canvas.sizeY - 6, floorY + 10)
    const writer = canvas.offsetWriter(x0, 0, z0)
    const worldWriter = canvas.offsetWriter(0, 0, 0)

    /* 1. 夯实本节点完整底板并清空室内空间（绝不让下层或相邻残墙侵占内部） */
    canvas.fillBox(x0, floorY - 1, z0, x1, floorY - 1, z1, 'dark_stone')
    canvas.clearBox(x0 + 1, floorY, z0 + 1, x1 - 1, Math.min(canvas.sizeY - 1, wallTop + 6), z1 - 1)

    /* 2. 复用统一围墙外壳 + 哥特石墙苔藓/残砖风化斑驳（不破坏承重或通行面） */
    const buildPerimeterWalls = (topY: number, trim: 'cracked_brick' | 'gilded_stone' | 'mossy_stone' | 'dark_stone'): void => {
        wallShell(worldWriter, x0, floorY, z0, x1, topY, z1, 'dark_stone', trim)
        if (topY > floorY) {
            mottlingStone(worldWriter, x0, floorY, z0, x1, topY - 1, z1, seed ^ (node.gx * 31337) ^ (node.gz * 17777), 0.1, 0.08)
        }
    }

    const addRoofCrenellations = (ry: number): void => {
        for (let x = x0; x <= x1; x++) {
            if ((x - x0) % 2 === 0 && rng() > 0.15) {
                canvas.set(x, ry, z0, 'dark_stone')
                canvas.set(x, ry, z1, 'dark_stone')
            }
        }
        for (let z = z0; z <= z1; z++) {
            if ((z - z0) % 2 === 0 && rng() > 0.15) {
                canvas.set(x0, ry, z, 'dark_stone')
                canvas.set(x1, ry, z, 'dark_stone')
            }
        }
    }

    switch (node.role) {
        case 'gatehouse': {
            buildPerimeterWalls(wallTop, 'gilded_stone')
            if (roofY !== undefined) {
                canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z1 - 1, 'dark_stone')
                addRoofCrenellations(roofY)
                const tw = Math.max(4, Math.min(5, Math.floor(Math.min(w, d) / 4)))
                const towerH = Math.min(canvas.sizeY - roofY - 6, 6 + node.variant)
                if (towerH >= 3) {
                    if (node.variant === 0) {
                        /* 变体 0：对称双箭塔 */
                        canvas.fillBox(x0, roofY, z0, x0 + tw - 1, roofY + towerH, z0 + tw - 1, 'dark_stone')
                        canvas.fillBox(x1 - tw + 1, roofY, z0, x1, roofY + towerH, z0 + tw - 1, 'dark_stone')
                        gothicSpire(writer, 0, roofY + towerH, 0, tw, tw, 5, 'slate', 'gilded_stone')
                        gothicSpire(writer, w - tw, roofY + towerH, 0, tw, tw, 5, 'slate', 'gilded_stone')
                    } else if (node.variant === 1) {
                        /* 变体 1：单侧主哨塔 + 对侧残破矮垛 */
                        canvas.fillBox(x0, roofY, z0, x0 + tw - 1, roofY + towerH + 1, z0 + tw - 1, 'dark_stone')
                        gothicSpire(writer, 0, roofY + towerH + 1, 0, tw, tw, 6, 'slate', 'gilded_stone')
                        canvas.fillBox(x1 - tw + 1, roofY, z0, x1, roofY + 2, z0 + tw - 1, 'cracked_brick')
                    } else {
                        /* 变体 2：瓮城角塔 + 高架横廊 */
                        canvas.fillBox(x0, roofY, z1 - tw + 1, x0 + tw - 1, roofY + towerH, z1, 'dark_stone')
                        canvas.fillBox(x1 - tw + 1, roofY, z1 - tw + 1, x1, roofY + towerH, z1, 'dark_stone')
                        gothicSpire(writer, 0, roofY + towerH, d - tw, tw, tw, 4, 'slate', 'gilded_stone')
                        gothicSpire(writer, w - tw, roofY + towerH, d - tw, tw, tw, 4, 'slate', 'gilded_stone')
                    }
                }
                if (node.roofLadder) {
                    const ladderZ = Math.min(z1 - 2, z0 + tw + 1)
                    canvas.placeLadder(`${node.id}_roof_ladder`, x0 + 2, ladderZ, floorY, roofY, '+x', true, node.id)
                }
            }
            propsOut.push(
                {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, floorY, cz - 2], yawQuarter: 0},
                {kind: 'brazier', material: 'wrought_iron', position: [cx + 3, floorY, cz - 2], yawQuarter: 0},
                {kind: 'tattered_banner', material: 'banner_cloth', position: [cx, wallTop - 1, z0], yawQuarter: 2},
            )
            break
        }
        case 'boss_citadel': {
            const citadelWallTop = Math.min(canvas.sizeY - 11, floorY + 11)
            buildPerimeterWalls(citadelWallTop, 'gilded_stone')
            /* 随长轴方向铺设鎏金红毯中轴 */
            if (d >= w) {
                canvas.fillBox(cx - 2, floorY - 1, z0 + 2, cx + 2, floorY - 1, z1 - 2, 'banner_cloth')
                canvas.fillBox(cx - 3, floorY - 1, z0 + 2, cx - 3, floorY - 1, z1 - 2, 'gilded_stone')
                canvas.fillBox(cx + 3, floorY - 1, z0 + 2, cx + 3, floorY - 1, z1 - 2, 'gilded_stone')
            } else {
                canvas.fillBox(x0 + 2, floorY - 1, cz - 2, x1 - 2, floorY - 1, cz + 2, 'banner_cloth')
                canvas.fillBox(x0 + 2, floorY - 1, cz - 3, x1 - 2, floorY - 1, cz - 3, 'gilded_stone')
                canvas.fillBox(x0 + 2, floorY - 1, cz + 3, x1 - 2, floorY - 1, cz + 3, 'gilded_stone')
            }
            const tw = Math.max(4, Math.min(6, Math.floor(Math.min(w, d) / 4)))
            const spireBase = Math.min(canvas.sizeY - 8, citadelWallTop + 2)
            for (const [tx, tz] of [[0, 0], [w - tw, 0], [0, d - tw], [w - tw, d - tw]] as const) {
                pillar(writer, tx, floorY, tz, spireBase - floorY, 'dark_stone', tw)
                const spireH = node.variant === 1 && tx === 0 ? 5 : 7
                gothicSpire(writer, tx, spireBase, tz, tw, tw, spireH, 'slate', 'gilded_stone')
            }
            propsOut.push(
                {kind: 'brazier', material: 'wrought_iron', position: [cx - 4, floorY, cz - 4], yawQuarter: 0},
                {kind: 'brazier', material: 'wrought_iron', position: [cx + 4, floorY, cz - 4], yawQuarter: 0},
                {kind: 'brazier', material: 'wrought_iron', position: [cx - 4, floorY, cz + 4], yawQuarter: 0},
                {kind: 'brazier', material: 'wrought_iron', position: [cx + 4, floorY, cz + 4], yawQuarter: 0},
                {kind: 'gothic_window', material: 'gilded_stone', position: [x0, floorY + 5, cz], yawQuarter: 1},
                {kind: 'gothic_window', material: 'gilded_stone', position: [x1, floorY + 5, cz], yawQuarter: 3},
                {kind: 'spire_finial', material: 'gilded_stone', position: [x0 + 2, spireBase + 6, z0 + 2], yawQuarter: 0},
                {kind: 'spire_finial', material: 'gilded_stone', position: [x1 - 2, spireBase + 6, z0 + 2], yawQuarter: 0},
            )
            break
        }
        case 'undercroft_exit': {
            const roofH = Math.min(canvas.sizeY - 4, floorY + 7)
            buildPerimeterWalls(roofH, 'mossy_stone')
            canvas.fillBox(x0 + 1, roofH, z0 + 1, x1 - 1, roofH, z1 - 1, 'mossy_stone')
            propsOut.push(
                {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, floorY, cz], yawQuarter: 0},
                {kind: 'brazier', material: 'wrought_iron', position: [cx + 3, floorY, cz], yawQuarter: 0},
                {kind: 'wall_torch', material: 'wrought_iron', position: [x0 + 1, floorY + 3, cz], yawQuarter: 1},
            )
            break
        }
        case 'bell_tower': {
            buildPerimeterWalls(wallTop, 'gilded_stone')
            if (roofY !== undefined) {
                canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z1 - 1, 'dark_stone')
                addRoofCrenellations(roofY)
                const cw = Math.max(5, Math.min(w - 6, 8))
                const cd = Math.max(5, Math.min(d - 6, 8))
                const ox = node.variant === 1 ? 2 : Math.floor((w - cw) / 2)
                const oz = node.variant === 2 ? 2 : Math.floor((d - cd) / 2)
                const belfryTop = Math.min(canvas.sizeY - 8, roofY + 5 + (node.variant === 0 ? 1 : 0))
                if (belfryTop >= roofY + 4 && node.variant !== 2) {
                    for (const [px, pz] of [
                        [ox, oz],
                        [ox + cw - 1, oz],
                        [ox, oz + cd - 1],
                        [ox + cw - 1, oz + cd - 1],
                    ] as const) {
                        pillar(writer, px, roofY, pz, belfryTop - roofY, 'dark_stone', 1)
                    }
                    gothicSpire(writer, ox, belfryTop, oz, cw, cd, 6, 'slate', 'gilded_stone')
                } else {
                    /* 变体 2：断壁残钟楼（半塌观景台） */
                    pillar(writer, ox, roofY, oz, 3, 'cracked_brick', 2)
                    pillar(writer, ox + cw - 2, roofY, oz + cd - 2, 2, 'cracked_brick', 2)
                }
                if (node.roofLadder) {
                    canvas.placeLadder(`${node.id}_tower_ladder`, x0 + 2, cz, floorY, roofY, '+x', true, node.id)
                }
            }
            propsOut.push(
                {kind: 'gothic_window', material: 'dark_stone', position: [cx, floorY + 4, z0], yawQuarter: 0},
                {kind: 'wall_torch', material: 'wrought_iron', position: [cx, floorY + 3, z0 + 1], yawQuarter: 0},
            )
            break
        }
        case 'chapel': {
            buildPerimeterWalls(wallTop, 'gilded_stone')
            canvas.fillBox(cx - 2, floorY - 1, z0 + 2, cx + 2, floorY - 1, z1 - 2, 'gilded_stone')
            const colStep = node.variant === 0 ? 4 : 5
            for (let z = z0 + 4; z <= z1 - 4; z += colStep) {
                pillar(worldWriter, x0 + 3, floorY, z, wallTop - floorY, 'dark_stone', 1)
                pillar(worldWriter, x1 - 3, floorY, z, wallTop - floorY, 'dark_stone', 1)
            }
            if (roofY !== undefined) {
                canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z1 - 1, 'slate')
                if (w >= 14 && node.variant !== 2) {
                    const holeLen = node.variant === 1 ? 3 : 2
                    canvas.clearBox(x0 + 3, roofY - 1, cz - holeLen, x0 + 4, roofY + 2, cz + holeLen)
                    canvas.clearBox(x1 - 4, roofY - 1, cz - holeLen, x1 - 3, roofY + 2, cz + holeLen)
                }
                addRoofCrenellations(roofY)
                if (node.roofLadder) {
                    canvas.placeLadder(`${node.id}_gallery_ladder`, x1 - 2, cz, floorY, roofY, '-x', true, node.id)
                }
            }
            propsOut.push(
                {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, floorY, cz], yawQuarter: 0},
                {kind: 'brazier', material: 'wrought_iron', position: [cx + 3, floorY, cz], yawQuarter: 0},
                {kind: 'gothic_window', material: 'gilded_stone', position: [x0, floorY + 4, cz], yawQuarter: 1},
                {kind: 'tattered_banner', material: 'banner_cloth', position: [cx, wallTop - 1, z1 - 1], yawQuarter: 0},
            )
            break
        }
        case 'rooftop_ward': {
            buildPerimeterWalls(wallTop, 'cracked_brick')
            if (roofY !== undefined) {
                canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z1 - 1, 'slate')
                /* 按种子随机生成 2~4 座尺寸/朝向/高度各异的坡檐屋脊，避开中心十字主道 */
                const gw = Math.max(3, Math.floor(w * (0.22 + rng() * 0.1)))
                const gd = Math.max(3, Math.floor(d * (0.22 + rng() * 0.1)))
                const corners: Array<readonly [number, number, 'x' | 'z', number]> = [
                    [2, 2, rng() < 0.5 ? 'x' : 'z', 2 + (rng() < 0.35 ? 1 : 0)],
                    [w - gw - 2, d - gd - 2, rng() < 0.5 ? 'z' : 'x', 2 + (rng() < 0.35 ? 1 : 0)],
                    [w - gw - 2, 2, 'x', 2],
                    [2, d - gd - 2, 'z', 2],
                ]
                const roofCount = 2 + (node.variant % 3)
                for (let i = 0; i < Math.min(roofCount, corners.length); i++) {
                    const [rx, rz, axis, rh] = corners[i]
                    if (rx >= 1 && rz >= 1 && rx + gw < w - 1 && rz + gd < d - 1) {
                        pitchedRoof(writer, rx, roofY, rz, gw, gd, rh, 'slate', axis)
                    }
                }
                addRoofCrenellations(roofY)
                if (node.roofLadder) {
                    canvas.placeLadder(`${node.id}_roof_ladder`, x0 + 2, z1 - 2, floorY, roofY, '+x', true, node.id)
                }
            }
            propsOut.push(
                {kind: 'scaffold', material: 'aged_wood', position: [x0 + 3, floorY, z0 + 2], yawQuarter: 0},
                {kind: 'barrel_stack', material: 'aged_wood', position: [x1 - 3, floorY, z1 - 3], yawQuarter: 1},
                {kind: 'wall_torch', material: 'wrought_iron', position: [cx, floorY + 3, z0 + 1], yawQuarter: 0},
            )
            break
        }
        case 'courtyard': {
            buildPerimeterWalls(wallTop, 'cracked_brick')
            canvas.fillBox(cx - 3, floorY - 1, cz - 3, cx + 3, floorY - 1, cz + 3, node.variant === 1 ? 'mossy_stone' : 'gilded_stone')
            const pillarH = node.variant === 2 ? 2 + Math.floor(rng() * 3) : 4
            for (const [px, pz] of [[cx - 4, cz - 4], [cx + 4, cz - 4], [cx - 4, cz + 4], [cx + 4, cz + 4]] as const) {
                pillar(worldWriter, px, floorY, pz, pillarH, 'cracked_brick', 1)
            }
            if (roofY !== undefined) {
                canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z0 + 3, 'dark_stone')
                canvas.fillBox(x0 + 1, roofY - 1, z1 - 3, x1 - 1, roofY - 1, z1 - 1, 'dark_stone')
                canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x0 + 3, roofY - 1, z1 - 1, 'dark_stone')
                canvas.fillBox(x1 - 3, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z1 - 1, 'dark_stone')
                if (node.variant !== 1) {
                    canvas.fillBox(x0 + 1, roofY - 1, cz - 1, x1 - 1, roofY - 1, cz + 1, 'dark_stone')
                    canvas.fillBox(cx - 1, roofY - 1, z0 + 1, cx + 1, roofY - 1, z1 - 1, 'dark_stone')
                }
                addRoofCrenellations(roofY)
                if (node.roofLadder) {
                    canvas.placeLadder(`${node.id}_rim_ladder`, x0 + 3, z0 + 4, floorY, roofY, '+x', true, node.id)
                }
            }
            propsOut.push(
                {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, floorY, cz], yawQuarter: 0},
                {kind: 'iron_cage', material: 'wrought_iron', position: [cx + 3, wallTop, cz], yawQuarter: 0},
                {kind: 'barrel_stack', material: 'aged_wood', position: [x0 + 3, floorY, z1 - 3], yawQuarter: 0},
            )
            break
        }
        case 'rampart':
        case 'cliff_walkway': {
            buildPerimeterWalls(wallTop, 'cracked_brick')
            if (roofY !== undefined) {
                const mat = node.role === 'cliff_walkway' || node.variant === 2 ? 'aged_wood' : 'dark_stone'
                canvas.fillBox(x0 + 1, roofY - 1, z0 + 1, x1 - 1, roofY - 1, z1 - 1, mat)
                if (node.variant === 1 && w >= 12 && d >= 12) {
                    /* 变体 1：城墙角部小哨墩 */
                    canvas.fillBox(x0 + 1, roofY, z0 + 1, x0 + 4, roofY + 3, z0 + 4, 'dark_stone')
                }
                addRoofCrenellations(roofY)
                if (node.roofLadder) {
                    canvas.placeLadder(`${node.id}_wall_ladder`, x0 + 2, cz, floorY, roofY, '+x', true, node.id)
                }
            }
            propsOut.push(
                {kind: 'tattered_banner', material: 'banner_cloth', position: [cx, wallTop - 1, z0], yawQuarter: 2},
                {kind: 'brazier', material: 'wrought_iron', position: [cx, roofY ?? floorY, cz], yawQuarter: 0},
                {kind: 'balustrade', material: 'dark_stone', position: [cx - 2, roofY ?? floorY, z1 - 1], yawQuarter: 0},
            )
            break
        }
        case 'dark_wing':
        default: {
            buildPerimeterWalls(wallTop, 'dark_stone')
            canvas.fillBox(x0 + 1, wallTop, z0 + 1, x1 - 1, wallTop, z1 - 1, 'slate')
            if (node.variant === 1 && w >= 12) {
                /* 变体 1：错列矮隔墙形成伏击拐角 */
                canvas.fillBox(cx - 1, floorY, z0 + 2, cx - 1, Math.min(wallTop - 2, floorY + 3), cz - 1, 'dark_stone')
            } else if (node.variant === 2 && d >= 12) {
                /* 变体 2：地牢柱阵 */
                pillar(worldWriter, x0 + 3, floorY, z0 + 3, wallTop - floorY, 'dark_stone', 1)
                pillar(worldWriter, x1 - 3, floorY, z1 - 3, wallTop - floorY, 'dark_stone', 1)
            }
            propsOut.push(
                {kind: 'wall_torch', material: 'wrought_iron', position: [x0 + 1, floorY + 3, cz], yawQuarter: 1},
                {kind: 'wall_torch', material: 'wrought_iron', position: [x1 - 1, floorY + 3, cz], yawQuarter: 3},
                {kind: 'barrel_stack', material: 'aged_wood', position: [x0 + 3, floorY, z0 + 3], yawQuarter: 0},
            )
            break
        }
    }

    /* 确保主枢纽点与屋顶枢纽点始终带 3×3 实心站立平台与 4m 净空（不被室内立柱/屋脊覆盖） */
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
