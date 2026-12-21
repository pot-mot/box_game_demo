import {describe, it, expect} from 'vitest'
import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BlockWriter} from '../structures.ts'
import {
    CASTLE_PREFAB_IDS,
    CASTLE_PREFAB_SPECS,
    findCastlePrefabSpec,
    generateCastlePrefabLayout,
    writeCastlePrefab,
} from './index.ts'

const makeRecorder = () => {
    const blocks = new Map<string, SurfaceMaterialId>()
    const writer: BlockWriter = {
        set: (x, y, z, mat) => { blocks.set(`${x},${y},${z}`, mat) },
        clear: (x, y, z) => { blocks.delete(`${x},${y},${z}`) },
    }
    return {blocks, writer}
}

describe('城堡参数化预制结构库', () => {
    it('全部 11 类预制结构均已注册且 recipeId 唯一', () => {
        expect(CASTLE_PREFAB_SPECS.length).toBe(11)
        expect(new Set(CASTLE_PREFAB_SPECS.map(s => s.id)).size).toBe(CASTLE_PREFAB_IDS.length)
        expect(new Set(CASTLE_PREFAB_SPECS.map(s => s.recipeId)).size).toBe(CASTLE_PREFAB_IDS.length)
    })

    for (const id of CASTLE_PREFAB_IDS) {
        it(`预制结构 ${id} 在默认尺寸下生成合法体素、接口与装饰且确定性`, () => {
            const spec = findCastlePrefabSpec(id)
            const config = {
                recipe: spec.recipeId,
                seed: 101,
                sizeX: spec.defaultSize.sizeX,
                sizeY: spec.defaultSize.sizeY,
                sizeZ: spec.defaultSize.sizeZ,
            }
            const layout = generateCastlePrefabLayout(config)
            expect(layout).toBeDefined()
            expect(layout!.sockets.length).toBeGreaterThan(0)
            expect(layout!.anchors.length).toBeGreaterThan(0)
            expect(layout!.props.length).toBeGreaterThan(0)

            const a = makeRecorder()
            const b = makeRecorder()
            writeCastlePrefab(config, a.writer)
            writeCastlePrefab(config, b.writer)
            expect(a.blocks.size).toBeGreaterThan(50)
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
        })
    }
})
