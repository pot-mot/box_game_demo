import {MATERIAL_INDEX_TO_ID, SURFACE_MATERIAL_INDEX, type SurfaceMaterialId} from '../../../render/materials/index.ts'
import {CHUNK_VOLUME} from '../constants.ts'
import type {BuildingChunkSaveData} from '../types/index.ts'
import {isValidVoxelShapeCode, VOXEL_SHAPE_CUBE} from './block_shape.ts'
import {chunkHasBlocks, chunkKey, parseChunkKey, type ChunkStore, type ShapeStore} from './block_world.ts'
import {decodeRle, encodeRle} from './rle.ts'

export interface EncodedWorldChunks {
    /** RLE 值（1 起）对应的材质 id；0 恒为空 */
    palette: SurfaceMaterialId[]
    chunks: BuildingChunkSaveData[]
}

/**
 * 把体素网格编码为存档数据：收集出现过的材质作为调色板，每 chunk 以调色板局部索引做 RLE。
 * 空 chunk 跳过；仅当 chunk 存在非立方体形态时才附加 `shapeRle`。
 */
export const encodeWorldChunks = (chunks: ChunkStore, shapes?: ShapeStore): EncodedWorldChunks => {
    /* 兼容 `stores.map(encodeWorldChunks)` 把数组索引传给第二参数 */
    const shapeStore = shapes instanceof Map ? shapes : undefined
    const used = new Set<SurfaceMaterialId>()
    for (const data of chunks.values()) {
        for (const v of data) {
            if (v === 0) continue
            const material = MATERIAL_INDEX_TO_ID[v]
            if (material !== undefined) used.add(material)
        }
    }
    const palette = Array.from(used)
    const localOf = new Map<SurfaceMaterialId, number>()
    palette.forEach((material, i) => localOf.set(material, i + 1))

    const savedChunks: BuildingChunkSaveData[] = []
    for (const [key, data] of chunks) {
        if (!chunkHasBlocks(data)) continue
        const mapped = new Uint8Array(data.length)
        const rawShapes = shapeStore?.get(key)
        const maskedShapes = rawShapes !== undefined ? new Uint8Array(data.length) : undefined
        let hasShapes = false
        for (let i = 0; i < data.length; i++) {
            const v = data[i]
            if (v === 0) continue
            const material = MATERIAL_INDEX_TO_ID[v]
            const local = material === undefined ? 0 : (localOf.get(material) ?? 0)
            mapped[i] = local
            if (local !== 0 && rawShapes !== undefined && maskedShapes !== undefined) {
                const s = rawShapes[i]
                if (s !== VOXEL_SHAPE_CUBE && isValidVoxelShapeCode(s)) {
                    maskedShapes[i] = s
                    hasShapes = true
                }
            }
        }
        const entry: BuildingChunkSaveData = {key: parseChunkKey(key), rle: encodeRle(mapped)}
        if (hasShapes && maskedShapes !== undefined) entry.shapeRle = encodeRle(maskedShapes)
        savedChunks.push(entry)
    }
    return {palette, chunks: savedChunks}
}

/**
 * 把存档数据解码回体素网格与形态旁路：非法 / 长度不符的 chunk 安全跳过，未知材质回退为空，非法形态回退为立方体。
 */
export const decodeWorldChunksWithShapes = (
    palette: SurfaceMaterialId[],
    saved: BuildingChunkSaveData[],
): {chunks: ChunkStore; shapes: ShapeStore} => {
    const chunks: ChunkStore = new Map()
    const shapes: ShapeStore = new Map()
    const idByLocal: Array<SurfaceMaterialId | undefined> = [undefined, ...palette]
    for (const chunk of saved) {
        const decoded = decodeRle(chunk.rle, CHUNK_VOLUME)
        if (decoded === undefined) continue
        const decodedShapes = chunk.shapeRle !== undefined && chunk.shapeRle !== ''
            ? decodeRle(chunk.shapeRle, CHUNK_VOLUME)
            : undefined
        const remapped = new Uint8Array(decoded.length)
        const sanitizedShapes = decodedShapes !== undefined ? new Uint8Array(decoded.length) : undefined
        let hasBlocks = false
        let hasShapes = false
        for (let i = 0; i < decoded.length; i++) {
            const v = decoded[i]
            if (v === 0) continue
            const material = idByLocal[v]
            const index = material === undefined ? 0 : SURFACE_MATERIAL_INDEX[material]
            remapped[i] = index
            if (index !== 0) {
                hasBlocks = true
                if (decodedShapes !== undefined && sanitizedShapes !== undefined) {
                    const s = decodedShapes[i]
                    if (s !== VOXEL_SHAPE_CUBE && isValidVoxelShapeCode(s)) {
                        sanitizedShapes[i] = s
                        hasShapes = true
                    }
                }
            }
        }
        if (!hasBlocks) continue
        const key = chunkKey(chunk.key[0], chunk.key[1], chunk.key[2])
        chunks.set(key, remapped)
        if (hasShapes && sanitizedShapes !== undefined) shapes.set(key, sanitizedShapes)
    }
    return {chunks, shapes}
}

/**
 * 把存档数据解码回体素网格：非法 / 长度不符的 chunk 安全跳过，未知材质回退为空。
 */
export const decodeWorldChunks = (palette: SurfaceMaterialId[], saved: BuildingChunkSaveData[]): ChunkStore =>
    decodeWorldChunksWithShapes(palette, saved).chunks
