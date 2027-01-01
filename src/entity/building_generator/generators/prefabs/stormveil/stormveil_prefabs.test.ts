import {describe, it, expect} from 'vitest'
import type {SurfaceMaterialId} from '../../../../../render/materials/index.ts'
import {VOXEL_SHAPE_CUBE, type VoxelShapeCode} from '../../../grid/block_shape.ts'
import type {BlockWriter} from '../../structures.ts'
import {createVoxelCanvas} from '../../composite/canvas.ts'
import {ROLE_BUILDING_POOL, selectNodeBuildingRecipe, stampBuildingIntoNode} from '../../stormveil_castle/building_pool.ts'
import type {MacroCastleNode, PlacedPropSpec} from '../../stormveil_castle/types.ts'
import {
    ALL_PREFAB_SPECS,
    STORMVEIL_PREFAB_IDS,
    STORMVEIL_PREFAB_PACK,
    findPrefabSpecByRecipe,
    generatePrefabLayout,
    generateSnappedPrefabProps,
    writePrefab,
} from '../index.ts'

const makeRecorder = () => {
    const blocks = new Map<string, SurfaceMaterialId>()
    const shapes = new Map<string, VoxelShapeCode>()
    const writer: BlockWriter = {
        set: (x, y, z, mat, shape = VOXEL_SHAPE_CUBE) => {
            const k = `${x},${y},${z}`
            blocks.set(k, mat)
            if (shape !== VOXEL_SHAPE_CUBE) shapes.set(k, shape)
            else shapes.delete(k)
        },
        clear: (x, y, z) => {
            const k = `${x},${y},${z}`
            blocks.delete(k)
            shapes.delete(k)
        },
    }
    return {blocks, shapes, writer}
}

