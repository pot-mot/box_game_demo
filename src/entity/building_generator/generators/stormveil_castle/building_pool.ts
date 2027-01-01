import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BuildingConfig} from '../../validation.ts'
import {clampBlockWriter} from '../bounds.ts'
import {generateBuilding, type BlockWriter} from '../structures.ts'
import {findPrefabSpecByRecipe, writePrefab} from '../prefabs/index.ts'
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

/** 将选中的预制体或独立建筑按节点尺寸写入统一体素画布，并回收预制体自带装饰件 */
export const stampBuildingIntoNode = (
    canvas: VoxelCanvas,
    node: MacroCastleNode,
    recipeId: string,
    seed: number,
    propsOut: PlacedPropSpec[],
): void => {
    const {x0, z0, sizeX: w, sizeZ: d, floorY, roofY} = node
    const availH = Math.max(1, canvas.sizeY - (floorY - 1))
    const effectiveRecipe = fitsRecipeSize(recipeId, w, availH, d) ? recipeId : 'house'
    const targetH = roofY !== undefined
        ? Math.max(8, Math.min(availH, roofY - floorY + 7))
        : Math.max(10, Math.min(availH, 16))
    const config: BuildingConfig = {
        recipe: effectiveRecipe,
        seed: (seed ^ (node.gx * 31337) ^ (node.gz * 17777)) | 0,
        sizeX: Math.max(6, w),
        sizeY: Math.min(availH, targetH),
        sizeZ: Math.max(6, d),
    }

    const baseWriter = clampBlockWriter(canvas.offsetWriter(x0, floorY - 1, z0), w, availH, d)
    if (effectiveRecipe.startsWith('castle_')) {
        const layout = writePrefab(config, baseWriter)
        if (layout !== undefined) {
            for (const prop of layout.props) {
                const [px, py, pz] = prop.position
                if (px < 0 || px >= w || py < 0 || py >= availH || pz < 0 || pz >= d) continue
                propsOut.push({
                    kind: prop.kind,
                    material: prop.material,
                    position: [x0 + px, floorY - 1 + py, z0 + pz],
                    yawQuarter: prop.yawQuarter,
                })
            }
        }
    } else {
        generateBuilding(config, wrapGothicWriter(baseWriter))
    }
}
