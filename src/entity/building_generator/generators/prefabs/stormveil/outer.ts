import type {BuildingConfig} from '../../../validation.ts'
import {clampBlockWriter} from '../../bounds.ts'
import {createRng} from '../../rng.ts'
import {
    clearBox,
    crenellationWall,
    fillBox,
    flyingButtress,
    gothicSpire,
    pillar,
    pitchedRoof,
    pointedArchOpening,
    spiralStairs,
    voxelSlopeRamp,
    voxelStairs,
    halfSlabFloor,
    wallShell,
} from '../../architecture.ts'
import type {PlacedPropSpec} from '../../composite/types.ts'
import {
    resolvePrefabParams,
    resolvePrefabSize,
    type PrefabAnchor,
    type PrefabLayout,
    type PrefabModuleSpec,
    type PrefabSocket,
} from '../types.ts'
import {
    addPerimeterCrenellations,
    applyGothicWeathering,
    mottlingStone,
} from './helpers.ts'

const PACK_ID = 'stormveil'

/* ── 1. 断崖岩台基座（cliff_base） ── */
const cliffBaseLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, cliffBaseSpec)
    const cx = Math.floor(sx / 2)
    const cz = Math.floor(sz / 2)
    const topY = sy - 1
    return {
        prefabId: 'cliff_base',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'top_center', position: [cx, topY, cz], dir: '+z', kind: 'passage', width: 4},
            {id: 'front_slope', position: [cx, topY, 0], dir: '-z', kind: 'world_portal', width: 4},
            {id: 'rear_cave', position: [cx, 1, sz - 1], dir: '+z', kind: 'world_portal', width: 4},
        ],
        anchors: [
            {id: 'cliff_ledge', position: [cx, topY + 1, cz], dir: '+z', kind: 'patrol'},
        ],
        props: [
            {kind: 'brazier', material: 'wrought_iron', position: [2, topY + 1, 2], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [sx - 3, topY + 1, 2], yawQuarter: 0},
        ],
    }
}

export const cliffBaseSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'cliff_base',
    recipeId: 'castle_cliff_base',
    category: 'base',
    minSize: {sizeX: 16, sizeY: 6, sizeZ: 16},
    defaultSize: {sizeX: 24, sizeY: 8, sizeZ: 24},
    maxSize: {sizeX: 64, sizeY: 20, sizeZ: 64},
    generateLayout: cliffBaseLayout,
    write: (config, rawWriter) => {
        const layout = cliffBaseLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const rng = createRng(config.seed ^ 0x1357)
        for (let y = 0; y < sy; y++) {
            const inset = y === sy - 1 ? 0 : Math.max(0, Math.floor((sy - 1 - y) * 0.25))
            for (let x = inset; x < sx - inset; x++) {
                for (let z = inset; z < sz - inset; z++) {
                    const edgeDist = Math.min(x - inset, sx - 1 - inset - x, z - inset, sz - 1 - inset - z)
                    if (y < sy - 1 && edgeDist === 0 && rng() < 0.28) continue
                    const mat = y === sy - 1
                        ? (rng() < 0.2 ? 'mossy_stone' : 'dark_stone')
                        : y <= 2
                            ? (rng() < 0.45 ? 'mossy_stone' : 'rock')
                            : (rng() < 0.18 ? 'cracked_brick' : 'dark_stone')
                    writer.set(x, y, z, mat)
                }
            }
        }
        return layout
    },
}

