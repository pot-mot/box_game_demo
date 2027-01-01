import {describe, expect, it} from 'vitest'
import {SURFACE_MATERIAL_INDEX} from '../../../render/materials/ids.ts'
import {CHUNK_SIZE} from '../constants.ts'
import {encodeVoxelShape, VOXEL_SHAPE_KINDS} from '../grid/block_shape.ts'
import {setBlock, setBlockShape, type ChunkStore, type ShapeStore} from '../grid/block_world.ts'
import {buildChunkMeshData, type ChunkMeshData} from './chunk_mesher.ts'

const ROCK = SURFACE_MATERIAL_INDEX.rock
const BRICK = SURFACE_MATERIAL_INDEX.brick
const WOOD = SURFACE_MATERIAL_INDEX.wood

const emptyStore = (): ChunkStore => new Map<string, Uint8Array>()

const quadCount = (mesh: {indices: number[]}): number => mesh.indices.length / 6

describe('chunk_mesher 贪心合并与隐藏面剔除', () => {
    it('单个孤立方块发射 6 个面', () => {
        const chunks = emptyStore()
        setBlock(chunks, 0, 0, 0, ROCK)
        const mesh = buildChunkMeshData(chunks, 0, 0, 0)!
        expect(quadCount(mesh)).toBe(6)
        expect(mesh.groups.length).toBe(1)
        expect(mesh.groups[0].materialIndex).toBe(ROCK - 1)
    })

    it('相邻同材质方块合并侧面（10 → 6 个四边形）', () => {
        const chunks = emptyStore()
        setBlock(chunks, 0, 0, 0, ROCK)
        setBlock(chunks, 1, 0, 0, ROCK)
        const mesh = buildChunkMeshData(chunks, 0, 0, 0)!
        expect(quadCount(mesh)).toBe(6)
    })

    it('实心 3×3×3 每个外表面合并为 1 个四边形（共 6 个）', () => {
        const chunks = emptyStore()
        for (let x = 0; x < 3; x++) {
            for (let y = 0; y < 3; y++) {
                for (let z = 0; z < 3; z++) setBlock(chunks, x, y, z, ROCK)
            }
        }
        const mesh = buildChunkMeshData(chunks, 0, 0, 0)!
        expect(quadCount(mesh)).toBe(6)
        expect(mesh.groups.length).toBe(1)
    })

    it('不同材质不合并，按材质分组', () => {
        const chunks = emptyStore()
        setBlock(chunks, 0, 0, 0, BRICK)
        setBlock(chunks, 1, 0, 0, WOOD)
        const mesh = buildChunkMeshData(chunks, 0, 0, 0)!
        expect(mesh.groups.length).toBe(2)
        expect(mesh.groups.map(g => g.materialIndex).sort()).toEqual([BRICK - 1, WOOD - 1].sort())
    })

    it('跨 chunk 边界邻居为实心时剔除接缝面', () => {
        const chunks = emptyStore()
        setBlock(chunks, CHUNK_SIZE - 1, 0, 0, ROCK)
        setBlock(chunks, CHUNK_SIZE, 0, 0, ROCK)
        const mesh = buildChunkMeshData(chunks, 0, 0, 0)!
        expect(quadCount(mesh)).toBe(5)
    })

    it('合并后的 UV 以格数展开（保持每块纹理密度）', () => {
        const chunks = emptyStore()
        for (let x = 0; x < 3; x++) {
            for (let z = 0; z < 3; z++) setBlock(chunks, x, 0, z, ROCK)
        }
        const mesh = buildChunkMeshData(chunks, 0, 0, 0)!
        expect(Math.max(...mesh.uvs)).toBe(3)
    })

    it('非零 chunk 坐标的网格顶点带世界偏移', () => {
        const chunks = emptyStore()
        setBlock(chunks, CHUNK_SIZE, 0, 0, ROCK)
        const mesh = buildChunkMeshData(chunks, 1, 0, 0)!
        const xs = mesh.positions.filter((_, i) => i % 3 === 0)
        expect(Math.min(...xs)).toBe(CHUNK_SIZE)
        expect(Math.max(...xs)).toBe(CHUNK_SIZE + 1)
    })

    it('空 chunk 返回 undefined', () => {
        expect(buildChunkMeshData(emptyStore(), 0, 0, 0)).toBeUndefined()
    })
})

