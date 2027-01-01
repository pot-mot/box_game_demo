import {MATERIAL_INDEX_TO_ID, SURFACE_MATERIAL_IDS} from '../../../render/materials/ids.ts'
import {CORNER_SHADE, CHUNK_SIZE, VOXEL_SIZE} from '../constants.ts'
import {decodeVoxelShape, isOpaqueCubeShape, VOXEL_SHAPE_CUBE, type VoxelShapeCode} from '../grid/block_shape.ts'
import {chunkKey, getBlock, getBlockShape, type ChunkStore, type ShapeStore} from '../grid/block_world.ts'

/** 一个材质分组在索引缓冲中的区间（供 `BufferGeometry.addGroup`） */
export interface ChunkMeshGroup {
    start: number
    count: number
    materialIndex: number
}

/** 一个 chunk 的网格几何数据（局部坐标；UV 以「格」为单位，配合 RepeatWrapping 平铺） */
export interface ChunkMeshData {
    positions: number[]
    normals: number[]
    uvs: number[]
    colors: number[]
    indices: number[]
    groups: ChunkMeshGroup[]
}

interface Bucket {
    positions: number[]
    normals: number[]
    uvs: number[]
    colors: number[]
    indices: number[]
}

const createBucket = (): Bucket => ({positions: [], normals: [], uvs: [], colors: [], indices: []})

const rotatePointY = (x: number, y: number, z: number, dirQuarter: number): readonly [number, number, number] => {
    const ox = x - 0.5
    const oz = z - 0.5
    if (dirQuarter === 1) return [0.5 - oz, y, 0.5 + ox]
    if (dirQuarter === 2) return [0.5 - ox, y, 0.5 - oz]
    if (dirQuarter === 3) return [0.5 + oz, y, 0.5 - ox]
    return [x, y, z]
}

const rotateVecY = (x: number, y: number, z: number, dirQuarter: number): readonly [number, number, number] => {
    if (dirQuarter === 1) return [-z, y, x]
    if (dirQuarter === 2) return [-x, y, -z]
    if (dirQuarter === 3) return [z, y, -x]
    return [x, y, z]
}

/** 向 bucket 写入一个三角形（顶点按从外侧看逆时针传入） */
const pushTri = (
    bucket: Bucket,
    ox: number, oy: number, oz: number,
    cellWorldSize: number,
    dirQuarter: number,
    p0: readonly [number, number, number],
    p1: readonly [number, number, number],
    p2: readonly [number, number, number],
    uv0: readonly [number, number],
    uv1: readonly [number, number],
    uv2: readonly [number, number],
    n: readonly [number, number, number],
    shadeCorners: boolean,
): void => {
    const base = bucket.positions.length / 3
    const [nx, ny, nz] = rotateVecY(n[0], n[1], n[2], dirQuarter)
    const verts: ReadonlyArray<readonly [readonly [number, number, number], readonly [number, number]]> = [
        [p0, uv0],
        [p1, uv1],
        [p2, uv2],
    ]
    for (const [p, uv] of verts) {
        const [rx, ry, rz] = rotatePointY(p[0], p[1], p[2], dirQuarter)
        bucket.positions.push((ox + rx) * cellWorldSize, (oy + ry) * cellWorldSize, (oz + rz) * cellWorldSize)
        bucket.normals.push(nx, ny, nz)
        bucket.uvs.push(uv[0], uv[1])
        if (shadeCorners) bucket.colors.push(1, 1, 1)
    }
    bucket.indices.push(base, base + 1, base + 2)
}

