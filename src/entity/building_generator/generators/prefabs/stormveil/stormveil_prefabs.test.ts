import {describe, it, expect} from 'vitest'
import type {SurfaceMaterialId} from '../../../../../render/materials/index.ts'
import type {BlockWriter} from '../../structures.ts'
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
    const writer: BlockWriter = {
        set: (x, y, z, mat) => { blocks.set(`${x},${y},${z}`, mat) },
        clear: (x, y, z) => { blocks.delete(`${x},${y},${z}`) },
    }
    return {blocks, writer}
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
})
