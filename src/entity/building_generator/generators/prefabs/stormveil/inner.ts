import type {BuildingConfig} from '../../../validation.ts'
import {clampBlockWriter} from '../../bounds.ts'
import {
    clearBox,
    fillBox,
    gothicSpire,
    pillar,
    pitchedRoof,
    pointedArchOpening,
    voxelStairs,
    halfSlabFloor,
    wallShell,
} from '../../architecture.ts'
import {
    resolvePrefabParams,
    resolvePrefabSize,
    type PrefabLayout,
    type PrefabModuleSpec,
} from '../types.ts'
import {
    addPerimeterCrenellations,
    applyGothicWeathering,
    mottlingStone,
} from './helpers.ts'

const PACK_ID = 'stormveil'

/* ── 7. 围合庭院广场（courtyard） ── */
const courtyardLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, courtyardSpec)
    const cx = Math.floor(sx / 2)
    const cz = Math.floor(sz / 2)
    const rimY = sy - 3
    return {
        prefabId: 'courtyard',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'south', position: [cx, 1, 0], dir: '-z', kind: 'passage', width: 4},
            {id: 'north', position: [cx, 1, sz - 1], dir: '+z', kind: 'passage', width: 4},
            {id: 'west', position: [0, 1, cz], dir: '-x', kind: 'passage', width: 3},
            {id: 'east', position: [sx - 1, 1, cz], dir: '+x', kind: 'passage', width: 3},
            {id: 'rim_walk', position: [sx - 2, rimY + 1, cz], dir: '+x', kind: 'rooftop', width: 2},
        ],
        anchors: [
            {id: 'plaza_guard_1', position: [cx - 3, 1, cz], dir: '-z', kind: 'patrol'},
            {id: 'plaza_guard_2', position: [cx + 3, 1, cz + 2], dir: '-z', kind: 'patrol'},
            {id: 'plaza_sniper_w', position: [2, rimY + 1, cz], dir: '+x', kind: 'sniper'},
            {id: 'plaza_sniper_e', position: [sx - 3, rimY + 1, cz], dir: '-x', kind: 'sniper'},
            {id: 'plaza_crate_1', position: [cx - 4, 1, cz - 3], dir: '+z', kind: 'breakable'},
            {id: 'plaza_crate_2', position: [cx + 4, 1, cz - 2], dir: '+z', kind: 'breakable'},
            {id: 'plaza_loot', position: [3, 1, sz - 4], dir: '-z', kind: 'loot'},
        ],
        props: [
            {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, 1, 3], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [cx + 3, 1, 3], yawQuarter: 0},
            {kind: 'barrel_stack', material: 'aged_wood', position: [cx - 5, 1, cz + 3], yawQuarter: 0},
            {kind: 'iron_cage', material: 'wrought_iron', position: [cx + 5, rimY, cz - 2], yawQuarter: 0},
            {kind: 'tattered_banner', material: 'banner_cloth', position: [cx, rimY - 1, sz - 2], yawQuarter: 0},
        ],
    }
}