describe('模块化预制结构包（史东薇尔哥特风格包）', () => {
    it('全部预制结构均已登记于 STORMVEIL_PREFAB_PACK 且 recipeId 唯一', () => {
        expect(STORMVEIL_PREFAB_PACK.specs.length).toBeGreaterThan(0)
        expect(STORMVEIL_PREFAB_PACK.specs.map(s => s.id).sort()).toEqual([...STORMVEIL_PREFAB_IDS].sort())
        expect(new Set(ALL_PREFAB_SPECS.map(s => s.recipeId)).size).toBe(ALL_PREFAB_SPECS.length)
    })

    for (const spec of STORMVEIL_PREFAB_PACK.specs) {
        it(`预制结构 ${spec.id} 在默认尺寸下生成合法体素、接口与表面吸附装饰且确定性`, () => {
            expect(findPrefabSpecByRecipe(spec.recipeId)).toBe(spec)
            const config = {
                recipe: spec.recipeId,
                seed: 101,
                sizeX: spec.defaultSize.sizeX,
                sizeY: spec.defaultSize.sizeY,
                sizeZ: spec.defaultSize.sizeZ,
            }
            const layout = generatePrefabLayout(config)
            expect(layout).toBeDefined()
            expect(layout!.sockets.length).toBeGreaterThan(0)
            expect(layout!.anchors.length).toBeGreaterThan(0)
            expect(layout!.props.length).toBeGreaterThan(0)

            const a = makeRecorder()
            const b = makeRecorder()
            writePrefab(config, a.writer)
            writePrefab(config, b.writer)
            expect(a.blocks.size).toBeGreaterThan(0)
            expect([...a.blocks.entries()]).toEqual([...b.blocks.entries()])

            for (const key of a.blocks.keys()) {
                const [x, y, z] = key.split(',').map(Number)
                expect(x).toBeGreaterThanOrEqual(0)
                expect(x).toBeLessThan(config.sizeX)
                expect(y).toBeGreaterThanOrEqual(0)
                expect(y).toBeLessThan(config.sizeY)
                expect(z).toBeGreaterThanOrEqual(0)
                expect(z).toBeLessThan(config.sizeZ)
            }

            /* 装饰件经表面吸附后仍为合法数组 */
            const snapped = generateSnappedPrefabProps(config)
            expect(Array.isArray(snapped)).toBe(true)
        })
    }

    it('带楼梯/栈道的预制体生成非立方体斜坡或细台阶', () => {
        for (const recipe of ['castle_rooftop_ward', 'castle_cliff_walkway', 'castle_courtyard', 'castle_dark_wing']) {
            const spec = findPrefabSpecByRecipe(recipe)!
            const rec = makeRecorder()
            writePrefab({
                recipe,
                seed: 2026,
                sizeX: spec.defaultSize.sizeX,
                sizeY: spec.defaultSize.sizeY,
                sizeZ: spec.defaultSize.sizeZ,
            }, rec.writer)
            expect(rec.shapes.size, `${recipe} should emit shaped voxels`).toBeGreaterThan(0)
        }
    })

    it('建筑池覆盖全部 11 个史东薇尔预制体且可写入独立建筑', () => {
        const allRecipes = new Set(Object.values(ROLE_BUILDING_POOL).flat())
        for (const spec of STORMVEIL_PREFAB_PACK.specs) {
            expect(allRecipes.has(spec.recipeId), `missing prefab ${spec.recipeId}`).toBe(true)
        }
        for (const standalone of ['house', 'tower', 'ruin', 'great_hall', 'keep', 'dungeon', 'bridge']) {
            expect(allRecipes.has(standalone), `missing standalone ${standalone}`).toBe(true)
        }
        const used = new Set<string>()
        const first = selectNodeBuildingRecipe('courtyard', 7, used, 0, 0)
        used.add(first)
        const second = selectNodeBuildingRecipe('courtyard', 7, used, 0, 0)
        expect(second).not.toBe(first)

        const canvas = createVoxelCanvas(40, 32, 40)
        const dummyNode: MacroCastleNode = {
            id: 'test_node', gx: 0, gz: 0, role: 'courtyard', buildingRecipe: 'castle_courtyard', tier: 0, depth: 0, variant: 0, yawQuarter: 0,
            roofLadder: false, x0: 4, z0: 4, sizeX: 16, sizeZ: 16,
            sliceX0: 0, sliceZ0: 0, sliceSizeX: 24, sliceSizeZ: 24,
            floorY: 4, hub: [12, 4, 12],
        }
        const props: PlacedPropSpec[] = []
        stampBuildingIntoNode(canvas, dummyNode, 'house', 42, props)
        expect(canvas.isSolid(4, 3, 4)).toBe(true)
        /* 小于 minSize 的预制体在非庭院角色下会安全回退为 house，不越界产生道具 */
        const smallGate: MacroCastleNode = {...dummyNode, role: 'dark_wing', sizeX: 12, sizeZ: 12, hub: [10, 4, 10]}
        const fallbackProps: PlacedPropSpec[] = []
        stampBuildingIntoNode(canvas, smallGate, 'castle_courtyard', 42, fallbackProps)
        expect(fallbackProps.length).toBe(0)

        const bigNode: MacroCastleNode = {
            ...dummyNode, id: 'big_node', sizeX: 20, sizeZ: 20, hub: [14, 4, 14],
        }
        const courtyardProps: PlacedPropSpec[] = []
        stampBuildingIntoNode(canvas, bigNode, 'castle_courtyard', 42, courtyardProps)
        expect(courtyardProps.length).toBeGreaterThan(0)
        for (const p of courtyardProps) {
            expect(p.position[0]).toBeGreaterThanOrEqual(bigNode.x0)
            expect(p.position[0]).toBeLessThan(bigNode.x0 + bigNode.sizeX)
            expect(p.position[2]).toBeGreaterThanOrEqual(bigNode.z0)
            expect(p.position[2]).toBeLessThan(bigNode.z0 + bigNode.sizeZ)
        }

        /* 验证 gatehouse 在多种子下 gate_switch 锚点不被内隔墙封死 */
        for (const seed of [1, 7, 42, 101, 2026]) {
            const rec = makeRecorder()
            const layout = writePrefab({recipe: 'castle_gatehouse', seed, sizeX: 20, sizeY: 16, sizeZ: 12}, rec.writer)!
            const sw = layout.anchors.find(a => a.id === 'gate_switch')!
            expect(rec.blocks.has(`${sw.position[0]},${sw.position[1]},${sw.position[2]}`)).toBe(false)
        }
    })
})