/** 向 bucket 写入一个四边形（顶点按从外侧看逆时针传入） */
const pushQuad = (
    bucket: Bucket,
    ox: number, oy: number, oz: number,
    cellWorldSize: number,
    dirQuarter: number,
    p0: readonly [number, number, number],
    p1: readonly [number, number, number],
    p2: readonly [number, number, number],
    p3: readonly [number, number, number],
    uv0: readonly [number, number],
    uv1: readonly [number, number],
    uv2: readonly [number, number],
    uv3: readonly [number, number],
    n: readonly [number, number, number],
    shadeCorners: boolean,
): void => {
    const base = bucket.positions.length / 3
    const [nx, ny, nz] = rotateVecY(n[0], n[1], n[2], dirQuarter)
    const verts: ReadonlyArray<readonly [readonly [number, number, number], readonly [number, number]]> = [
        [p0, uv0],
        [p1, uv1],
        [p2, uv2],
        [p3, uv3],
    ]
    for (const [p, uv] of verts) {
        const [rx, ry, rz] = rotatePointY(p[0], p[1], p[2], dirQuarter)
        bucket.positions.push((ox + rx) * cellWorldSize, (oy + ry) * cellWorldSize, (oz + rz) * cellWorldSize)
        bucket.normals.push(nx, ny, nz)
        bucket.uvs.push(uv[0], uv[1])
        if (shadeCorners) bucket.colors.push(1, 1, 1)
    }
    bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

const INV_SQRT2 = Math.SQRT1_2
const SLOPE_1_2_NX = -1 / Math.sqrt(5)
const SLOPE_1_2_NY = 2 / Math.sqrt(5)

const emitBox = (
    bucket: Bucket,
    ox: number, oy: number, oz: number,
    cellWorldSize: number,
    shadeCorners: boolean,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    isOpaque: (x: number, y: number, z: number) => boolean,
    lx: number, ly: number, lz: number,
): void => {
    const du = x1 - x0
    const dv = z1 - z0
    const dh = y1 - y0
    /* +Y */
    if (!(y1 === 1 && isOpaque(lx, ly + 1, lz))) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, 0,
            [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0],
            [0, 0], [du, 0], [du, dv], [0, dv], [0, 1, 0], shadeCorners)
    }
    /* -Y */
    if (!(y0 === 0 && isOpaque(lx, ly - 1, lz))) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, 0,
            [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
            [0, 0], [du, 0], [du, dv], [0, dv], [0, -1, 0], shadeCorners)
    }
    /* +X */
    if (!(x1 === 1 && isOpaque(lx + 1, ly, lz))) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, 0,
            [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1],
            [0, 0], [dv, 0], [dv, dh], [0, dh], [1, 0, 0], shadeCorners)
    }
    /* -X */
    if (!(x0 === 0 && isOpaque(lx - 1, ly, lz))) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, 0,
            [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0],
            [0, 0], [dv, 0], [dv, dh], [0, dh], [-1, 0, 0], shadeCorners)
    }
    /* +Z */
    if (!(z1 === 1 && isOpaque(lx, ly, lz + 1))) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, 0,
            [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
            [0, 0], [du, 0], [du, dh], [0, dh], [0, 0, 1], shadeCorners)
    }
    /* -Z */
    if (!(z0 === 0 && isOpaque(lx, ly, lz - 1))) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, 0,
            [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0],
            [0, 0], [du, 0], [du, dh], [0, dh], [0, 0, -1], shadeCorners)
    }
}

