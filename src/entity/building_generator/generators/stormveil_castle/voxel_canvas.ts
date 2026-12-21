import {MATERIAL_INDEX_TO_ID, SURFACE_MATERIAL_INDEX, type SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BlockWriter} from '../structures.ts'
import type {CastleSocketDir} from '../castle_prefabs/types.ts'
import type {PlacedElevatorSpec, PlacedLadderSpec, PlacedSlopeSpec, Vec3Tuple} from './types.ts'

/**
 * 统一 3D 体素画布接口：
 * 承载整座类史东薇尔城的所有结构方块、45° 斜面块占用、梯子与升降梯垂直连边，
 * 支持跨区域开凿净空、自动铺桥修路以及基于真实体素的 3D 寻路校验。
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
    readonly isSolid: (x: number, y: number, z: number) => boolean
    readonly isSlopeOccupied: (x: number, y: number, z: number) => boolean
    readonly set: (x: number, y: number, z: number, material: SurfaceMaterialId) => void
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
        riseDir: CastleSocketDir,
        material: SurfaceMaterialId,
        landingMat?: SurfaceMaterialId,
    ) => PlacedSlopeSpec | undefined
    readonly placeLadder: (
        id: string,
        x: number,
        z: number,
        bottomY: number,
        topY: number,
        facingDir: CastleSocketDir,
        initiallyDeployed: boolean,
    ) => PlacedLadderSpec | undefined
    readonly flushToWriter: (writer: BlockWriter) => void
}

export const createVoxelCanvas = (sizeX: number, sizeY: number, sizeZ: number): VoxelCanvas => {
    const total = sizeX * sizeY * sizeZ
    const data = new Uint8Array(total)
    /** 标记被斜面块实体及其上方 4m 净空占据的体素格（渲染体素留空，碰撞由 slope_block 提供） */
    const slopeMask = new Uint8Array(total)
    /** 标记被梯井净空占据的体素格（防止邻近走廊铺板堵死梯口） */
    const ladderShaftMask = new Uint8Array(total)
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

    const isSolid = (x: number, y: number, z: number): boolean => get(x, y, z) !== 0

    const isSlopeOccupied = (x: number, y: number, z: number): boolean => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return false
        return slopeMask[idx(ix, iy, iz)] !== 0
    }

    const set = (x: number, y: number, z: number, material: SurfaceMaterialId): void => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return
        const i = idx(ix, iy, iz)
        /* 保护已铺设的斜面块与梯井净空，不被后续装饰或走廊铺板堵住 */
        if (slopeMask[i] !== 0 || ladderShaftMask[i] !== 0) return
        data[i] = SURFACE_MATERIAL_INDEX[material]
    }

    const clear = (x: number, y: number, z: number): void => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz)) return
        data[idx(ix, iy, iz)] = 0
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
                    if (slopeMask[i] === 0 && ladderShaftMask[i] === 0) data[i] = matIdx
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
                    data[idx(x, y, z)] = 0
                }
            }
        }
    }

    const offsetWriter = (ox: number, oy: number, oz: number): BlockWriter => ({
        set: (x, y, z, mat) => set(ox + x, oy + y, oz + z, mat),
        clear: (x, y, z) => clear(ox + x, oy + y, oz + z),
    })

    /**
     * 严格可站立判定（对应角色物理尺寸）：
     * 脚下 (y - 1) 为实心体素，且 (y, y+1, y+2) 至少 3 米连续净空，且不在斜面块实体内部。
     */
    const isWalkableStand = (x: number, y: number, z: number): boolean => {
        const ix = Math.floor(x)
        const iy = Math.floor(y)
        const iz = Math.floor(z)
        if (!inBounds(ix, iy, iz) || iy <= 0 || iy + 2 >= sizeY) return false
        if (!isSolid(ix, iy - 1, iz)) return false
        if (isSolid(ix, iy, iz) || isSolid(ix, iy + 1, iz) || isSolid(ix, iy + 2, iz)) return false
        if (isSlopeOccupied(ix, iy, iz)) return false
        return true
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
        for (let dx = -halfRadius; dx <= halfRadius; dx++) {
            for (let dz = -halfRadius; dz <= halfRadius; dz++) {
                const x = icx + dx
                const z = icz + dz
                if (!inBounds(x, iy, z)) continue
                set(x, iy - 1, z, floorMat)
                clearBox(x, iy, z, x, Math.min(sizeY - 1, iy + 3), z)
            }
        }
        if (supportPiers && inBounds(icx, iy - 2, icz)) {
            for (let yy = iy - 2; yy >= 0; yy--) {
                if (isSolid(icx, yy, icz) || isSlopeOccupied(icx, yy, icz)) break
                set(icx, yy, icz, 'dark_stone')
            }
        }
    }

    /**
     * 精准放置一个 45° 斜面块并保证低端/高端平台与全斜面净空 100% 物理可直走：
     * - 包围盒为 [bx, bx + size) × [by, by + size) × [bz, bz + size)；
     * - 仅使用 yawQuarter = 0 或 2，与 entity/slope_block 几何顶点完全同源；
     * - 严禁与已放置的斜面块区域重叠。
     */
    const placeSlopeRamp = (
        id: string,
        bx: number, by: number, bz: number,
        size: number,
        riseDir: CastleSocketDir,
        material: SurfaceMaterialId,
        landingMat: SurfaceMaterialId = 'dark_stone',
    ): PlacedSlopeSpec | undefined => {
        const n = Math.max(2, Math.min(10, Math.floor(size)))
        const ix = Math.floor(bx)
        const iy = Math.floor(by)
        const iz = Math.floor(bz)
        /* 校验斜面体本身、上方 3m 净空以及前后 1 格低/高衔接台均在画布合法范围内 */
        if (iy <= 0 || iy + n + 3 >= sizeY) return undefined
        if (ix <= 0 || ix + n >= sizeX || iz <= 0 || iz + n >= sizeZ) return undefined

        const clearTopY = Math.min(sizeY - 1, iy + n + 3)
        /* 拒绝与既有斜面块重叠，避免相互覆盖或破坏净空 */
        for (let x = ix; x < ix + n; x++) {
            for (let y = iy; y <= clearTopY; y++) {
                for (let z = iz; z < iz + n; z++) {
                    if (slopeMask[idx(x, y, z)] !== 0) return undefined
                }
            }
        }

        clearBox(ix, iy, iz, ix + n - 1, clearTopY, iz + n - 1)
        for (let x = ix; x < ix + n; x++) {
            for (let y = iy; y <= clearTopY; y++) {
                for (let z = iz; z < iz + n; z++) {
                    slopeMask[idx(x, y, z)] = 1
                }
            }
        }
        /* 下方底座填实，避免斜面悬空 */
        fillBox(ix, iy - 1, iz, ix + n - 1, iy - 1, iz + n - 1, 'dark_stone')

        const axis: 'x' | 'z' = riseDir === '+x' || riseDir === '-x' ? 'x' : 'z'
        const yawQuarter: 0 | 2 = riseDir === '+x' || riseDir === '+z' ? 0 : 2
        const origin: Vec3Tuple = yawQuarter === 0 ? [ix, iy, iz] : [ix + n, iy, iz + n]
        const midX = ix + Math.floor(n / 2)
        const midZ = iz + Math.floor(n / 2)

        let lowStand: Vec3Tuple
        let highStand: Vec3Tuple
        if (riseDir === '+x') {
            lowStand = [ix - 1, iy, midZ]
            highStand = [ix + n, iy + n, midZ]
            for (let z = iz; z < iz + n; z++) {
                ensureWalkablePad(ix - 1, iy, z, 0, landingMat, true)
                ensureWalkablePad(ix + n, iy + n, z, 0, landingMat, true)
            }
        } else if (riseDir === '-x') {
            lowStand = [ix + n, iy, midZ]
            highStand = [ix - 1, iy + n, midZ]
            for (let z = iz; z < iz + n; z++) {
                ensureWalkablePad(ix + n, iy, z, 0, landingMat, true)
                ensureWalkablePad(ix - 1, iy + n, z, 0, landingMat, true)
            }
        } else if (riseDir === '+z') {
            lowStand = [midX, iy, iz - 1]
            highStand = [midX, iy + n, iz + n]
            for (let x = ix; x < ix + n; x++) {
                ensureWalkablePad(x, iy, iz - 1, 0, landingMat, true)
                ensureWalkablePad(x, iy + n, iz + n, 0, landingMat, true)
            }
        } else {
            lowStand = [midX, iy, iz + n]
            highStand = [midX, iy + n, iz - 1]
            for (let x = ix; x < ix + n; x++) {
                ensureWalkablePad(x, iy, iz + n, 0, landingMat, true)
                ensureWalkablePad(x, iy + n, iz - 1, 0, landingMat, true)
            }
        }

        const spec: PlacedSlopeSpec = {
            id,
            boxMin: [ix, iy, iz],
            size: n,
            riseDir,
            axis,
            yawQuarter,
            origin,
            material,
            lowStand,
            highStand,
        }
        slopes.push(spec)
        return spec
    }

    /** 放置经过净空校验的垂直爬梯（带底/顶可站立平台与背后靠墙支柱） */
    const placeLadder = (
        id: string,
        x: number,
        z: number,
        bottomY: number,
        topY: number,
        facingDir: CastleSocketDir,
        initiallyDeployed: boolean,
    ): PlacedLadderSpec | undefined => {
        const ix = Math.floor(x)
        const iz = Math.floor(z)
        const by = Math.max(1, Math.floor(bottomY))
        const ty = Math.min(sizeY - 4, Math.floor(topY))
        if (ty - by < 2 || !inBounds(ix, by, iz) || !inBounds(ix, ty + 2, iz)) return undefined

        /* facingDir 为梯前空间方向（玩家站在梯前攀爬）；反方向为顶部出口与梯背靠墙 */
        const [fx, fz] = facingDir === '+x' ? [1, 0] : facingDir === '-x' ? [-1, 0] : facingDir === '+z' ? [0, 1] : [0, -1]
        const backX = ix - fx
        const backZ = iz - fz
        const frontX = ix + fx
        const frontZ = iz + fz
        if (!inBounds(backX, ty, backZ) || !inBounds(frontX, by, frontZ)) return undefined
        if (isSlopeOccupied(ix, by, iz) || isSlopeOccupied(frontX, by, frontZ) || isSlopeOccupied(backX, ty, backZ)) return undefined

        /* 梯背石柱承托到顶层地板（ty - 1），梯井全程清空并锁定防堵掩码 */
        fillBox(backX, Math.max(0, by - 1), backZ, backX, ty - 1, backZ, 'dark_stone')
        const shaftTopY = Math.min(sizeY - 1, ty + 3)
        clearBox(ix, by, iz, ix, shaftTopY, iz)
        for (let y = by; y <= shaftTopY; y++) {
            ladderShaftMask[idx(ix, y, iz)] = 1
        }
        clearBox(frontX, by, frontZ, frontX, shaftTopY, frontZ)
        /* 底部梯前站立平台 + 顶部梯后出口平台 */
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
        }
        ladders.push(spec)
        return spec
    }

    const flushToWriter = (writer: BlockWriter): void => {
        for (let x = 0; x < sizeX; x++) {
            const xBase = x * sizeY
            for (let y = 0; y < sizeY; y++) {
                const xyBase = (xBase + y) * sizeZ
                for (let z = 0; z < sizeZ; z++) {
                    const v = data[xyBase + z]
                    if (v === 0) continue
                    const mat = MATERIAL_INDEX_TO_ID[v]
                    if (mat !== undefined) writer.set(x, y, z, mat)
                }
            }
        }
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
        isSolid,
        isSlopeOccupied,
        set,
        clear,
        fillBox,
        clearBox,
        offsetWriter,
        isWalkableStand,
        ensureWalkablePad,
        placeSlopeRamp,
        placeLadder,
        flushToWriter,
    }
}