/* ── 2. 史东薇尔正门关隘（gatehouse） ── */
const gatehouseLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, gatehouseSpec)
    const cx = Math.floor(sx / 2)
    const deckY = Math.min(sy - 5, Math.max(6, Math.floor(sy * 0.55)))
    const sockets: PrefabSocket[] = [
        {id: 'front_entry', position: [cx, 1, 0], dir: '-z', kind: 'world_portal', width: 4},
        {id: 'main_inner', position: [cx, 1, sz - 1], dir: '+z', kind: 'passage', width: 4},
        {id: 'side_breach', position: [sx - 2, 1, Math.floor(sz / 2)], dir: '+x', kind: 'passage', width: 3},
        {id: 'roof_walk', position: [cx, deckY + 1, sz - 1], dir: '+z', kind: 'rooftop', width: 3},
    ]
    const anchors: PrefabAnchor[] = [
        {id: 'main_gate', position: [cx, 1, 2], dir: '-z', kind: 'gate', spanY: 4},
        {id: 'gate_switch', position: [Math.max(2, cx - 4), 1, sz - 3], dir: '+z', kind: 'switch'},
        {id: 'gate_sniper_l', position: [2, deckY + 1, 2], dir: '-z', kind: 'sniper'},
        {id: 'gate_sniper_r', position: [sx - 3, deckY + 1, 2], dir: '-z', kind: 'sniper'},
        {id: 'breach_ambush', position: [sx - 3, 1, Math.floor(sz / 2)], dir: '-x', kind: 'ambush'},
        {id: 'gate_ladder', position: [2, 1, sz - 2], dir: '+z', kind: 'ladder', spanY: deckY},
    ]
    const props: PlacedPropSpec[] = [
        {kind: 'tattered_banner', material: 'banner_cloth', position: [cx - 3, deckY - 1, 0], yawQuarter: 2},
        {kind: 'tattered_banner', material: 'banner_cloth', position: [cx + 3, deckY - 1, 0], yawQuarter: 2},
        {kind: 'brazier', material: 'wrought_iron', position: [cx - 4, 1, 0], yawQuarter: 0},
        {kind: 'brazier', material: 'wrought_iron', position: [cx + 4, 1, 0], yawQuarter: 0},
        {kind: 'spire_finial', material: 'dark_stone', position: [2, sy - 2, 2], yawQuarter: 0},
        {kind: 'spire_finial', material: 'dark_stone', position: [sx - 3, sy - 2, 2], yawQuarter: 0},
        {kind: 'scaffold', material: 'aged_wood', position: [sx - 2, 1, 1], yawQuarter: 0},
    ]
    return {prefabId: 'gatehouse', sizeX: sx, sizeY: sy, sizeZ: sz, sockets, anchors, props}
}

export const gatehouseSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'gatehouse',
    recipeId: 'castle_gatehouse',
    category: 'defense',
    minSize: {sizeX: 16, sizeY: 12, sizeZ: 10},
    defaultSize: {sizeX: 20, sizeY: 16, sizeZ: 12},
    maxSize: {sizeX: 36, sizeY: 28, sizeZ: 20},
    generateLayout: gatehouseLayout,
    write: (config, rawWriter) => {
        const layout = gatehouseLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const cx = Math.floor(sx / 2)
        const deckY = Math.min(sy - 5, Math.max(6, Math.floor(sy * 0.55)))
        const candidates: Array<readonly [number, number, number]> = []

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'dark_stone')
        wallShell(writer, 0, 1, 0, sx - 1, deckY, sz - 1, 'dark_stone', 'cracked_brick')
        fillBox(writer, 1, deckY, 1, sx - 2, deckY, sz - 2, 'dark_stone')
        const towerW = Math.max(4, Math.floor(sx / 4))
        wallShell(writer, 0, 1, 0, towerW - 1, sy - 4, Math.min(sz - 1, towerW + 1), 'dark_stone', 'gilded_stone')
        wallShell(writer, sx - towerW, 1, 0, sx - 1, sy - 4, Math.min(sz - 1, towerW + 1), 'dark_stone', 'gilded_stone')
        gothicSpire(writer, 0, sy - 4, 0, towerW, Math.min(sz, towerW + 2), 4, 'slate', 'dark_stone')
        gothicSpire(writer, sx - towerW, sy - 4, 0, towerW, Math.min(sz, towerW + 2), 4, 'slate', 'dark_stone')
        pointedArchOpening(writer, cx, 1, 0, 'x', 4, 5, 2, 'gilded_stone')
        pointedArchOpening(writer, cx, 1, sz - 1, 'x', 4, 5, 2, 'dark_stone')
        const breachZ = Math.floor(sz / 2)
        clearBox(writer, sx - 2, 1, breachZ - 1, sx - 1, 4, breachZ + 1)
        clearBox(writer, sx - 2, 1, 0, sx - 2, 3, breachZ)
        addPerimeterCrenellations(writer, towerW, 0, sx - towerW - 1, sz - 1, deckY + 1, 'dark_stone', 'cracked_brick', candidates)
        clearBox(writer, 2, deckY, sz - 3, 3, deckY, sz - 2)
        const params = resolvePrefabParams(config, {sx, sy, sz})
        if (params.roomCount >= 2 && sx >= 18) {
            const wallX = Math.max(towerW, cx - 3)
            fillBox(writer, wallX, 1, 2, wallX, deckY - 1, sz - 2, 'dark_stone')
            pointedArchOpening(writer, wallX, 1, Math.floor(sz / 2), 'z', 2, 3, 1, 'dark_stone')
        }
        if (params.layoutStyle === 'winged' && sx >= 20) {
            halfSlabFloor(writer, towerW, Math.max(3, Math.floor(deckY / 2)), 2, sx - towerW * 2, 3, 'aged_wood', false)
        }
        mottlingStone(writer, 0, 1, 0, sx - 1, deckY, sz - 1, config.seed + 11)
        applyGothicWeathering(writer, candidates, config.seed + 19, params.ruinRatio)
        return layout
    },
}