const emitShapedVoxel = (
    bucket: Bucket,
    origin: readonly [number, number, number],
    lx: number, ly: number, lz: number,
    shape: VoxelShapeCode,
    cellWorldSize: number,
    shadeCorners: boolean,
    isOpaque: (x: number, y: number, z: number) => boolean,
    sample: (x: number, y: number, z: number) => number,
    sampleShape: (x: number, y: number, z: number) => VoxelShapeCode,
): void => {
    const ox = origin[0] + lx
    const oy = origin[1] + ly
    const oz = origin[2] + lz
    const {kind, dirQuarter} = decodeVoxelShape(shape)

    if (kind === 'slab_bottom') {
        emitBox(bucket, ox, oy, oz, cellWorldSize, shadeCorners, 0, 0, 0, 1, 0.5, 1, isOpaque, lx, ly, lz)
        return
    }
    if (kind === 'slab_top') {
        emitBox(bucket, ox, oy, oz, cellWorldSize, shadeCorners, 0, 0.5, 0, 1, 1, 1, isOpaque, lx, ly, lz)
        return
    }

    const neighborOpaqueLocal = (dx: number, dy: number, dz: number): boolean => {
        const [rx, ry, rz] = rotateVecY(dx, dy, dz, dirQuarter)
        return isOpaque(lx + rx, ly + ry, lz + rz)
    }
    const neighborShapeLocal = (dx: number, dy: number, dz: number): VoxelShapeCode => {
        const [rx, ry, rz] = rotateVecY(dx, dy, dz, dirQuarter)
        const nx = lx + rx
        const ny = ly + ry
        const nz = lz + rz
        if (sample(nx, ny, nz) === 0) return VOXEL_SHAPE_CUBE
        return sampleShape(nx, ny, nz)
    }

    if (kind === 'slope_1_1') {
        /* 顶斜面 (0,0)->(1,1) 沿 +X 上升，外法线 (-1/√2, 1/√2, 0) */
        pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
            [0, 0, 0], [0, 0, 1], [1, 1, 1], [1, 1, 0],
            [0, 0], [1, 0], [1, 1], [0, 1], [-INV_SQRT2, INV_SQRT2, 0], shadeCorners)
        if (!neighborOpaqueLocal(0, -1, 0)) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
                [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], shadeCorners)
        }
        if (!neighborOpaqueLocal(1, 0, 0)) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1],
                [0, 0], [1, 0], [1, 1], [0, 1], [1, 0, 0], shadeCorners)
        }
        if (!neighborOpaqueLocal(0, 0, -1)) {
            pushTri(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 0], [1, 1, 0], [1, 0, 0],
                [0, 0], [1, 1], [1, 0], [0, 0, -1], shadeCorners)
        }
        if (!neighborOpaqueLocal(0, 0, 1)) {
            pushTri(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 1], [1, 0, 1], [1, 1, 1],
                [0, 0], [1, 0], [1, 1], [0, 0, 1], shadeCorners)
        }
        return
    }

    if (kind === 'slope_1_2_low') {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
            [0, 0, 0], [0, 0, 1], [1, 0.5, 1], [1, 0.5, 0],
            [0, 0], [1, 0], [1, 1], [0, 1], [SLOPE_1_2_NX, SLOPE_1_2_NY, 0], shadeCorners)
        if (!neighborOpaqueLocal(0, -1, 0)) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
                [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], shadeCorners)
        }
        const nextDecoded = decodeVoxelShape(neighborShapeLocal(1, 0, 0))
        const joinedHigh = nextDecoded.kind === 'slope_1_2_high' && nextDecoded.dirQuarter === dirQuarter
        if (!neighborOpaqueLocal(1, 0, 0) && !joinedHigh) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [1, 0, 1], [1, 0, 0], [1, 0.5, 0], [1, 0.5, 1],
                [0, 0], [1, 0], [1, 0.5], [0, 0.5], [1, 0, 0], shadeCorners)
        }
        if (!neighborOpaqueLocal(0, 0, -1)) {
            pushTri(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 0], [1, 0.5, 0], [1, 0, 0],
                [0, 0], [1, 0.5], [1, 0], [0, 0, -1], shadeCorners)
        }
        if (!neighborOpaqueLocal(0, 0, 1)) {
            pushTri(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 1], [1, 0, 1], [1, 0.5, 1],
                [0, 0], [1, 0], [1, 0.5], [0, 0, 1], shadeCorners)
        }
        return
    }

    if (kind === 'slope_1_2_high') {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
            [0, 0.5, 0], [0, 0.5, 1], [1, 1, 1], [1, 1, 0],
            [0, 0], [1, 0], [1, 1], [0, 1], [SLOPE_1_2_NX, SLOPE_1_2_NY, 0], shadeCorners)
        if (!neighborOpaqueLocal(0, -1, 0)) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
                [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], shadeCorners)
        }
        const prevDecoded = decodeVoxelShape(neighborShapeLocal(-1, 0, 0))
        const joinedLow = prevDecoded.kind === 'slope_1_2_low' && prevDecoded.dirQuarter === dirQuarter
        if (!neighborOpaqueLocal(-1, 0, 0) && !joinedLow) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 0], [0, 0, 1], [0, 0.5, 1], [0, 0.5, 0],
                [0, 0], [1, 0], [1, 0.5], [0, 0.5], [-1, 0, 0], shadeCorners)
        }
        if (!neighborOpaqueLocal(1, 0, 0)) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1],
                [0, 0], [1, 0], [1, 1], [0, 1], [1, 0, 0], shadeCorners)
        }
        if (!neighborOpaqueLocal(0, 0, -1)) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 0], [0, 0.5, 0], [1, 1, 0], [1, 0, 0],
                [0, 0], [0, 0.5], [1, 1], [1, 0], [0, 0, -1], shadeCorners)
        }
        if (!neighborOpaqueLocal(0, 0, 1)) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 0.5, 1],
                [0, 0], [1, 0], [1, 1], [0, 0.5], [0, 0, 1], shadeCorners)
        }
        return
    }

    /* stair_half (2 级) 与 stair_quarter (4 级) */
    const steps = kind === 'stair_quarter' ? 4 : 2
    const inv = 1 / steps
    const hideBottom = neighborOpaqueLocal(0, -1, 0)
    const hideBack = neighborOpaqueLocal(1, 0, 0)
    const hideSideNegZ = neighborOpaqueLocal(0, 0, -1)
    const hideSidePosZ = neighborOpaqueLocal(0, 0, 1)
    if (!hideBottom) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
            [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
            [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], shadeCorners)
    }
    if (!hideBack) {
        pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
            [1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1],
            [0, 0], [1, 0], [1, 1], [0, 1], [1, 0, 0], shadeCorners)
    }
    for (let k = 0; k < steps; k++) {
        const x0 = k * inv
        const x1 = (k + 1) * inv
        const y0 = k * inv
        const y1 = (k + 1) * inv
        /* 踏面 */
        pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
            [x0, y1, 1], [x1, y1, 1], [x1, y1, 0], [x0, y1, 0],
            [0, 0], [inv, 0], [inv, 1], [0, 1], [0, 1, 0], shadeCorners)
        /* 踢面 */
        if (!(k === 0 && neighborOpaqueLocal(-1, 0, 0))) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [x0, y0, 0], [x0, y0, 1], [x0, y1, 1], [x0, y1, 0],
                [0, 0], [1, 0], [1, inv], [0, inv], [-1, 0, 0], shadeCorners)
        }
        /* 两侧剖面矩形 */
        if (!hideSideNegZ) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [x0, 0, 0], [x0, y1, 0], [x1, y1, 0], [x1, 0, 0],
                [x0, 0], [x0, y1], [x1, y1], [x1, 0], [0, 0, -1], shadeCorners)
        }
        if (!hideSidePosZ) {
            pushQuad(bucket, ox, oy, oz, cellWorldSize, dirQuarter,
                [x0, 0, 1], [x1, 0, 1], [x1, y1, 1], [x0, y1, 1],
                [x0, 0], [x1, 0], [x1, y1], [x0, y1], [0, 0, 1], shadeCorners)
        }
    }
}