export const courtyardSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'courtyard',
    recipeId: 'castle_courtyard',
    category: 'defense',
    minSize: {sizeX: 18, sizeY: 9, sizeZ: 18},
    defaultSize: {sizeX: 24, sizeY: 11, sizeZ: 24},
    maxSize: {sizeX: 40, sizeY: 16, sizeZ: 40},
    generateLayout: courtyardLayout,
    write: (config, rawWriter) => {
        const layout = courtyardLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const cx = Math.floor(sx / 2)
        const cz = Math.floor(sz / 2)
        const rimY = sy - 3
        const candidates: Array<readonly [number, number, number]> = []

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'dark_stone')
        fillBox(writer, cx - 3, 0, cz - 3, cx + 3, 0, cz + 3, 'gilded_stone')
        wallShell(writer, 0, 1, 0, sx - 1, rimY, sz - 1, 'dark_stone', 'cracked_brick')
        fillBox(writer, 1, rimY, 1, 3, rimY, sz - 2, 'dark_stone')
        fillBox(writer, sx - 4, rimY, 1, sx - 2, rimY, sz - 2, 'dark_stone')
        for (const [px, pz] of [[cx - 5, cz - 4], [cx + 5, cz - 4], [cx - 5, cz + 4], [cx + 5, cz + 4]] as const) {
            pillar(writer, px, 1, pz, 4, 'cracked_brick', 2)
            candidates.push([px, 4, pz], [px + 1, 4, pz + 1])
        }
        pointedArchOpening(writer, cx, 1, 0, 'x', 4, 4, 2, 'gilded_stone')
        pointedArchOpening(writer, cx, 1, sz - 1, 'x', 4, 4, 2, 'gilded_stone')
        pointedArchOpening(writer, 0, 1, cz, 'z', 3, 4, 2, 'dark_stone')
        pointedArchOpening(writer, sx - 1, 1, cz, 'z', 3, 4, 2, 'dark_stone')
        voxelStairs(writer, 2, 1, 3, 1, Math.min(rimY, sz - 6), 2, 'dark_stone', 'quarter')
        const params = resolvePrefabParams(config, {sx, sy, sz})
        if (params.layoutStyle === 'courtyard') {
            fillBox(writer, cx - 2, 0, cz - 2, cx + 2, 0, cz + 2, 'mossy_stone')
        } else if (params.layoutStyle === 'winged' && sx >= 22) {
            halfSlabFloor(writer, 4, Math.max(2, Math.floor(rimY / 2)), 4, 4, sz - 8, 'aged_wood', false)
        }
        addPerimeterCrenellations(writer, 0, 0, sx - 1, sz - 1, rimY + 1, 'dark_stone', 'cracked_brick', candidates)
        mottlingStone(writer, 0, 1, 0, sx - 1, rimY, sz - 1, config.seed + 101)
        applyGothicWeathering(writer, candidates, config.seed + 107, params.ruinRatio)
        return layout
    },
}

/* ── 8. 幽暗内城回廊与锁钥密室（dark_wing） ── */
const darkWingLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, darkWingSpec)
    const upperY = Math.max(5, Math.floor(sy * 0.5))
    const vaultX = sx - 5
    return {
        prefabId: 'dark_wing',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'entry', position: [3, 1, 0], dir: '-z', kind: 'passage', width: 3},
            {id: 'upper_exit', position: [3, upperY + 1, sz - 1], dir: '+z', kind: 'passage', width: 3},
            {id: 'vault_door', position: [vaultX - 2, 1, Math.floor(sz / 2)], dir: '-x', kind: 'locked', width: 2},
        ],
        anchors: [
            {id: 'dark_locked_door', position: [vaultX - 2, 1, Math.floor(sz / 2)], dir: '-x', kind: 'locked_door'},
            {id: 'dark_vault_loot', position: [sx - 3, 1, Math.floor(sz / 2)], dir: '-x', kind: 'loot'},
            {id: 'dark_key_guard', position: [Math.floor(sx * 0.4), upperY + 1, Math.floor(sz * 0.4)], dir: '-z', kind: 'key_guard'},
            {id: 'dark_ambush', position: [3, 1, Math.floor(sz * 0.6)], dir: '+x', kind: 'ambush'},
        ],
        props: [
            {kind: 'wall_torch', material: 'wrought_iron', position: [2, 3, 2], yawQuarter: 0},
            {kind: 'wall_torch', material: 'wrought_iron', position: [vaultX - 3, 3, Math.floor(sz / 2) - 2], yawQuarter: 1},
            {kind: 'gothic_window', material: 'dark_stone', position: [0, upperY + 2, Math.floor(sz / 2)], yawQuarter: 1},
            {kind: 'barrel_stack', material: 'aged_wood', position: [2, 1, sz - 3], yawQuarter: 0},
        ],
    }
}

