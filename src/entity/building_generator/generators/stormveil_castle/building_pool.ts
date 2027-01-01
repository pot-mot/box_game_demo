import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import {rotateVoxelShape, VOXEL_SHAPE_CUBE} from '../../grid/block_shape.ts'
import type {BuildingConfig} from '../../validation.ts'
import {clampBlockWriter} from '../bounds.ts'
import {generateBuilding, type BlockWriter} from '../structures.ts'
import {findPrefabSpecByRecipe, writePrefab} from '../prefabs/index.ts'
import {pillar, pointedArchOpening} from '../architecture.ts'
import {createRng} from '../rng.ts'
import type {VoxelCanvas} from '../composite/index.ts'
import type {MacroCastleNode, PlacedPropSpec} from './types.ts'

/** 每种城堡流程节点对应的候选建筑配方池（覆盖全部 11 个史东薇尔预制体 + 7 种独立建筑） */
export const ROLE_BUILDING_POOL: Readonly<Record<MacroCastleNode['role'], readonly string[]>> = {
    gatehouse: ['castle_gatehouse', 'keep'],
    courtyard: ['castle_courtyard', 'ruin', 'house'],
    rampart: ['castle_rampart', 'bridge', 'tower'],
    bell_tower: ['castle_bell_tower', 'tower', 'keep'],
    rooftop_ward: ['castle_rooftop_ward', 'house', 'ruin'],
    cliff_walkway: ['castle_cliff_walkway', 'bridge', 'castle_cliff_base'],
    dark_wing: ['castle_dark_wing', 'dungeon', 'ruin'],
    chapel: ['castle_chapel', 'great_hall'],
    boss_citadel: ['castle_boss_citadel', 'great_hall', 'keep'],
    undercroft_exit: ['castle_undercroft_exit', 'dungeon'],
    cliff_base: ['castle_cliff_base', 'ruin'],
}

/** 独立建筑默认材质 → 史东薇尔哥特石木调色板映射 */
const GOTHIC_MATERIAL_MAP: Readonly<Partial<Record<SurfaceMaterialId, SurfaceMaterialId>>> = {
    rock: 'dark_stone',
    brick: 'cracked_brick',
    wood: 'aged_wood',
    tile: 'slate',
    cloth: 'banner_cloth',
    rusty_iron: 'wrought_iron',
}

const wrapGothicWriter = (writer: BlockWriter): BlockWriter => ({
    set: (x, y, z, material, shape) => {
        writer.set(x, y, z, GOTHIC_MATERIAL_MAP[material] ?? material, shape)
    },
    clear: (x, y, z) => {
        writer.clear(x, y, z)
    },
})

/** 将局部 (x, z) 在 [0, localW) × [0, localD) 范围内按 yawQuarter 顺时针旋转到目标包围盒 */
const rotateLocalXZ = (
    x: number,
    z: number,
    localW: number,
    localD: number,
    yawQuarter: 0 | 1 | 2 | 3,
): readonly [number, number] => {
    if (yawQuarter === 1) return [localD - 1 - z, x]
    if (yawQuarter === 2) return [localW - 1 - x, localD - 1 - z]
    if (yawQuarter === 3) return [z, localW - 1 - x]
    return [x, z]
}

const rotateBlockWriter = (
    target: BlockWriter,
    localW: number,
    localD: number,
    yawQuarter: 0 | 1 | 2 | 3,
): BlockWriter => {
    if (yawQuarter === 0) return target
    return {
        set: (x, y, z, material, shape = VOXEL_SHAPE_CUBE) => {
            const [rx, rz] = rotateLocalXZ(x, z, localW, localD, yawQuarter)
            target.set(rx, y, rz, material, shape === VOXEL_SHAPE_CUBE ? shape : rotateVoxelShape(shape, yawQuarter))
        },
        clear: (x, y, z) => {
            const [rx, rz] = rotateLocalXZ(x, z, localW, localD, yawQuarter)
            target.clear(rx, y, rz)
        },
    }
}

const fitsRecipeSize = (recipeId: string, w: number, maxH: number, d: number): boolean => {
    const spec = findPrefabSpecByRecipe(recipeId)
    if (spec === undefined) return true
    return w >= spec.minSize.sizeX && maxH >= spec.minSize.sizeY && d >= spec.minSize.sizeZ
}

/** 为节点确定性选择建筑配方：优先使用尺寸匹配且本局尚未出现过的预制体/独立建筑 */
export const selectNodeBuildingRecipe = (
    role: MacroCastleNode['role'],
    seed: number,
    usedRecipes: ReadonlySet<string>,
    gx: number,
    gz: number,
    sizeX?: number,
    maxHeight?: number,
    sizeZ?: number,
): string => {
    const raw = ROLE_BUILDING_POOL[role]
    const fitted = sizeX !== undefined && maxHeight !== undefined && sizeZ !== undefined
        ? raw.filter(id => fitsRecipeSize(id, sizeX, maxHeight, sizeZ))
        : raw
    const candidates = fitted.length > 0 ? fitted : ['house', 'ruin']
    const unused = candidates.filter(id => !usedRecipes.has(id))
    const pool = unused.length > 0 ? unused : candidates
    const hash = Math.abs((seed ^ (gx * 73856093) ^ (gz * 19349663) ^ role.length * 919) | 0)
    return pool[hash % pool.length]
}

