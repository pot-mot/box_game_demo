import type {SurfaceMaterialId} from '../../../../../render/materials/index.ts'
import type {BlockWriter} from '../../structures.ts'
import {createRng} from '../../rng.ts'
import {weatheringErode} from '../../architecture.ts'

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

/** 在实墙上施加种子化苔藓 / 残砖混拼（不清除体素，用于哥特石墙表面风化质感） */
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

/** 安全应用外露非承重边缘的哥特风化坍塌 */
export const applyGothicWeathering = (
    writer: BlockWriter,
    candidates: ReadonlyArray<readonly [number, number, number]>,
    seed: number,
    ratio = 0.3,
): void => {
    if (candidates.length === 0) return
    weatheringErode(writer, candidates, seed, ratio, 'mossy_stone', 'cracked_brick')
}
