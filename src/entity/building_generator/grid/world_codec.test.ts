import {describe, expect, it} from 'vitest'
import {SURFACE_MATERIAL_INDEX} from '../../../render/materials/index.ts'
import {encodeVoxelShape, VOXEL_SHAPE_CUBE, VOXEL_SHAPE_SLAB_BOTTOM} from './block_shape.ts'
import {getBlock, getBlockShape, setBlock, setBlockShape, type ChunkStore, type ShapeStore} from './block_world.ts'
import {encodeRle} from './rle.ts'
import {decodeWorldChunks, decodeWorldChunksWithShapes, encodeWorldChunks} from './world_codec.ts'

const emptyStore = (): ChunkStore => new Map<string, Uint8Array>()

describe('world_codec 往返', () => {
    it('编码解码后体素一致（含跨 chunk）', () => {
        const chunks = emptyStore()
        setBlock(chunks, 0, 0, 0, SURFACE_MATERIAL_INDEX.brick)
        setBlock(chunks, 1, 0, 0, SURFACE_MATERIAL_INDEX.wood)
        setBlock(chunks, 20, 5, -3, SURFACE_MATERIAL_INDEX.rock)

        const encoded = encodeWorldChunks(chunks)
        expect(encoded.palette.length).toBe(3)
        const decoded = decodeWorldChunks(encoded.palette, encoded.chunks)

        expect(getBlock(decoded, 0, 0, 0)).toBe(SURFACE_MATERIAL_INDEX.brick)
        expect(getBlock(decoded, 1, 0, 0)).toBe(SURFACE_MATERIAL_INDEX.wood)
        expect(getBlock(decoded, 20, 5, -3)).toBe(SURFACE_MATERIAL_INDEX.rock)
        expect(getBlock(decoded, 2, 0, 0)).toBe(0)
    })

    it('未知调色板条目回退为空（不抛错）', () => {
        const chunks = emptyStore()
        setBlock(chunks, 0, 0, 0, SURFACE_MATERIAL_INDEX.tile)
        const encoded = encodeWorldChunks(chunks)
        const decoded = decodeWorldChunks([], encoded.chunks)
        expect(decoded.size).toBe(0)
    })

    it('空 chunk 不写入存档', () => {
        const chunks = emptyStore()
        setBlock(chunks, 0, 0, 0, SURFACE_MATERIAL_INDEX.rock)
        setBlock(chunks, 0, 0, 0, 0)
        const encoded = encodeWorldChunks(chunks)
        expect(encoded.chunks.length).toBe(0)
        expect(encoded.palette.length).toBe(0)
    })

    it('大面积同材质压缩后 RLE 体积远小于原始', () => {
        const chunks = emptyStore()
        for (let x = 0; x < 16; x++) {
            for (let z = 0; z < 16; z++) setBlock(chunks, x, 0, z, SURFACE_MATERIAL_INDEX.soil)
        }
        const encoded = encodeWorldChunks(chunks)
        expect(encoded.chunks.length).toBe(1)
        const bytes = encoded.chunks[0].rle.length
        expect(bytes).toBeLessThan(4096)
    })

    it('纯立方体不输出 shapeRle，非立方体往返保留且非法形态回退为立方体', () => {
        const chunks = emptyStore()
        const shapes: ShapeStore = new Map()
        setBlock(chunks, 0, 0, 0, SURFACE_MATERIAL_INDEX.rock)
        const pureEncoded = encodeWorldChunks(chunks, shapes)
        expect(pureEncoded.chunks[0].shapeRle).toBeUndefined()

        const slope = encodeVoxelShape('slope_1_2_low', 1)
        const stair = encodeVoxelShape('stair_quarter', 3)
        setBlock(chunks, 1, 0, 0, SURFACE_MATERIAL_INDEX.brick)
        setBlockShape(shapes, 1, 0, 0, slope)
        setBlock(chunks, 2, 0, 0, SURFACE_MATERIAL_INDEX.wood)
        setBlockShape(shapes, 2, 0, 0, stair)
        setBlock(chunks, 3, 0, 0, SURFACE_MATERIAL_INDEX.rock)
        setBlockShape(shapes, 3, 0, 0, VOXEL_SHAPE_SLAB_BOTTOM)
        /* 空方块上的形态码不得入档 */
        setBlockShape(shapes, 4, 0, 0, slope)

        const encoded = encodeWorldChunks(chunks, shapes)
        expect(encoded.chunks[0].shapeRle).toBeDefined()
        const decoded = decodeWorldChunksWithShapes(encoded.palette, encoded.chunks)
        expect(getBlockShape(decoded.shapes, 0, 0, 0)).toBe(VOXEL_SHAPE_CUBE)
        expect(getBlockShape(decoded.shapes, 1, 0, 0)).toBe(slope)
        expect(getBlockShape(decoded.shapes, 2, 0, 0)).toBe(stair)
        expect(getBlockShape(decoded.shapes, 3, 0, 0)).toBe(VOXEL_SHAPE_SLAB_BOTTOM)
        expect(getBlockShape(decoded.shapes, 4, 0, 0)).toBe(VOXEL_SHAPE_CUBE)

        /* 非法 shapeRle / 非法 shape 码安全回退 */
        const badShapeChunk = [{...encoded.chunks[0], shapeRle: encodeRle(new Uint8Array(4096).fill(250))}]
        const fallback = decodeWorldChunksWithShapes(encoded.palette, badShapeChunk)
        expect(getBlock(fallback.chunks, 1, 0, 0)).toBe(SURFACE_MATERIAL_INDEX.brick)
        expect(getBlockShape(fallback.shapes, 1, 0, 0)).toBe(VOXEL_SHAPE_CUBE)
    })
})