export const darkWingSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'dark_wing',
    recipeId: 'castle_dark_wing',
    category: 'interior',
    minSize: {sizeX: 14, sizeY: 11, sizeZ: 14},
    defaultSize: {sizeX: 18, sizeY: 13, sizeZ: 16},
    maxSize: {sizeX: 28, sizeY: 18, sizeZ: 28},
    generateLayout: darkWingLayout,
    write: (config, rawWriter) => {
        const layout = darkWingLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const upperY = Math.max(5, Math.floor(sy * 0.5))
        const vaultX = sx - 5

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'dark_stone')
        wallShell(writer, 0, 1, 0, sx - 1, sy - 3, sz - 1, 'dark_stone', 'cracked_brick')
        fillBox(writer, 1, upperY, 1, sx - 2, upperY, sz - 2, 'aged_wood')
        clearBox(writer, 2, upperY, sz - 6, 4, upperY, sz - 2)
        voxelStairs(writer, 3, 1, Math.max(3, sz - 2 - upperY), 1, upperY, 2, 'dark_stone', 'quarter')
        fillBox(writer, vaultX - 2, 1, 1, vaultX - 2, upperY - 1, sz - 2, 'dark_stone')
        pointedArchOpening(writer, vaultX - 2, 1, Math.floor(sz / 2), 'z', 2, 3, 1, 'wrought_iron')
        const params = resolvePrefabParams(config, {sx, sy, sz})
        if (params.roomCount >= 3 && sz >= 16) {
            const midZ = Math.floor(sz / 2)
            fillBox(writer, vaultX - 1, 1, midZ, sx - 2, upperY - 1, midZ, 'dark_stone')
            pointedArchOpening(writer, sx - 3, 1, midZ, 'x', 2, 3, 1, 'dark_stone')
        }
        pointedArchOpening(writer, 3, 1, 0, 'x', 3, 4, 2, 'dark_stone')
        pointedArchOpening(writer, 3, upperY + 1, sz - 1, 'x', 3, 4, 2, 'dark_stone')
        pitchedRoof(writer, 0, sy - 3, 0, sx, sz, 3, 'slate', 'z')
        mottlingStone(writer, 0, 1, 0, sx - 1, sy - 3, sz - 1, config.seed + 131)
        return layout
    },
}

/* ── 9. 破败礼拜堂（chapel — 赐福枢纽 + 单向捷径门） ── */
const chapelLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, chapelSpec)
    const cx = Math.floor(sx / 2)
    const cz = Math.floor(sz / 2)
    const galleryY = Math.max(6, Math.floor(sy * 0.45))
    return {
        prefabId: 'chapel',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'nave_front', position: [cx, 1, 0], dir: '-z', kind: 'passage', width: 4},
            {id: 'nave_back', position: [cx, 1, sz - 1], dir: '+z', kind: 'passage', width: 4},
            {id: 'shortcut_door', position: [0, 1, cz], dir: '-x', kind: 'one_way', width: 2},
            {id: 'gallery_in', position: [sx - 1, galleryY + 1, cz], dir: '+x', kind: 'rooftop', width: 3},
        ],
        anchors: [
            {id: 'chapel_bonfire', position: [cx, 1, cz], dir: '+z', kind: 'bonfire'},
            {id: 'chapel_shortcut_door', position: [0, 1, cz], dir: '-x', kind: 'one_way_door'},
            {id: 'chapel_ladder', position: [sx - 3, 1, cz - 2], dir: '-x', kind: 'ladder', spanY: galleryY},
            {id: 'chapel_loot', position: [2, galleryY + 1, sz - 3], dir: '+x', kind: 'loot'},
        ],
        props: [
            {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, 1, cz + 3], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [cx + 3, 1, cz + 3], yawQuarter: 0},
            {kind: 'gothic_window', material: 'gilded_stone', position: [0, galleryY + 2, cz - 3], yawQuarter: 1},
            {kind: 'gothic_window', material: 'gilded_stone', position: [0, galleryY + 2, cz + 3], yawQuarter: 1},
            {kind: 'tattered_banner', material: 'banner_cloth', position: [cx, galleryY + 2, sz - 2], yawQuarter: 0},
            {kind: 'balustrade', material: 'dark_stone', position: [sx - 3, galleryY + 1, cz], yawQuarter: 1},
        ],
    }
}

