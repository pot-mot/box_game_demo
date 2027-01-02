import {beforeAll, describe, expect, it, vi} from 'vitest'
import {Group, Vector3} from 'three'
import {SURFACE_MATERIAL_INDEX} from '../../../render/materials/ids.ts'
import {CHUNK_SIZE, RENDER_CHUNK_RADIUS, UNLOAD_HYSTERESIS_CHUNKS, VOXEL_SIZE} from '../constants.ts'
import {setBlock, type ChunkStore} from '../grid/block_world.ts'
import {createWorldMeshRenderer} from './chunk_renderer.ts'

beforeAll(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
})


const createFloorChunk = (): ChunkStore => {
    const chunks: ChunkStore = new Map()
    for (let x = 0; x < 16; x++) {
        for (let z = 0; z < 16; z++) setBlock(chunks, x, 0, z, SURFACE_MATERIAL_INDEX.rock)
    }
    return chunks
}

describe('chunk_renderer 全细节绘制与距离卸载', () => {
    it('渲染半径内全细节显示、滞回带保持、超出卸载不显示', () => {
        const chunks = createFloorChunk()
        const dirty = new Set<string>(chunks.keys())
        const group = new Group()
        const renderer = createWorldMeshRenderer(group, chunks, dirty)

        const renderDistance = RENDER_CHUNK_RADIUS * CHUNK_SIZE * VOXEL_SIZE
        const unloadDistance = (RENDER_CHUNK_RADIUS + UNLOAD_HYSTERESIS_CHUNKS) * CHUNK_SIZE * VOXEL_SIZE
        /* 近处（<= renderDistance）：全细节网格，可拾取，投射太阳阴影 */
        renderer.update(new Vector3(8, 1, 8))
        expect(renderer.getPickMeshes().length).toBe(1)
        expect(group.children.length).toBe(1)
        expect(group.children[0].castShadow).toBe(true)

        /* 滞回带（renderDistance < d <= unloadDistance）：保留已加载全细节网格，避免边界反复闪烁 */
        renderer.update(new Vector3(0, 1, renderDistance + 14))
        expect(renderer.getPickMeshes().length).toBe(1)
        expect(group.children.length).toBe(1)
        expect(group.children[0].castShadow).toBe(true)

        /* 远处（> unloadDistance）：直接卸载不显示 */
        renderer.update(new Vector3(0, 1, unloadDistance + 32))
        expect(group.children.length).toBe(0)
        expect(renderer.getPickMeshes().length).toBe(0)

        renderer.dispose()
    })

    it('数据变更后重建网格', () => {
        const chunks = createFloorChunk()
        const dirty = new Set<string>(chunks.keys())
        const group = new Group()
        const renderer = createWorldMeshRenderer(group, chunks, dirty)

        renderer.update(new Vector3(8, 1, 8))
        expect(group.children.length).toBe(1)
        const firstMesh = group.children[0]

        dirty.add('0,0,0')
        renderer.update(new Vector3(8, 1, 8))
        expect(group.children.length).toBe(1)
        expect(group.children[0]).not.toBe(firstMesh)

        renderer.dispose()
    })

    it('超预算标脏时保留旧网格，分帧双缓冲替换不消失', () => {
        const chunks: ChunkStore = new Map()
        for (let cx = 0; cx < 4; cx++) {
            setBlock(chunks, cx * 16, 0, 0, SURFACE_MATERIAL_INDEX.rock)
        }
        const dirty = new Set<string>(chunks.keys())
        const group = new Group()
        const renderer = createWorldMeshRenderer(group, chunks, dirty)

        /* 分两帧构建完 4 个初始 chunk */
        renderer.update(new Vector3(0, 1, 0))
        renderer.update(new Vector3(0, 1, 0))
        expect(group.children.length).toBe(4)
        const oldMeshes = new Set(group.children)

        /* 同帧将 4 个 chunk 全部标脏：第 1 帧只替换 2 个，其余 2 个保留旧网格不消失 */
        for (const key of chunks.keys()) dirty.add(key)
        renderer.update(new Vector3(0, 1, 0))
        expect(group.children.length).toBe(4)
        const replacedAfterFrame1 = group.children.filter(m => !oldMeshes.has(m)).length
        expect(replacedAfterFrame1).toBe(2)

        /* 第 2 帧完成剩余 2 个替换 */
        renderer.update(new Vector3(0, 1, 0))
        expect(group.children.length).toBe(4)
        const replacedAfterFrame2 = group.children.filter(m => !oldMeshes.has(m)).length
        expect(replacedAfterFrame2).toBe(4)

        renderer.dispose()
    })
})