it('凹角只压暗相邻边，跨块遮蔽不修改物理网格', () => {
    const chunks = emptyStore()
    const x = CHUNK_SIZE - 1
    setBlock(chunks, x, 0, 0, ROCK)
    setBlock(chunks, x + 1, 1, 0, ROCK)
    const mesh = buildChunkMeshData(chunks, 0, 0, 0, true)!
    expect(mesh.colors.length).toBe(mesh.positions.length)
    expect(Math.min(...mesh.colors)).toBeLessThan(1)
    expect(Math.max(...mesh.colors)).toBe(1)
    expect(buildChunkMeshData(chunks, 0, 0, 0)!.colors).toHaveLength(0)
    setBlock(chunks, x + 1, 1, 0, 0)
    expect(buildChunkMeshData(chunks, 0, 0, 0, true)!.colors.every(c => c === 1)).toBe(true)
})

const assertOutwardWinding = (mesh: ChunkMeshData, label: string): void => {
    for (let i = 0; i < mesh.indices.length; i += 3) {
        const a = mesh.indices[i] * 3
        const b = mesh.indices[i + 1] * 3
        const c = mesh.indices[i + 2] * 3
        const e1x = mesh.positions[b] - mesh.positions[a]
        const e1y = mesh.positions[b + 1] - mesh.positions[a + 1]
        const e1z = mesh.positions[b + 2] - mesh.positions[a + 2]
        const e2x = mesh.positions[c] - mesh.positions[a]
        const e2y = mesh.positions[c + 1] - mesh.positions[a + 1]
        const e2z = mesh.positions[c + 2] - mesh.positions[a + 2]
        const cx = e1y * e2z - e1z * e2y
        const cy = e1z * e2x - e1x * e2z
        const cz = e1x * e2y - e1y * e2x
        const dot = cx * mesh.normals[a] + cy * mesh.normals[a + 1] + cz * mesh.normals[a + 2]
        expect(dot, `${label} tri ${i / 3} winding`).toBeGreaterThan(0)
    }
}

describe('chunk_mesher 非立方体形态', () => {
    it('全部 7 种非立方体形态生成外法线一致的网格并对齐顶点色', () => {
        for (const kind of VOXEL_SHAPE_KINDS) {
            if (kind === 'cube') continue
            for (let dir = 0; dir < 4; dir++) {
                const chunks = emptyStore()
                const shapes: ShapeStore = new Map()
                setBlock(chunks, 2, 2, 2, ROCK)
                setBlockShape(shapes, 2, 2, 2, encodeVoxelShape(kind, dir))
                const mesh = buildChunkMeshData(chunks, 0, 0, 0, true, shapes)!
                expect(mesh.indices.length).toBeGreaterThan(0)
                expect(mesh.colors.length).toBe(mesh.positions.length)
                assertOutwardWinding(mesh, `${kind}@${dir}`)
            }
        }
    })

    it('立方体紧邻非立方体时不错误剔除相邻面', () => {
        const chunks = emptyStore()
        const shapes: ShapeStore = new Map()
        setBlock(chunks, 0, 0, 0, ROCK)
        setBlock(chunks, 1, 0, 0, BRICK)
        setBlockShape(shapes, 1, 0, 0, encodeVoxelShape('slope_1_1', 0))
        const mesh = buildChunkMeshData(chunks, 0, 0, 0, false, shapes)!
        const rockGroup = mesh.groups.find(g => g.materialIndex === ROCK - 1)!
        /* 立方体 6 面完整保留（每面 2 三角形 = 6 索引） */
        expect(rockGroup.count / 6).toBe(6)
    })

    it('跨 chunk 边界的斜坡邻接实心立方体正确剔除贴合背面', () => {
        const chunks = emptyStore()
        const shapes: ShapeStore = new Map()
        setBlock(chunks, CHUNK_SIZE - 1, 0, 0, BRICK)
        setBlockShape(shapes, CHUNK_SIZE - 1, 0, 0, encodeVoxelShape('slope_1_1', 0))
        const openMesh = buildChunkMeshData(chunks, 0, 0, 0, false, shapes)!
        setBlock(chunks, CHUNK_SIZE, 0, 0, ROCK)
        const culledMesh = buildChunkMeshData(chunks, 0, 0, 0, false, shapes)!
        expect(culledMesh.indices.length).toBeLessThan(openMesh.indices.length)
    })
})