/* ── 3. 城墙马道段（rampart） ── */
const rampartLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, rampartSpec)
    const walkY = sy - 3
    return {
        prefabId: 'rampart',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'west', position: [0, walkY, Math.floor(sz / 2)], dir: '-x', kind: 'rooftop', width: Math.max(2, sz - 2)},
            {id: 'east', position: [sx - 1, walkY, Math.floor(sz / 2)], dir: '+x', kind: 'rooftop', width: Math.max(2, sz - 2)},
            {id: 'ground_arch', position: [Math.floor(sx / 2), 1, 0], dir: '-z', kind: 'passage', width: 3},
        ],
        anchors: [
            {id: 'rampart_patrol_1', position: [Math.floor(sx * 0.25), walkY + 1, Math.floor(sz / 2)], dir: '+x', kind: 'patrol'},
            {id: 'rampart_sniper', position: [Math.floor(sx * 0.7), walkY + 1, 1], dir: '-z', kind: 'sniper'},
            {id: 'rampart_crate', position: [Math.floor(sx * 0.5), walkY + 1, Math.max(1, sz - 2)], dir: '+z', kind: 'breakable'},
        ],
        props: [
            {kind: 'brazier', material: 'wrought_iron', position: [Math.floor(sx / 2), walkY + 1, 1], yawQuarter: 0},
            {kind: 'tattered_banner', material: 'banner_cloth', position: [Math.floor(sx / 2), Math.max(3, walkY - 2), 0], yawQuarter: 2},
            {kind: 'balustrade', material: 'dark_stone', position: [Math.floor(sx / 3), walkY + 1, sz - 1], yawQuarter: 0},
        ],
    }
}

export const rampartSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'rampart',
    recipeId: 'castle_rampart',
    category: 'defense',
    minSize: {sizeX: 12, sizeY: 8, sizeZ: 5},
    defaultSize: {sizeX: 20, sizeY: 12, sizeZ: 6},
    maxSize: {sizeX: 48, sizeY: 20, sizeZ: 10},
    generateLayout: rampartLayout,
    write: (config, rawWriter) => {
        const layout = rampartLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const walkY = sy - 3
        crenellationWall(writer, 0, 0, 0, 0, sx, walkY + 1, sz, 'dark_stone', 'cracked_brick')
        pointedArchOpening(writer, Math.floor(sx / 2), 1, Math.floor(sz / 2), 'x', 3, Math.min(4, walkY - 2), sz, 'dark_stone')
        for (let x = 2; x < sx - 2; x += 6) {
            pillar(writer, x, 0, 0, walkY, 'mossy_stone', 1)
        }
        const candidates: Array<readonly [number, number, number]> = []
        for (let x = 0; x < sx; x += 2) candidates.push([x, walkY + 2, 0])
        const params = resolvePrefabParams(config, {sx, sy, sz})
        if (params.layoutStyle === 'terraced' && sx >= 16) {
            halfSlabFloor(writer, 2, walkY + 1, 1, Math.floor(sx / 3), Math.max(2, sz - 2), 'aged_wood', false)
        }
        mottlingStone(writer, 0, 0, 0, sx - 1, walkY, sz - 1, config.seed + 31)
        applyGothicWeathering(writer, candidates, config.seed + 37, Math.max(0.25, params.ruinRatio))
        return layout
    },
}

