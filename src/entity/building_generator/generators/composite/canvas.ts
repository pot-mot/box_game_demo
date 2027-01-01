import {slopeFootprint, type SlopeRunRatio} from '../../../common/types/slope.ts'
import {
    encodeVoxelShape,
    isSlopeShapeCode,
    VOXEL_SHAPE_CUBE,
    VOXEL_SHAPE_SLAB_BOTTOM,
    type VoxelShapeCode,
} from '../../grid/block_shape.ts'
import {MATERIAL_INDEX_TO_ID, SURFACE_MATERIAL_INDEX, type SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BlockWriter} from '../structures.ts'
import type {PlacedElevatorSpec, PlacedLadderSpec, PlacedSlopeSpec, SocketDir, Vec3Tuple} from './types.ts'

/**
 * 风格无关的通用 3D 复合体素建筑画布：
 * 承载结构方块、斜面块占用、梯井保护掩码与升降梯垂直连边，
 * 供史东薇尔城及未来任意复合体素建筑生成器共用。
 */
export interface VoxelCanvas {
    readonly sizeX: number
    readonly sizeY: number
    readonly sizeZ: number
    readonly data: Uint8Array
    readonly slopes: PlacedSlopeSpec[]
    readonly ladders: PlacedLadderSpec[]
    readonly elevators: PlacedElevatorSpec[]
    readonly inBounds: (x: number, y: number, z: number) => boolean
    readonly get: (x: number, y: number, z: number) => number
    readonly getShape: (x: number, y: number, z: number) => VoxelShapeCode
    readonly isSolid: (x: number, y: number, z: number) => boolean
    readonly isSlopeOccupied: (x: number, y: number, z: number) => boolean
    readonly set: (x: number, y: number, z: number, material: SurfaceMaterialId, shape?: VoxelShapeCode) => void
    readonly clear: (x: number, y: number, z: number) => void
    readonly fillBox: (
        x0: number, y0: number, z0: number,
        x1: number, y1: number, z1: number,
        material: SurfaceMaterialId,
    ) => void
    readonly clearBox: (
        x0: number, y0: number, z0: number,
        x1: number, y1: number, z1: number,
    ) => void
    readonly offsetWriter: (ox: number, oy: number, oz: number) => BlockWriter
    readonly isWalkableStand: (x: number, y: number, z: number) => boolean
    readonly protectLanding: (x: number, y: number, z: number, halfRadius?: number) => void
    readonly ensureWalkablePad: (
        cx: number, y: number, cz: number,
        halfRadius: number,
        floorMat: SurfaceMaterialId,
        supportPiers?: boolean,
    ) => void
    readonly placeSlopeRamp: (
        id: string,
        bx: number, by: number, bz: number,
        size: number,
        riseDir: SocketDir,
        material: SurfaceMaterialId,
        landingMat?: SurfaceMaterialId,
        runRatio?: SlopeRunRatio,
        width?: number,
        meta?: {readonly edgeId?: string; readonly fromNodeId?: string; readonly toNodeId?: string; readonly ownerNodeId?: string},
    ) => PlacedSlopeSpec | undefined
    readonly placeLadder: (
        id: string,
        x: number,
        z: number,
        bottomY: number,
        topY: number,
        facingDir: SocketDir,
        initiallyDeployed: boolean,
        ownerNodeId?: string,
    ) => PlacedLadderSpec | undefined
    readonly placeElevator: (
        id: string,
        x: number,
        z: number,
        bottomY: number,
        topY: number,
        channel: string,
        ownerNodeId?: string,
    ) => PlacedElevatorSpec | undefined
    readonly flushToWriter: (writer: BlockWriter) => void
    readonly flushRegionToWriter: (
        writer: BlockWriter,
        x0: number,
        z0: number,
        regionW: number,
        regionD: number,
    ) => void
}