export const chapelSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'chapel',
    recipeId: 'castle_chapel',
    category: 'interior',
    minSize: {sizeX: 16, sizeY: 14, sizeZ: 14},
    defaultSize: {sizeX: 18, sizeY: 18, sizeZ: 18},
    maxSize: {sizeX: 28, sizeY: 26, sizeZ: 28},
    generateLayout: chapelLayout,
    write: (config, rawWriter) => {
        const layout = chapelLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const cx = Math.floor(sx / 2)
        const cz = Math.floor(sz / 2)
        const galleryY = Math.max(6, Math.floor(sy * 0.45))
        const roofBaseY = sy - 5
        const candidates: Array<readonly [number, number, number]> = []

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'dark_stone')
        fillBox(writer, cx - 2, 0, 1, cx + 2, 0, sz - 2, 'gilded_stone')
        wallShell(writer, 0, 1, 0, sx - 1, roofBaseY, sz - 1, 'dark_stone', 'gilded_stone')
        for (let z = 3; z <= sz - 4; z += 4) {
            pillar(writer, 3, 1, z, roofBaseY, 'dark_stone', 1)
            pillar(writer, sx - 4, 1, z, roofBaseY, 'dark_stone', 1)
        }
        fillBox(writer, 1, galleryY, 1, 3, galleryY, sz - 2, 'aged_wood')
        fillBox(writer, sx - 4, galleryY, 1, sx - 2, galleryY, sz - 2, 'aged_wood')
        pointedArchOpening(writer, cx, 1, 0, 'x', 4, 5, 2, 'gilded_stone')
        pointedArchOpening(writer, cx, 1, sz - 1, 'x', 4, 5, 2, 'gilded_stone')
        pointedArchOpening(writer, 0, 1, cz, 'z', 2, 3, 2, 'wrought_iron')
        pointedArchOpening(writer, sx - 1, galleryY + 1, cz, 'z', 3, 4, 2, 'dark_stone')
        pitchedRoof(writer, 0, roofBaseY, 0, sx, sz, 5, 'slate', 'z')
        for (let x = cx - 2; x <= cx + 2; x++) {
            for (let z = cz - 2; z <= cz + 2; z++) candidates.push([x, roofBaseY + 3, z], [x, roofBaseY + 4, z])
        }
        mottlingStone(writer, 0, 1, 0, sx - 1, roofBaseY, sz - 1, config.seed + 151)
        applyGothicWeathering(writer, candidates, config.seed + 157, 0.55)
        return layout
    },
}

/* ── 10. 制高点王座主殿（boss_citadel） ── */
const bossCitadelLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, bossCitadelSpec)
    const cx = Math.floor(sx / 2)
    const cz = Math.floor(sz / 2)
    return {
        prefabId: 'boss_citadel',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'boss_entry', position: [cx, 1, 0], dir: '-z', kind: 'passage', width: 5},
            {id: 'throne_locked_exit', position: [cx, 1, sz - 1], dir: '+z', kind: 'locked', width: 3},
        ],
        anchors: [
            {id: 'boss_spawn', position: [cx, 1, Math.floor(sz * 0.62)], dir: '-z', kind: 'boss'},
            {id: 'throne_exit_door', position: [cx, 1, sz - 1], dir: '+z', kind: 'locked_door'},
            {id: 'boss_chest', position: [sx - 4, 1, sz - 4], dir: '-x', kind: 'loot'},
            {id: 'boss_bonfire', position: [cx, 1, Math.floor(sz * 0.8)], dir: '-z', kind: 'bonfire'},
        ],
        props: [
            {kind: 'brazier', material: 'wrought_iron', position: [cx - 5, 1, 4], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [cx + 5, 1, 4], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [cx - 5, 1, sz - 5], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [cx + 5, 1, sz - 5], yawQuarter: 0},
            {kind: 'tattered_banner', material: 'banner_cloth', position: [cx - 4, Math.min(sy - 8, 9), 0], yawQuarter: 2},
            {kind: 'tattered_banner', material: 'banner_cloth', position: [cx + 4, Math.min(sy - 8, 9), 0], yawQuarter: 2},
            {kind: 'spire_finial', material: 'gilded_stone', position: [2, sy - 2, 2], yawQuarter: 0},
            {kind: 'spire_finial', material: 'gilded_stone', position: [sx - 3, sy - 2, 2], yawQuarter: 0},
            {kind: 'gothic_window', material: 'gilded_stone', position: [0, 6, cz], yawQuarter: 1},
            {kind: 'gothic_window', material: 'gilded_stone', position: [sx - 1, 6, cz], yawQuarter: 3},
        ],
    }
}