/* ── 4. 哥特钟塔 / 升降梯塔（bell_tower） ── */
const bellTowerLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, bellTowerSpec)
    const cx = Math.floor(sx / 2)
    const cz = Math.floor(sz / 2)
    const midY = Math.floor(sy * 0.42)
    const roofY = sy - 7
    return {
        prefabId: 'bell_tower',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'ground_door', position: [cx, 1, 0], dir: '-z', kind: 'passage', width: 3},
            {id: 'mid_door', position: [cx, midY + 1, sz - 1], dir: '+z', kind: 'passage', width: 3},
            {id: 'roof_exit', position: [sx - 1, roofY + 1, cz], dir: '+x', kind: 'rooftop', width: 3},
        ],
        anchors: [
            {id: 'tower_elevator', position: [cx, 1, cz], dir: '+z', kind: 'elevator', spanY: Math.max(4, midY)},
            {id: 'tower_switch_low', position: [cx - 2, 1, 2], dir: '+z', kind: 'switch'},
            {id: 'tower_switch_mid', position: [cx - 2, midY + 1, sz - 3], dir: '-z', kind: 'switch'},
            {id: 'tower_ladder', position: [2, midY + 1, 1], dir: '+z', kind: 'ladder', spanY: Math.max(3, roofY - midY)},
            {id: 'tower_loot', position: [sx - 3, roofY + 1, cz], dir: '-x', kind: 'loot'},
        ],
        props: [
            {kind: 'gothic_window', material: 'dark_stone', position: [cx, midY + 3, 0], yawQuarter: 0},
            {kind: 'gothic_window', material: 'dark_stone', position: [0, midY + 3, cz], yawQuarter: 1},
            {kind: 'spire_finial', material: 'gilded_stone', position: [cx, sy - 1, cz], yawQuarter: 0},
            {kind: 'wall_torch', material: 'wrought_iron', position: [cx - 2, 3, 1], yawQuarter: 0},
        ],
    }
}

export const bellTowerSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'bell_tower',
    recipeId: 'castle_bell_tower',
    category: 'defense',
    minSize: {sizeX: 10, sizeY: 18, sizeZ: 10},
    defaultSize: {sizeX: 12, sizeY: 26, sizeZ: 12},
    maxSize: {sizeX: 18, sizeY: 44, sizeZ: 18},
    generateLayout: bellTowerLayout,
    write: (config, rawWriter) => {
        const layout = bellTowerLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const cx = Math.floor(sx / 2)
        const cz = Math.floor(sz / 2)
        const midY = Math.floor(sy * 0.42)
        const roofY = sy - 7

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'dark_stone')
        wallShell(writer, 0, 1, 0, sx - 1, roofY, sz - 1, 'dark_stone', 'cracked_brick')
        for (const [px, pz] of [[0, 0], [sx - 2, 0], [0, sz - 2], [sx - 2, sz - 2]] as const) {
            pillar(writer, px, 0, pz, roofY + 1, 'dark_stone', 2)
        }
        fillBox(writer, 1, midY, 1, sx - 2, midY, sz - 2, 'aged_wood')
        clearBox(writer, cx - 1, midY, cz - 1, cx + 1, midY, cz + 1)
        fillBox(writer, 1, roofY, 1, sx - 2, roofY, sz - 2, 'dark_stone')
        clearBox(writer, 1, roofY, 1, 3, roofY, 2)
        spiralStairs(writer, cx, midY + 1, cz, Math.max(2, Math.floor(Math.min(sx, sz) / 2) - 2), Math.max(4, roofY - midY), 'dark_stone')
        pointedArchOpening(writer, cx, 1, 0, 'x', 3, 4, 2, 'gilded_stone')
        pointedArchOpening(writer, cx, midY + 1, sz - 1, 'x', 3, 4, 2, 'dark_stone')
        pointedArchOpening(writer, sx - 1, roofY + 1, cz, 'z', 3, 4, 2, 'dark_stone')
        gothicSpire(writer, 0, roofY + 1, 0, sx, sz, 6, 'slate', 'dark_stone')
        mottlingStone(writer, 0, 1, 0, sx - 1, roofY, sz - 1, config.seed + 53)
        return layout
    },
}