/**
 * 通用贪心网格构建：把 `cells³` 的网格中「材质非空且邻居不为不透明立方体」的面贪心合并为四边形，
 * 并可选地在第二阶段追加非立方体形态（半砖 / 斜坡 / 台阶）。
 */
const greedyMesh = (
    origin: readonly [number, number, number],
    cells: number,
    sample: (x: number, y: number, z: number) => number,
    sampleShape: (x: number, y: number, z: number) => VoxelShapeCode,
    hasShapedInChunk: boolean,
    cellWorldSize: number,
    uvScale: number,
    shadeCorners = false,
): ChunkMeshData | undefined => {
    const buckets = new Map<number, Bucket>()
    const bucketFor = (materialIndex: number): Bucket => {
        let bucket = buckets.get(materialIndex)
        if (bucket === undefined) {
            bucket = createBucket()
            buckets.set(materialIndex, bucket)
        }
        return bucket
    }

    const isOpaqueCube = (x: number, y: number, z: number): boolean =>
        sample(x, y, z) !== 0 && isOpaqueCubeShape(sampleShape(x, y, z))

    const coord = [0, 0, 0]
    const corner = [0, 0, 0]
    const normal = [0, 0, 0]
    const mask = new Int16Array(cells * cells)

    // 低四位依次表示面外一层的 -u、+u、-v、+v 遮挡，只有相同遮挡的面才合并。
    const edgeMask = (u: number, v: number): number => {
        let result = 0
        for (const axis of [u, v]) {
            const at = coord[axis]
            const bit = axis === u ? 1 : 4
            coord[axis] = at - 1
            if (isOpaqueCube(coord[0], coord[1], coord[2])) result |= bit
            coord[axis] = at + 1
            if (isOpaqueCube(coord[0], coord[1], coord[2])) result |= bit << 1
            coord[axis] = at
        }
        return result
    }

    const emitQuad = (
        d: number, u: number, v: number, sign: number,
        encoded: number, slice: number,
        u0: number, u1: number, v0: number, v1: number,
    ): void => {
        const bucket = bucketFor((encoded >> 4) - 1)
        const edges = encoded & 15
        const plane = sign > 0 ? slice + 1 : slice
        const width = (u1 - u0) * uvScale
        const height = (v1 - v0) * uvScale
        const base = bucket.positions.length / 3
        /* 逆时针（从外侧看），UV 以格为单位展开 */
        const corners = sign > 0
            ? [[u0, v0, 0, 0], [u1, v0, width, 0], [u1, v1, width, height], [u0, v1, 0, height]]
            : [[u0, v0, 0, 0], [u0, v1, 0, height], [u1, v1, width, height], [u1, v0, width, 0]]
        for (const [uc, vc, tu, tv] of corners) {
            corner[d] = plane
            corner[u] = uc
            corner[v] = vc
            bucket.positions.push(
                (origin[0] + corner[0]) * cellWorldSize,
                (origin[1] + corner[1]) * cellWorldSize,
                (origin[2] + corner[2]) * cellWorldSize,
            )
            normal[0] = 0
            normal[1] = 0
            normal[2] = 0
            normal[d] = sign
            bucket.normals.push(normal[0], normal[1], normal[2])
            bucket.uvs.push(tu, tv)
            if (shadeCorners) {
                const blockedU = (edges & (uc === u0 ? 1 : 2)) !== 0
                const blockedV = (edges & (vc === v0 ? 4 : 8)) !== 0
                const light = 1 - CORNER_SHADE * (Number(blockedU) + Number(blockedV))
                bucket.colors.push(light, light, light)
            }
        }
        bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }

    for (let d = 0; d < 3; d++) {
        const u = (d + 1) % 3
        const v = (d + 2) % 3
        for (const sign of [1, -1]) {
            for (let slice = 0; slice < cells; slice++) {
                mask.fill(0)
                let any = false
                for (let ui = 0; ui < cells; ui++) {
                    for (let vi = 0; vi < cells; vi++) {
                        coord[d] = slice
                        coord[u] = ui
                        coord[v] = vi
                        const material = sample(coord[0], coord[1], coord[2])
                        if (material === 0) continue
                        if (!isOpaqueCubeShape(sampleShape(coord[0], coord[1], coord[2]))) continue
                        coord[d] = slice + sign
                        if (isOpaqueCube(coord[0], coord[1], coord[2])) continue
                        mask[ui * cells + vi] = (material << 4) | (shadeCorners ? edgeMask(u, v) : 0)
                        any = true
                    }
                }
                if (!any) continue

                for (let ui = 0; ui < cells; ui++) {
                    for (let vi = 0; vi < cells;) {
                        const material = mask[ui * cells + vi]
                        if (material === 0) {
                            vi++
                            continue
                        }
                        let width = 1
                        while (vi + width < cells && mask[ui * cells + vi + width] === material) width++
                        let height = 1
                        grow: while (ui + height < cells) {
                            for (let k = 0; k < width; k++) {
                                if (mask[(ui + height) * cells + vi + k] !== material) break grow
                            }
                            height++
                        }
                        for (let a = 0; a < height; a++) {
                            for (let b = 0; b < width; b++) mask[(ui + a) * cells + vi + b] = 0
                        }
                        emitQuad(d, u, v, sign, material, slice, ui, ui + height, vi, vi + width)
                        vi += width
                    }
                }
            }
        }
    }

    if (hasShapedInChunk) {
        for (let lx = 0; lx < cells; lx++) {
            for (let ly = 0; ly < cells; ly++) {
                for (let lz = 0; lz < cells; lz++) {
                    const material = sample(lx, ly, lz)
                    if (material === 0) continue
                    const shape = sampleShape(lx, ly, lz)
                    if (isOpaqueCubeShape(shape)) continue
                    emitShapedVoxel(
                        bucketFor(material - 1),
                        origin,
                        lx, ly, lz,
                        shape,
                        cellWorldSize,
                        shadeCorners,
                        isOpaqueCube,
                        sample,
                        sampleShape,
                    )
                }
            }
        }
    }

    const positions: number[] = []
    const normals: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    const indices: number[] = []
    const groups: ChunkMeshGroup[] = []
    for (let materialIndex = 0; materialIndex < SURFACE_MATERIAL_IDS.length; materialIndex++) {
        const bucket = buckets.get(materialIndex)
        if (bucket === undefined || bucket.indices.length === 0) continue
        const vertexOffset = positions.length / 3
        positions.push(...bucket.positions)
        normals.push(...bucket.normals)
        uvs.push(...bucket.uvs)
        colors.push(...bucket.colors)
        groups.push({start: indices.length, count: bucket.indices.length, materialIndex})
        for (const index of bucket.indices) indices.push(index + vertexOffset)
    }

    if (indices.length === 0) return undefined
    return {positions, normals, uvs, colors, indices, groups}
}

/** 全细节 chunk 网格（逐体素贪心合并 + 可选非立方体形态发射） */
export const buildChunkMeshData = (
    chunks: ChunkStore,
    cx: number,
    cy: number,
    cz: number,
    shadeCorners = false,
    shapes?: ShapeStore,
): ChunkMeshData | undefined => {
    const key = chunkKey(cx, cy, cz)
    if (chunks.get(key) === undefined) return undefined
    const hasShapedInChunk = shapes?.get(key) !== undefined
    return greedyMesh(
        [cx * CHUNK_SIZE, cy * CHUNK_SIZE, cz * CHUNK_SIZE],
        CHUNK_SIZE,
        (x, y, z) => {
            const material = getBlock(chunks, cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z)
            return MATERIAL_INDEX_TO_ID[material] === undefined ? 0 : material
        },
        shapes === undefined || shapes.size === 0
            ? () => VOXEL_SHAPE_CUBE
            : (x, y, z) => getBlockShape(shapes, cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z),
        hasShapedInChunk,
        VOXEL_SIZE,
        1,
        shadeCorners,
    )
}