export const bossCitadelSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'boss_citadel',
    recipeId: 'castle_boss_citadel',
    category: 'climax',
    minSize: {sizeX: 22, sizeY: 18, sizeZ: 20},
    defaultSize: {sizeX: 28, sizeY: 26, sizeZ: 26},
    maxSize: {sizeX: 44, sizeY: 40, sizeZ: 40},
    generateLayout: bossCitadelLayout,
    write: (config, rawWriter) => {
        const layout = bossCitadelLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const cx = Math.floor(sx / 2)
        const wallH = Math.max(9, sy - 10)
        const candidates: Array<readonly [number, number, number]> = []

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'dark_stone')
        fillBox(writer, cx - 2, 0, 1, cx + 2, 0, sz - 2, 'banner_cloth')
        fillBox(writer, cx - 3, 0, 1, cx - 3, 0, sz - 2, 'gilded_stone')
        fillBox(writer, cx + 3, 0, 1, cx + 3, 0, sz - 2, 'gilded_stone')
        wallShell(writer, 0, 1, 0, sx - 1, wallH, sz - 1, 'dark_stone', 'gilded_stone')
        const tw = Math.max(5, Math.floor(sx / 5))
        wallShell(writer, 0, 1, 0, tw - 1, sy - 7, tw - 1, 'dark_stone', 'gilded_stone')
        wallShell(writer, sx - tw, 1, 0, sx - 1, sy - 7, tw - 1, 'dark_stone', 'gilded_stone')
        gothicSpire(writer, 0, sy - 7, 0, tw, tw, 6, 'slate', 'gilded_stone')
        gothicSpire(writer, sx - tw, sy - 7, 0, tw, tw, 6, 'slate', 'gilded_stone')
        const midTw = Math.max(6, Math.floor(sx / 4))
        const midTx = cx - Math.floor(midTw / 2)
        wallShell(writer, midTx, wallH, sz - midTw, midTx + midTw - 1, sy - 6, sz - 1, 'dark_stone', 'gilded_stone')
        gothicSpire(writer, midTx, sy - 6, sz - midTw, midTw, midTw, 6, 'slate', 'gilded_stone')
        pointedArchOpening(writer, cx, 1, 0, 'x', 5, 6, 2, 'gilded_stone')
        pointedArchOpening(writer, cx, 1, sz - 1, 'x', 3, 4, 2, 'wrought_iron')
        for (const [px, pz] of [[4, 6], [sx - 6, 6], [4, sz - 7], [sx - 6, sz - 7]] as const) {
            pillar(writer, px, 1, pz, wallH, 'dark_stone', 2)
        }
        fillBox(writer, cx - 3, 1, sz - 5, cx + 3, 1, sz - 3, 'gilded_stone')
        addPerimeterCrenellations(writer, tw, 0, sx - tw - 1, sz - 1, wallH + 1, 'dark_stone', 'cracked_brick', candidates)
        mottlingStone(writer, 0, 1, 0, sx - 1, wallH, sz - 1, config.seed + 173)
        applyGothicWeathering(writer, candidates, config.seed + 179, 0.25)
        return layout
    },
}