/* ── 5. 破败民居与屋顶跑酷群落（rooftop_ward） ── */
const rooftopWardLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, rooftopWardSpec)
    const roofLow = Math.max(5, Math.floor(sy * 0.48))
    const roofHigh = Math.min(sy - 4, roofLow + 3)
    const splitX = Math.floor(sx / 2)
    return {
        prefabId: 'rooftop_ward',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'street_entry', position: [splitX, 1, 0], dir: '-z', kind: 'passage', width: 3},
            {id: 'street_exit', position: [splitX, 1, sz - 1], dir: '+z', kind: 'passage', width: 3},
            {id: 'roof_in', position: [3, roofLow + 2, 0], dir: '-z', kind: 'rooftop', width: 3},
            {id: 'roof_out', position: [sx - 4, roofHigh + 2, sz - 1], dir: '+z', kind: 'rooftop', width: 3},
        ],
        anchors: [
            {id: 'ward_ladder_entry', position: [2, 1, 2], dir: '+z', kind: 'ladder', spanY: roofLow + 1},
            {id: 'ward_sniper', position: [sx - 4, roofHigh + 2, Math.floor(sz / 2)], dir: '-x', kind: 'sniper'},
            {id: 'ward_ambush', position: [splitX, 1, Math.floor(sz / 2)], dir: '-z', kind: 'ambush'},
            {id: 'ward_roof_loot', position: [3, roofLow + 2, sz - 4], dir: '+x', kind: 'loot'},
            {id: 'ward_crates', position: [splitX, 1, 3], dir: '+z', kind: 'breakable'},
        ],
        props: [
            {kind: 'scaffold', material: 'aged_wood', position: [splitX - 1, roofLow, Math.floor(sz / 2)], yawQuarter: 0},
            {kind: 'gothic_window', material: 'dark_stone', position: [splitX - 2, 3, Math.floor(sz / 2)], yawQuarter: 1},
            {kind: 'barrel_stack', material: 'aged_wood', position: [splitX + 1, 1, sz - 3], yawQuarter: 1},
            {kind: 'wall_torch', material: 'wrought_iron', position: [splitX - 1, 3, 2], yawQuarter: 0},
        ],
    }
}

export const rooftopWardSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'rooftop_ward',
    recipeId: 'castle_rooftop_ward',
    category: 'parkour',
    minSize: {sizeX: 16, sizeY: 12, sizeZ: 16},
    defaultSize: {sizeX: 22, sizeY: 16, sizeZ: 20},
    maxSize: {sizeX: 36, sizeY: 22, sizeZ: 36},
    generateLayout: rooftopWardLayout,
    write: (config, rawWriter) => {
        const layout = rooftopWardLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const roofLow = Math.max(5, Math.floor(sy * 0.48))
        const roofHigh = Math.min(sy - 4, roofLow + 3)
        const splitX = Math.floor(sx / 2)
        const alleyHalf = 2

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'dark_stone')
        const leftW = Math.max(5, splitX - alleyHalf)
        wallShell(writer, 0, 1, 1, leftW - 1, roofLow, sz - 2, 'cracked_brick', 'dark_stone')
        fillBox(writer, 1, roofLow, 2, leftW - 2, roofLow, sz - 3, 'aged_wood')
        pitchedRoof(writer, 0, roofLow + 1, 1, leftW, Math.max(4, Math.floor(sz * 0.45)), 3, 'slate', 'z')
        fillBox(writer, 0, roofLow + 1, Math.floor(sz * 0.5), leftW - 1, roofLow + 1, sz - 2, 'slate')
        pointedArchOpening(writer, leftW - 1, 1, Math.floor(sz / 2), 'z', 2, 3, 1)

        const rightX0 = Math.min(sx - 6, splitX + alleyHalf)
        const rightW = sx - rightX0
        wallShell(writer, rightX0, 1, 1, sx - 1, roofHigh, sz - 2, 'dark_stone', 'cracked_brick')
        fillBox(writer, rightX0 + 1, roofHigh, 2, sx - 2, roofHigh, sz - 3, 'aged_wood')
        pitchedRoof(writer, rightX0, roofHigh + 1, Math.floor(sz * 0.45), rightW, sz - 1 - Math.floor(sz * 0.45), 3, 'slate', 'z')
        fillBox(writer, rightX0, roofHigh + 1, 1, sx - 1, roofHigh + 1, Math.floor(sz * 0.5), 'slate')
        pointedArchOpening(writer, rightX0, 1, Math.floor(sz / 3), 'z', 2, 3, 1)

        const jumpZ = Math.floor(sz * 0.45)
        fillBox(writer, leftW, roofLow + 1, jumpZ - 1, leftW + 1, roofLow + 1, jumpZ + 1, 'aged_wood')
        fillBox(writer, rightX0 - 2, roofHigh, jumpZ - 1, rightX0 - 1, roofHigh, jumpZ + 1, 'aged_wood')
        voxelStairs(writer, leftW - 1, roofLow + 1, Math.floor(sz * 0.55), 0, Math.max(2, roofHigh - roofLow), 2, 'aged_wood', 'quarter')
        const params = resolvePrefabParams(config, {sx, sy, sz})
        if (params.roomCount >= 3 && sz >= 18) {
            fillBox(writer, 1, 1, Math.floor(sz / 2), leftW - 2, roofLow - 1, Math.floor(sz / 2), 'cracked_brick')
            pointedArchOpening(writer, Math.max(2, Math.floor(leftW / 2)), 1, Math.floor(sz / 2), 'x', 2, 3, 1, 'dark_stone')
        }
        if (params.layoutStyle === 'terraced') {
            halfSlabFloor(writer, leftW, 1, 2, Math.max(2, rightX0 - leftW), Math.max(3, Math.floor(sz * 0.35)), 'aged_wood', false)
        }

        mottlingStone(writer, 0, 1, 0, sx - 1, roofHigh, sz - 1, config.seed + 71)
        return layout
    },
}