export const createVoxelCanvas = (sizeX: number, sizeY: number, sizeZ: number): VoxelCanvas => {
    const total = sizeX * sizeY * sizeZ
    const data = new Uint8Array(total)
    let shapeData: Uint8Array | undefined
    const slopeMask = new Uint8Array(total)
    const ladderShaftMask = new Uint8Array(total)
    const landingMask = new Uint8Array(total)
    const slopes: PlacedSlopeSpec[] = []
    const ladders: PlacedLadderSpec[] = []
    const elevators: PlacedElevatorSpec[] = []

    const inBounds = (x: number, y: number, z: number): boolean =>
        x >= 0 && x < sizeX && y >= 0 && y < sizeY && z >= 0 && z < sizeZ

    const idx = (x: number, y: number, z: number): number =>
        (x * sizeY + y) * sizeZ + z

    const get = (x: number, y: number, z: number): number => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return 0
        return data[idx(ix, iy, iz)]
    }

    const getShape = (x: number, y: number, z: number): VoxelShapeCode => {
        if (shapeData === undefined) return VOXEL_SHAPE_CUBE
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return VOXEL_SHAPE_CUBE
        return shapeData[idx(ix, iy, iz)]
    }

    const isSolid = (x: number, y: number, z: number): boolean => get(x, y, z) !== 0

    const isSlopeOccupied = (x: number, y: number, z: number): boolean => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return false
        return slopeMask[idx(ix, iy, iz)] !== 0
    }

    const set = (x: number, y: number, z: number, material: SurfaceMaterialId, shape: VoxelShapeCode = VOXEL_SHAPE_CUBE): void => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return
        const i = idx(ix, iy, iz)
        if (slopeMask[i] !== 0 || ladderShaftMask[i] !== 0) return
        data[i] = SURFACE_MATERIAL_INDEX[material]
        if (shape !== VOXEL_SHAPE_CUBE) {
            shapeData ??= new Uint8Array(total)
            shapeData[i] = shape
        } else if (shapeData !== undefined) {
            shapeData[i] = VOXEL_SHAPE_CUBE
        }
    }

    const clear = (x: number, y: number, z: number): void => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return
        const i = idx(ix, iy, iz)
        data[i] = 0
        if (shapeData !== undefined) shapeData[i] = VOXEL_SHAPE_CUBE
    }

    const fillBox = (
        x0: number, y0: number, z0: number,
        x1: number, y1: number, z1: number,
        material: SurfaceMaterialId,
    ): void => {
        const minX = Math.max(0, Math.floor(Math.min(x0, x1)))
        const maxX = Math.min(sizeX - 1, Math.floor(Math.max(x0, x1)))
        const minY = Math.max(0, Math.floor(Math.min(y0, y1)))
        const maxY = Math.min(sizeY - 1, Math.floor(Math.max(y0, y1)))
        const minZ = Math.max(0, Math.floor(Math.min(z0, z1)))
        const maxZ = Math.min(sizeZ - 1, Math.floor(Math.max(z0, z1)))
        const matIdx = SURFACE_MATERIAL_INDEX[material]
        for (let x = minX; x <= maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
                for (let z = minZ; z <= maxZ; z++) {
                    const i = idx(x, y, z)
                    if (slopeMask[i] === 0 && ladderShaftMask[i] === 0) {
                        data[i] = matIdx
                        if (shapeData !== undefined) shapeData[i] = VOXEL_SHAPE_CUBE
                    }
                }
            }
        }
    }

    const clearBox = (
        x0: number, y0: number, z0: number,
        x1: number, y1: number, z1: number,
    ): void => {
        const minX = Math.max(0, Math.floor(Math.min(x0, x1)))
        const maxX = Math.min(sizeX - 1, Math.floor(Math.max(x0, x1)))
        const minY = Math.max(0, Math.floor(Math.min(y0, y1)))
        const maxY = Math.min(sizeY - 1, Math.floor(Math.max(y0, y1)))
        const minZ = Math.max(0, Math.floor(Math.min(z0, z1)))
        const maxZ = Math.min(sizeZ - 1, Math.floor(Math.max(z0, z1)))
        for (let x = minX; x <= maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
                for (let z = minZ; z <= maxZ; z++) {
                    const i = idx(x, y, z)
                    data[i] = 0
                    if (shapeData !== undefined) shapeData[i] = VOXEL_SHAPE_CUBE
                }
            }
        }
    }

    const offsetWriter = (ox: number, oy: number, oz: number): BlockWriter => ({
        set: (x, y, z, mat, shape) => set(ox + x, oy + y, oz + z, mat, shape),
        clear: (x, y, z) => clear(ox + x, oy + y, oz + z),
    })

    const isWalkableStand = (x: number, y: number, z: number): boolean => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz) || iy <= 0 || iy + 2 >= sizeY) return false
        if (!isSolid(ix, iy - 1, iz)) return false
        /* 仅排除坡面体素，防止角色/宝箱/赐福直接落在倾斜坡面上 */
        if (isSlopeShapeCode(getShape(ix, iy - 1, iz))) return false
        if (isSolid(ix, iy, iz) || isSolid(ix, iy + 1, iz) || isSolid(ix, iy + 2, iz)) return false
        if (isSlopeOccupied(ix, iy, iz)) return false
        return true
    }

    const protectLanding = (x: number, y: number, z: number, halfRadius = 0): void => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        for (let dx = -halfRadius; dx <= halfRadius; dx++) {
            for (let dz = -halfRadius; dz <= halfRadius; dz++) {
                for (let yy = iy - 1; yy <= iy + 2; yy++) {
                    if (inBounds(ix + dx, yy, iz + dz)) landingMask[idx(ix + dx, yy, iz + dz)] = 1
                }
            }
        }
    }

    const ensureWalkablePad = (
        cx: number, y: number, cz: number,
        halfRadius: number,
        floorMat: SurfaceMaterialId,
        supportPiers = false,
    ): void => {
        const iy = Math.max(1, Math.min(sizeY - 4, Math.floor(y)))
        const icx = Math.floor(cx)
        const icz = Math.floor(cz)
        const topClear = Math.min(sizeY - 1, iy + 3)
        for (let dx = -halfRadius; dx <= halfRadius; dx++) {
            for (let dz = -halfRadius; dz <= halfRadius; dz++) {
                const x = icx + dx
                const z = icz + dz
                if (!inBounds(x, iy, z)) continue
                set(x, iy - 1, z, floorMat)
                /* 不挖空已标记 slopeMask 的体素斜坡自身几何 */
                for (let cy = iy; cy <= topClear; cy++) {
                    const ci = idx(x, cy, z)
                    if (slopeMask[ci] !== 0) continue
                    data[ci] = 0
                    if (shapeData !== undefined) shapeData[ci] = VOXEL_SHAPE_CUBE
                }
            }
        }
        if (supportPiers && inBounds(icx, iy - 2, icz)) {
            for (let yy = iy - 2; yy >= 0; yy--) {
                if (isSolid(icx, yy, icz) || isSlopeOccupied(icx, yy, icz)) break
                set(icx, yy, icz, 'dark_stone')
            }
        }
    }

    const placeSlopeRamp = (
        id: string,
        bx: number, by: number, bz: number,
        size: number,
        riseDir: SocketDir,
        material: SurfaceMaterialId,
        landingMat: SurfaceMaterialId = 'dark_stone',
        runRatio: SlopeRunRatio = 1,
        width = size,
        meta?: {readonly edgeId?: string; readonly fromNodeId?: string; readonly toNodeId?: string; readonly ownerNodeId?: string},
    ): PlacedSlopeSpec | undefined => {
        const n = Math.max(1, Math.min(10, Math.floor(size)))
        const axis: 'x' | 'z' = riseDir === '+x' || riseDir === '-x' ? 'x' : 'z'
        if (!Number.isInteger(width) || width < 1) return undefined
        const {spanX, spanZ} = slopeFootprint(n, axis, runRatio, width)
        const ix = Math.floor(bx)
        const iy = Math.floor(by)
        const iz = Math.floor(bz)
        if (iy <= 0 || iy + n + 3 >= sizeY) return undefined
        if (ix <= 0 || ix + spanX >= sizeX || iz <= 0 || iz + spanZ >= sizeZ) return undefined

        const clearTopY = Math.min(sizeY - 1, iy + n + 3)
        for (let x = ix; x < ix + spanX; x++) {
            for (let y = iy; y <= clearTopY; y++) {
                for (let z = iz; z < iz + spanZ; z++) {
                    const i = idx(x, y, z)
                    if (slopeMask[i] !== 0 || ladderShaftMask[i] !== 0 || landingMask[i] !== 0) return undefined
                }
            }
        }

        // 确保低端与高端衔接带至少有一条车道未被斜面/梯井掩码占用
        const isLandingCellClear = (lx: number, ly: number, lz: number): boolean => {
            if (!inBounds(lx, ly - 1, lz) || !inBounds(lx, ly + 2, lz)) return false
            for (let yy = ly - 1; yy <= ly + 2; yy++) {
                const i = idx(lx, yy, lz)
                if (slopeMask[i] !== 0 || ladderShaftMask[i] !== 0) return false
            }
            return true
        }
        const run = n * runRatio
        let hasClearLane = false
        for (let w = 0; w < width; w++) {
            const lowX = riseDir === '+x' ? ix - 1 : riseDir === '-x' ? ix + run : ix + w
            const lowZ = riseDir === '+z' ? iz - 1 : riseDir === '-z' ? iz + run : iz + w
            const highX = riseDir === '+x' ? ix + run : riseDir === '-x' ? ix - 1 : ix + w
            const highZ = riseDir === '+z' ? iz + run : riseDir === '-z' ? iz - 1 : iz + w
            if (isLandingCellClear(lowX, iy, lowZ) && isLandingCellClear(highX, iy + n, highZ)) {
                hasClearLane = true
                break
            }
        }
        if (!hasClearLane) return undefined

        clearBox(ix, iy, iz, ix + spanX - 1, clearTopY, iz + spanZ - 1)
        const dirQuarter = riseDir === '+x' ? 0 : riseDir === '+z' ? 1 : riseDir === '-x' ? 2 : 3
        const matIdx = SURFACE_MATERIAL_INDEX[material]
        const slope1Shape = encodeVoxelShape('slope_1_1', dirQuarter)
        const slopeLowShape = encodeVoxelShape('slope_1_2_low', dirQuarter)
        const slopeHighShape = encodeVoxelShape('slope_1_2_high', dirQuarter)
        /* 先直接写入体素坡面与底座，再标记 slopeMask 防止后续结构覆盖 */
        for (let k = 0; k < run; k++) {
            const stepY = Math.floor(k / runRatio)
            const sub = k % runRatio
            const surfaceY = iy + stepY
            const surfaceShape = runRatio === 1
                ? slope1Shape
                : runRatio === 2
                    ? (sub === 0 ? slopeLowShape : slopeHighShape)
                    : (sub === 0 ? slopeLowShape : sub === 1 ? VOXEL_SHAPE_SLAB_BOTTOM : slopeHighShape)
            for (let w = 0; w < width; w++) {
                const x = riseDir === '+x' ? ix + k : riseDir === '-x' ? ix + (run - 1 - k) : ix + w
                const z = riseDir === '+z' ? iz + k : riseDir === '-z' ? iz + (run - 1 - k) : iz + w
                for (let fillY = iy; fillY < surfaceY; fillY++) {
                    const fi = idx(x, fillY, z)
                    data[fi] = matIdx
                    if (shapeData !== undefined) shapeData[fi] = VOXEL_SHAPE_CUBE
                }
                const si = idx(x, surfaceY, z)
                data[si] = matIdx
                shapeData ??= new Uint8Array(total)
                shapeData[si] = surfaceShape
            }
        }
        for (let x = ix; x < ix + spanX; x++) {
            for (let y = iy; y <= clearTopY; y++) {
                for (let z = iz; z < iz + spanZ; z++) {
                    slopeMask[idx(x, y, z)] = 1
                }
            }
        }
        fillBox(ix, iy - 1, iz, ix + spanX - 1, iy - 1, iz + spanZ - 1, 'dark_stone')

        const yawQuarter: 0 | 2 = riseDir === '+x' || riseDir === '+z' ? 0 : 2
        const origin: Vec3Tuple = yawQuarter === 0 ? [ix, iy, iz] : [ix + spanX, iy, iz + spanZ]
        const midX = ix + Math.floor(spanX / 2)
        const midZ = iz + Math.floor(spanZ / 2)

        let lowStand: Vec3Tuple
        let highStand: Vec3Tuple
        if (riseDir === '+x') {
            lowStand = [ix - 1, iy, midZ]
            highStand = [ix + spanX, iy + n, midZ]
            for (let z = iz; z < iz + spanZ; z++) {
                ensureWalkablePad(ix - 1, iy, z, 0, landingMat, true)
                ensureWalkablePad(ix + spanX, iy + n, z, 0, landingMat, true)
            }
        } else if (riseDir === '-x') {
            lowStand = [ix + spanX, iy, midZ]
            highStand = [ix - 1, iy + n, midZ]
            for (let z = iz; z < iz + spanZ; z++) {
                ensureWalkablePad(ix + spanX, iy, z, 0, landingMat, true)
                ensureWalkablePad(ix - 1, iy + n, z, 0, landingMat, true)
            }
        } else if (riseDir === '+z') {
            lowStand = [midX, iy, iz - 1]
            highStand = [midX, iy + n, iz + spanZ]
            for (let x = ix; x < ix + spanX; x++) {
                ensureWalkablePad(x, iy, iz - 1, 0, landingMat, true)
                ensureWalkablePad(x, iy + n, iz + spanZ, 0, landingMat, true)
            }
        } else {
            lowStand = [midX, iy, iz + spanZ]
            highStand = [midX, iy + n, iz - 1]
            for (let x = ix; x < ix + spanX; x++) {
                ensureWalkablePad(x, iy, iz + spanZ, 0, landingMat, true)
                ensureWalkablePad(x, iy + n, iz - 1, 0, landingMat, true)
            }
        }

        // 标记低端与高端衔接带，防止后续放置的斜面/梯井/电梯井覆盖本斜面衔接台
        for (let w = 0; w < width; w++) {
            const lx = riseDir === '+x' ? ix - 1 : riseDir === '-x' ? ix + run : ix + w
            const lz = riseDir === '+z' ? iz - 1 : riseDir === '-z' ? iz + run : iz + w
            const hx = riseDir === '+x' ? ix + run : riseDir === '-x' ? ix - 1 : ix + w
            const hz = riseDir === '+z' ? iz + run : riseDir === '-z' ? iz - 1 : iz + w
            for (let yy = iy - 1; yy <= iy + 2; yy++) {
                if (inBounds(lx, yy, lz)) landingMask[idx(lx, yy, lz)] = 1
            }
            for (let yy = iy + n - 1; yy <= iy + n + 2; yy++) {
                if (inBounds(hx, yy, hz)) landingMask[idx(hx, yy, hz)] = 1
            }
        }

        const spec: PlacedSlopeSpec = {
            id,
            boxMin: [ix, iy, iz],
            size: n,
            width,
            runRatio,
            riseDir,
            axis,
            yawQuarter,
            origin,
            material,
            lowStand,
            highStand,
            ...(meta?.edgeId !== undefined ? {edgeId: meta.edgeId} : {}),
            ...(meta?.fromNodeId !== undefined ? {fromNodeId: meta.fromNodeId} : {}),
            ...(meta?.toNodeId !== undefined ? {toNodeId: meta.toNodeId} : {}),
            ...(meta?.ownerNodeId !== undefined ? {ownerNodeId: meta.ownerNodeId} : {}),
        }
        slopes.push(spec)
        return spec
    }

    const placeLadder = (
        id: string,
        x: number,
        z: number,
        bottomY: number,
        topY: number,
        facingDir: SocketDir,
        initiallyDeployed: boolean,
        ownerNodeId?: string,
    ): PlacedLadderSpec | undefined => {
        const ix = Math.floor(x)
        const iz = Math.floor(z)
        const by = Math.max(1, Math.floor(bottomY))
        const ty = Math.min(sizeY - 4, Math.floor(topY))
        if (ty - by < 2 || !inBounds(ix, by, iz) || !inBounds(ix, ty + 2, iz)) return undefined

        const [fx, fz] = facingDir === '+x' ? [1, 0] : facingDir === '-x' ? [-1, 0] : facingDir === '+z' ? [0, 1] : [0, -1]
        const backX = ix - fx
        const backZ = iz - fz
        const frontX = ix + fx
        const frontZ = iz + fz
        if (!inBounds(backX, ty, backZ) || !inBounds(frontX, by, frontZ)) return undefined
        if (isSlopeOccupied(ix, by, iz) || isSlopeOccupied(frontX, by, frontZ) || isSlopeOccupied(backX, ty, backZ)) return undefined
        const shaftTopY = Math.min(sizeY - 1, ty + 3)
        for (let y = by; y <= shaftTopY; y++) {
            if (landingMask[idx(ix, y, iz)] !== 0) return undefined
        }
        for (let y = by; y <= Math.min(sizeY - 1, by + 2); y++) {
            if (landingMask[idx(frontX, y, frontZ)] !== 0) return undefined
        }

        fillBox(backX, Math.max(0, by - 1), backZ, backX, ty - 1, backZ, 'dark_stone')
        clearBox(ix, by, iz, ix, shaftTopY, iz)
        for (let y = by; y <= shaftTopY; y++) {
            ladderShaftMask[idx(ix, y, iz)] = 1
        }
        clearBox(frontX, by, frontZ, frontX, shaftTopY, frontZ)
        ensureWalkablePad(frontX, by, frontZ, 1, 'dark_stone', true)
        ensureWalkablePad(backX, ty, backZ, 1, 'dark_stone', true)

        const yawQuarter = facingDir === '+z' ? 0 : facingDir === '+x' ? 1 : facingDir === '-z' ? 2 : 3
        const spec: PlacedLadderSpec = {
            id,
            x: ix,
            z: iz,
            bottomY: by,
            topY: ty,
            facingDir,
            yawQuarter,
            initiallyDeployed,
            bottomStand: [frontX, by, frontZ],
            topStand: [backX, ty, backZ],
            ...(ownerNodeId !== undefined ? {ownerNodeId} : {}),
        }
        ladders.push(spec)
        return spec
    }

    const placeElevator = (
        id: string,
        x: number,
        z: number,
        bottomY: number,
        topY: number,
        channel: string,
        ownerNodeId?: string,
    ): PlacedElevatorSpec | undefined => {
        const ix = Math.floor(x)
        const iz = Math.floor(z)
        const by = Math.max(1, Math.floor(bottomY))
        const ty = Math.min(sizeY - 4, Math.floor(topY))
        if (ty - by < 3) return undefined
        if (!inBounds(ix - 1, by, iz - 1) || !inBounds(ix + 1, ty + 2, iz + 1)) return undefined

        for (let sx = ix - 1; sx <= ix + 1; sx++) {
            for (let sz = iz - 1; sz <= iz + 1; sz++) {
                for (let sy = by; sy <= Math.min(sizeY - 1, ty + 3); sy++) {
                    const i = idx(sx, sy, sz)
                    if (slopeMask[i] !== 0 || landingMask[i] !== 0) return undefined
                }
            }
        }

        // 选取可站立进出侧（底端与顶端同侧，便于电梯轿厢无缝对接，避开斜面占用区）
        const exitCandidates: ReadonlyArray<readonly [number, number]> = [[0, 2], [0, -2], [2, 0], [-2, 0]]
        const chosen = exitCandidates.find(([dx, dz]) => {
            const ex = ix + dx
            const ez = iz + dz
            if (!inBounds(ex, ty, ez) || !inBounds(ex, by, ez)) return false
            for (let ox = -1; ox <= 1; ox++) {
                for (let oz = -1; oz <= 1; oz++) {
                    if (isSlopeOccupied(ex + ox, by, ez + oz) || isSlopeOccupied(ex + ox, ty, ez + oz)) return false
                }
            }
            return true
        })
        if (chosen === undefined) return undefined
        const [ex, ez] = chosen

        // 清空 3x3 垂直井道并登记防堵掩码
        const shaftTopY = Math.min(sizeY - 1, ty + 3)
        clearBox(ix - 1, by, iz - 1, ix + 1, shaftTopY, iz + 1)
        for (let sx = ix - 1; sx <= ix + 1; sx++) {
            for (let sy = by; sy <= shaftTopY; sy++) {
                for (let sz = iz - 1; sz <= iz + 1; sz++) {
                    ladderShaftMask[idx(sx, sy, sz)] = 1
                }
            }
        }
        // 井道底部实心托底
        fillBox(ix - 1, by - 1, iz - 1, ix + 1, by - 1, iz + 1, 'dark_stone')
        const bx = ix + ex
        const bz = iz + ez
        ensureWalkablePad(bx, by, bz, 1, 'dark_stone', true)
        ensureWalkablePad(bx, ty, bz, 1, 'dark_stone', true)

        // 在底端与顶端围绕 3x3 井道外圈补铺 1 格宽环廊，确保任何方向接入都能绕行到达进出平台
        for (const ringY of [by, ty] as const) {
            for (let dx = -2; dx <= 2; dx++) {
                for (let dz = -2; dz <= 2; dz++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2) continue
                    const rx = ix + dx
                    const rz = iz + dz
                    if (!inBounds(rx, ringY, rz) || isSlopeOccupied(rx, ringY, rz)) continue
                    ensureWalkablePad(rx, ringY, rz, 0, 'dark_stone', true)
                }
            }
        }

        // 开关位于进出平台侧边 1 格处
        const swOffX = ex === 0 ? 1 : 0
        const swOffZ = ez === 0 ? 1 : 0
        const lowSwX = Math.max(0, Math.min(sizeX - 1, bx + swOffX))
        const lowSwZ = Math.max(0, Math.min(sizeZ - 1, bz + swOffZ))

        const spec: PlacedElevatorSpec = {
            id,
            x: ix,
            z: iz,
            bottomY: by,
            topY: ty,
            channel,
            bottomStand: [bx, by, bz],
            topStand: [bx, ty, bz],
            lowSwitchPos: [lowSwX, by, lowSwZ],
            highSwitchPos: [lowSwX, ty, lowSwZ],
            ...(ownerNodeId !== undefined ? {ownerNodeId} : {}),
        }
        elevators.push(spec)
        return spec
    }

    const flushRegionToWriter = (
        writer: BlockWriter,
        x0: number,
        z0: number,
        regionW: number,
        regionD: number,
    ): void => {
        const sx0 = Math.max(0, Math.floor(x0))
        const sz0 = Math.max(0, Math.floor(z0))
        const sx1 = Math.min(sizeX, sx0 + Math.max(0, Math.floor(regionW)))
        const sz1 = Math.min(sizeZ, sz0 + Math.max(0, Math.floor(regionD)))
        for (let x = sx0; x < sx1; x++) {
            const xBase = x * sizeY
            for (let y = 0; y < sizeY; y++) {
                const xyBase = (xBase + y) * sizeZ
                for (let z = sz0; z < sz1; z++) {
                    const v = data[xyBase + z]
                    if (v === 0) continue
                    const mat = MATERIAL_INDEX_TO_ID[v]
                    if (mat === undefined) continue
                    const shape = shapeData !== undefined ? shapeData[xyBase + z] : VOXEL_SHAPE_CUBE
                    writer.set(x - sx0, y, z - sz0, mat, shape)
                }
            }
        }
    }

    const flushToWriter = (writer: BlockWriter): void => {
        flushRegionToWriter(writer, 0, 0, sizeX, sizeZ)
    }

    return {
        sizeX,
        sizeY,
        sizeZ,
        data,
        slopes,
        ladders,
        elevators,
        inBounds,
        get,
        getShape,
        isSolid,
        isSlopeOccupied,
        set,
        clear,
        fillBox,
        clearBox,
        offsetWriter,
        isWalkableStand,
        protectLanding,
        ensureWalkablePad,
        placeSlopeRamp,
        placeLadder,
        placeElevator,
        flushToWriter,
        flushRegionToWriter,
    }
}