/* ── 11. 后山地下密道出口（undercroft_exit — 通向城堡后方低地/湖区） ── */
const undercroftExitLayout = (config: BuildingConfig): PrefabLayout => {
    const {sx, sy, sz} = resolvePrefabSize(config, undercroftExitSpec)
    const cx = Math.floor(sx / 2)
    const upperY = Math.max(4, sy - 5)
    return {
        prefabId: 'undercroft_exit',
        sizeX: sx,
        sizeY: sy,
        sizeZ: sz,
        sockets: [
            {id: 'upper_from_throne', position: [cx, upperY, 0], dir: '-z', kind: 'passage', width: 3},
            {id: 'world_exit_lower', position: [cx, 1, sz - 1], dir: '+z', kind: 'world_portal', width: 4},
        ],
        anchors: [
            {id: 'exit_teleport', position: [cx, 1, sz - 3], dir: '+z', kind: 'teleport'},
            {id: 'exit_loot', position: [2, 1, sz - 4], dir: '+x', kind: 'loot'},
        ],
        props: [
            {kind: 'wall_torch', material: 'wrought_iron', position: [cx - 2, upperY + 2, 2], yawQuarter: 0},
            {kind: 'wall_torch', material: 'wrought_iron', position: [cx + 2, 3, sz - 4], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, 1, sz - 2], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [cx + 3, 1, sz - 2], yawQuarter: 0},
            {kind: 'balustrade', material: 'dark_stone', position: [2, 1, sz - 1], yawQuarter: 0},
            {kind: 'balustrade', material: 'dark_stone', position: [sx - 3, 1, sz - 1], yawQuarter: 0},
        ],
    }
}

export const undercroftExitSpec: PrefabModuleSpec = {
    packId: PACK_ID,
    id: 'undercroft_exit',
    recipeId: 'castle_undercroft_exit',
    category: 'climax',
    minSize: {sizeX: 12, sizeY: 10, sizeZ: 14},
    defaultSize: {sizeX: 16, sizeY: 14, sizeZ: 18},
    maxSize: {sizeX: 24, sizeY: 22, sizeZ: 28},
    generateLayout: undercroftExitLayout,
    write: (config, rawWriter) => {
        const layout = undercroftExitLayout(config)
        const {sizeX: sx, sizeY: sy, sizeZ: sz} = layout
        const writer = clampBlockWriter(rawWriter, sx, sy, sz)
        const cx = Math.floor(sx / 2)
        const upperY = Math.max(4, sy - 5)

        fillBox(writer, 0, 0, 0, sx - 1, 0, sz - 1, 'mossy_stone')
        fillBox(writer, 0, 1, 0, sx - 1, sy - 1, Math.max(6, sz - 6), 'dark_stone')
        const steps = Math.max(3, upperY - 1)
        const tunnelEndZ = Math.min(sz - 4, steps + 3)
        clearBox(writer, cx - 2, 1, 0, cx + 2, sy - 2, tunnelEndZ)
        fillBox(writer, cx - 2, 1, 0, cx + 2, upperY - 1, 2, 'dark_stone')
        const maxSteps = Math.max(1, Math.min(steps, sz - 7))
        for (let i = 0; i < maxSteps; i++) {
            const stepY = upperY - 1 - i
            const stepZ = 3 + i
            if (stepZ >= sz - 3) break
            fillBox(writer, cx - 2, 1, stepZ, cx + 2, stepY, stepZ, 'cracked_brick')
        }
        if (maxSteps >= 2 && sz >= 14) {
            voxelStairs(writer, cx, 1, Math.min(sz - 4, maxSteps + 2), 3, maxSteps, 5, 'dark_stone', 'quarter')
        }
        fillBox(writer, 1, 0, sz - 6, sx - 2, 0, sz - 1, 'dark_stone')
        pointedArchOpening(writer, cx, 1, Math.max(6, sz - 6), 'x', 4, 4, 2, 'gilded_stone')
        mottlingStone(writer, 0, 1, 0, sx - 1, sy - 1, Math.max(6, sz - 6), config.seed + 199, 0.28, 0.14)
        return layout
    },
}
