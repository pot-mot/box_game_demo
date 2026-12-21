import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BlockWriter} from '../structures.ts'
import {createRng} from '../rng.ts'
import {weatheringErode} from '../architecture.ts'

/** 填充轴对齐实心长方体（含端点） */
export const fillBox = (
    writer: BlockWriter,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    material: SurfaceMaterialId,
): void => {
    const minX = Math.min(x0, x1)
    const maxX = Math.max(x0, x1)
    const minY = Math.min(y0, y1)
    const maxY = Math.max(y0, y1)
    const minZ = Math.min(z0, z1)
    const maxZ = Math.max(z0, z1)
    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            for (let z = minZ; z <= maxZ; z++) writer.set(x, y, z, material)
        }
    }
}

/** 挖空轴对齐长方体（含端点） */
export const clearBox = (
    writer: BlockWriter,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
): void => {
    const minX = Math.min(x0, x1)
    const maxX = Math.max(x0, x1)
    const minY = Math.min(y0, y1)
    const maxY = Math.max(y0, y1)
    const minZ = Math.min(z0, z1)
    const maxZ = Math.max(z0, z1)
    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            for (let z = minZ; z <= maxZ; z++) writer.clear(x, y, z)
        }
    }
}

/** 建造中空墙体围合（不含地板/屋顶） */
export const wallShell = (
    writer: BlockWriter,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    material: SurfaceMaterialId,
    trimMaterial?: SurfaceMaterialId,
): void => {
    for (let y = y0; y <= y1; y++) {
        const mat = trimMaterial !== undefined && (y === y0 || y === y1) ? trimMaterial : material
        for (let x = x0; x <= x1; x++) {
            writer.set(x, y, z0, mat)
            writer.set(x, y, z1, mat)
        }
        for (let z = z0; z <= z1; z++) {
            writer.set(x0, y, z, mat)
            writer.set(x1, y, z, mat)
        }
    }
}

/** 沿围墙顶部生成锯齿垛口，并返回可安全风化的垛头候选坐标 */
export const addPerimeterCrenellations = (
    writer: BlockWriter,
    x0: number, z0: number, x1: number, z1: number, y: number,
    material: SurfaceMaterialId,
    trim: SurfaceMaterialId,
    candidates: Array<readonly [number, number, number]>,
): void => {
    for (let x = x0; x <= x1; x++) {
        writer.set(x, y, z0, material)
        writer.set(x, y, z1, material)
        if ((x - x0) % 2 === 0) {
            writer.set(x, y + 1, z0, trim)
            writer.set(x, y + 1, z1, trim)
            candidates.push([x, y + 1, z0], [x, y + 1, z1])
        }
    }
    for (let z = z0 + 1; z < z1; z++) {
        writer.set(x0, y, z, material)
        writer.set(x1, y, z, material)
        if ((z - z0) % 2 === 0) {
            writer.set(x0, y + 1, z, trim)
            writer.set(x1, y + 1, z, trim)
            candidates.push([x0, y + 1, z], [x1, y + 1, z])
        }
    }
}

/** 在实墙上施加种子化苔藓 / 残砖混拼（不清除体素，用于墙体表面质感） */
export const mottlingStone = (
    writer: BlockWriter,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    seed: number,
    mossChance = 0.14,
    crackChance = 0.12,
): void => {
    const rng = createRng(seed)
    for (let y = y0; y <= y1; y++) {
        const lowerBias = y <= y0 + 2 ? 1.5 : 0.7
        for (let x = x0; x <= x1; x++) {
            for (let z = z0; z <= z1; z++) {
                const onEdge = x === x0 || x === x1 || z === z0 || z === z1
                if (!onEdge) continue
                const r = rng()
                if (r < mossChance * lowerBias) writer.set(x, y, z, 'mossy_stone')
                else if (r < mossChance * lowerBias + crackChance) writer.set(x, y, z, 'cracked_brick')
            }
        }
    }
}

/** 安全应用外露非承重边缘的风化坍塌 */
export const applyGothicWeathering = (
    writer: BlockWriter,
    candidates: ReadonlyArray<readonly [number, number, number]>,
    seed: number,
    ratio = 0.3,
): void => {
    if (candidates.length === 0) return
    weatheringErode(writer, candidates, seed, ratio, 'mossy_stone', 'cracked_brick')
}

export const clampInt = (value: number, min: number, max: number): number =>
    Math.max(min, Math.min(max, Math.floor(value)))