/* ── 6. 悬崖栈道与飞扶壁（cliff_walkway） ── */
const cliffWalkwayLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, cliffWalkwaySpec)
    const lowY = 2
    const highY = Math.max(lowY + 3, sy - 4)
    return {
        prefabId: 'cliff_walkway',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'low_end', position: [0, lowY, Math.floor(sz / 2)], dir: '-x', kind: 'passage', width: 3},
            {id: 'high_end', position: [sx - 1, highY, Math.floor(sz / 2)], dir: '+x', kind: 'rooftop', width: 3},
        ],
        anchors: [
            {id: 'cliff_patrol', position: [Math.floor(sx / 2), Math.floor((lowY + highY) / 2) + 1, Math.floor(sz / 2)], dir: '-x', kind: 'patrol'},
            {id: 'cliff_loot', position: [Math.floor(sx * 0.35), lowY + 1, sz - 2], dir: '+z', kind: 'loot'},
        ],
        props: [
            {kind: 'iron_cage', material: 'wrought_iron', position: [Math.floor(sx / 2), highY, 1], yawQuarter: 0},
            {kind: 'wall_torch', material: 'wrought_iron', position: [Math.floor(sx * 0.25), lowY + 3, 1], yawQuarter: 0},
            {kind: 'scaffold', material: 'aged_wood', position: [Math.floor(sx * 0.7), highY - 2, sz - 2], yawQuarter: 0},
        ],
    }
}

export const cliffWalkwaySpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'cliff_walkway',
    recipeId: 'castle_cliff_walkway',
    category: 'parkour',
    minSize: {sizeX: 14, sizeY: 8, sizeZ: 6},
    defaultSize: {sizeX: 20, sizeY: 12, sizeZ: 8},
    maxSize: {sizeX: 36, sizeY: 18, sizeZ: 12},
    generateLayout: cliffWalkwayLayout,
    write: (config, rawWriter) => {
        const layout = cliffWalkwayLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const lowY = 2
        const highY = Math.max(lowY + 3, sy - 4)
        const cz = Math.floor(sz / 2)
        fillBox(writer, 0, 0, 0, sx - 1, sy - 1, 1, 'dark_stone')
        mottlingStone(writer, 0, 0, 0, sx - 1, sy - 1, 1, config.seed + 83, 0.25, 0.1)
        flyingButtress(writer, 0, lowY, cz, 0, sx, highY - lowY, 3, 'dark_stone', 'aged_wood')
        voxelSlopeRamp(writer, 2, lowY, cz, 0, Math.min(highY - lowY, Math.max(1, Math.floor((sx - 4) / 2))), 2, 'aged_wood', 2)
        halfSlabFloor(writer, 2, lowY, cz + 1, Math.floor(sx * 0.5), Math.max(1, sz - 1 - cz), 'aged_wood', false)
        pillar(writer, 3, 0, sz - 2, lowY, 'aged_wood', 1)
        pillar(writer, Math.floor(sx * 0.45), 0, sz - 2, lowY, 'aged_wood', 1)
        return layout
    },
}