/** 真正的露天中庭广场：铺设拼花石砖地面 + 局部低矮残柱廊与尖拱门洞，保留开阔视野 */
const stampOpenCourtyard = (
    canvas: VoxelCanvas,
    node: MacroCastleNode,
    seed: number,
    propsOut: PlacedPropSpec[],
): void => {
    const rng = createRng(seed ^ (node.gx * 5113) ^ (node.gz * 9773))
    const {x0, z0, sizeX: w, sizeZ: d, floorY} = node
    const x1 = x0 + w - 1
    const z1 = z0 + d - 1
    const cx = x0 + Math.floor(w / 2)
    const cz = z0 + Math.floor(d / 2)
    const worldWriter = canvas.offsetWriter(0, 0, 0)

    canvas.fillBox(x0, floorY - 1, z0, x1, floorY - 1, z1, 'dark_stone')
    for (let x = x0 + 1; x < x1; x++) {
        for (let z = z0 + 1; z < z1; z++) {
            const dist = Math.max(Math.abs(x - cx), Math.abs(z - cz))
            if (dist <= 2) canvas.set(x, floorY - 1, z, 'gilded_stone')
            else if (dist <= 4 && (x + z) % 2 === 0) canvas.set(x, floorY - 1, z, 'cracked_brick')
            else if (rng() < 0.22) canvas.set(x, floorY - 1, z, 'mossy_stone')
        }
    }

    /* 仅在 1~2 侧竖起残破列柱低墙，形成开敞视线望向远处钟塔与王座主殿 */
    const lowWallH = Math.min(4, Math.max(3, Math.floor(Math.min(w, d) / 5)))
    canvas.fillBox(x0, floorY, z0, x1, floorY + 1, z0, 'dark_stone')
    canvas.fillBox(x0, floorY, z1, x1, floorY + 1, z1, 'cracked_brick')
    pointedArchOpening(worldWriter, cx, floorY, z0, 'x', 4, 4, 1, 'gilded_stone')
    pointedArchOpening(worldWriter, cx, floorY, z1, 'x', 4, 4, 1, 'gilded_stone')

    for (const [px, pz] of [
        [x0 + 2, z0 + 2],
        [x1 - 2, z0 + 2],
        [x0 + 2, z1 - 2],
        [x1 - 2, z1 - 2],
    ] as const) {
        const h = Math.max(2, lowWallH - (rng() < 0.4 ? 1 : 0))
        pillar(worldWriter, px, floorY, pz, h, rng() < 0.35 ? 'mossy_stone' : 'dark_stone', 1)
    }

    propsOut.push(
        {kind: 'brazier', material: 'wrought_iron', position: [cx - 3, floorY, cz], yawQuarter: 0},
        {kind: 'brazier', material: 'wrought_iron', position: [cx + 3, floorY, cz], yawQuarter: 0},
        {kind: 'barrel_stack', material: 'aged_wood', position: [x0 + 2, floorY, cz], yawQuarter: 0},
    )
}

/** 将选中的预制体或独立建筑按节点尺寸与旋转朝向写入统一体素画布，并回收预制体自带装饰件 */
export const stampBuildingIntoNode = (
    canvas: VoxelCanvas,
    node: MacroCastleNode,
    recipeId: string,
    seed: number,
    propsOut: PlacedPropSpec[],
): void => {
    if (node.role === 'courtyard' && recipeId === 'castle_courtyard') {
        stampOpenCourtyard(canvas, node, seed, propsOut)
        return
    }
    const {x0, z0, sizeX: w, sizeZ: d, floorY, roofY, yawQuarter} = node
    const availH = Math.max(1, canvas.sizeY - (floorY - 1))
    const localW = yawQuarter % 2 === 1 ? d : w
    const localD = yawQuarter % 2 === 1 ? w : d
    const effectiveRecipe = fitsRecipeSize(recipeId, localW, availH, localD) ? recipeId : 'house'
    const targetH = node.role === 'bell_tower'
        ? Math.max(16, Math.min(availH, 24))
        : roofY !== undefined
            ? Math.max(8, Math.min(availH, roofY - floorY + 7))
            : Math.max(10, Math.min(availH, 16))
    const config: BuildingConfig = {
        recipe: effectiveRecipe,
        seed: (seed ^ (node.gx * 31337) ^ (node.gz * 17777)) | 0,
        sizeX: Math.max(6, localW),
        sizeY: Math.min(availH, targetH),
        sizeZ: Math.max(6, localD),
    }

    const worldClamped = clampBlockWriter(canvas.offsetWriter(x0, floorY - 1, z0), w, availH, d)
    const rotatedWriter = rotateBlockWriter(worldClamped, localW, localD, yawQuarter)
    const baseWriter = clampBlockWriter(rotatedWriter, localW, availH, localD)
    if (effectiveRecipe.startsWith('castle_')) {
        const layout = writePrefab(config, baseWriter)
        if (layout !== undefined) {
            for (const prop of layout.props) {
                const [px, py, pz] = prop.position
                if (px < 0 || px >= localW || py < 0 || py >= availH || pz < 0 || pz >= localD) continue
                const [rx, rz] = rotateLocalXZ(px, pz, localW, localD, yawQuarter)
                propsOut.push({
                    kind: prop.kind,
                    material: prop.material,
                    position: [x0 + rx, floorY - 1 + py, z0 + rz],
                    yawQuarter: (prop.yawQuarter + yawQuarter) % 4,
                })
            }
        }
    } else {
        generateBuilding(config, wrapGothicWriter(baseWriter))
    }
}
