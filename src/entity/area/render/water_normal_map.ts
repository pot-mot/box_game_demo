import {DataTexture, LinearMipmapLinearFilter, LinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType} from 'three'

const TEX_SIZE = 256

/** 可无缝平铺的 2D 整数晶格哈希（输出 -1..1） */
const hash2 = (ix: number, iy: number, period: number, seed: number): number => {
    const x = ((ix % period) + period) % period
    const y = ((iy % period) + period) % period
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    h = h ^ (h >>> 16)
    return ((h >>> 0) / 4294967295) * 2 - 1
}

const fade = (t: number): number => t * t * (3 - 2 * t)

/** 周期平滑值噪声（x, y 均为 0..1 归一化 UV） */
const tileNoise = (u: number, v: number, period: number, seed: number): number => {
    const gx = u * period
    const gy = v * period
    const x0 = Math.floor(gx)
    const y0 = Math.floor(gy)
    const fx = fade(gx - x0)
    const fy = fade(gy - y0)
    const n00 = hash2(x0, y0, period, seed)
    const n10 = hash2(x0 + 1, y0, period, seed)
    const n01 = hash2(x0, y0 + 1, period, seed)
    const n11 = hash2(x0 + 1, y0 + 1, period, seed)
    const nx0 = n00 + (n10 - n00) * fx
    const nx1 = n01 + (n11 - n01) * fx
    return nx0 + (nx1 - nx0) * fy
}

/** 生成 256×256 无缝水面高度场（带轻度周期域扭曲消除晶格感） */
const buildHeightField = (size: number): Float32Array => {
    const heights = new Float32Array(size * size)
    let minH = Infinity
    let maxH = -Infinity
    for (let y = 0; y < size; y++) {
        const v = y / size
        for (let x = 0; x < size; x++) {
            const u = x / size
            // 周期域扭曲，避免多倍频值噪声出现水平/垂直轴对齐纹理
            const wu = u + tileNoise(u, v, 4, 17) * 0.045
            const wv = v + tileNoise(u, v, 4, 53) * 0.045
            const h =
                tileNoise(wu, wv, 4, 101) * 0.45 +
                tileNoise(wu, wv, 8, 211) * 0.28 +
                tileNoise(wu, wv, 16, 307) * 0.17 +
                tileNoise(wu, wv, 32, 401) * 0.10
            const idx = y * size + x
            heights[idx] = h
            if (h < minH) minH = h
            if (h > maxH) maxH = h
        }
    }
    const span = maxH - minH || 1
    for (let i = 0; i < heights.length; i++) heights[i] = (heights[i] - minH) / span
    return heights
}

let cachedNormalMap: DataTexture | undefined

/**
 * 获取共享只读的程序化无缝水面法线贴图（RGB=切线空间法线，A=归一化高度）。
 * 单例复用，单个水面材质 dispose 时禁止释放该贴图。
 */
export const getWaterNormalMap = (): DataTexture => {
    if (cachedNormalMap) return cachedNormalMap
    const heights = buildHeightField(TEX_SIZE)
    const data = new Uint8Array(TEX_SIZE * TEX_SIZE * 4)
    const strength = 5.2
    for (let y = 0; y < TEX_SIZE; y++) {
        const y0 = (y - 1 + TEX_SIZE) % TEX_SIZE
        const y1 = (y + 1) % TEX_SIZE
        for (let x = 0; x < TEX_SIZE; x++) {
            const x0 = (x - 1 + TEX_SIZE) % TEX_SIZE
            const x1 = (x + 1) % TEX_SIZE
            const dx = (heights[y * TEX_SIZE + x1] - heights[y * TEX_SIZE + x0]) * strength
            const dz = (heights[y1 * TEX_SIZE + x] - heights[y0 * TEX_SIZE + x]) * strength
            const invLen = 1 / Math.hypot(dx, dz, 1)
            const nx = -dx * invLen
            const ny = -dz * invLen
            const nz = invLen
            const out = (y * TEX_SIZE + x) * 4
            data[out] = Math.round((nx * 0.5 + 0.5) * 255)
            data[out + 1] = Math.round((ny * 0.5 + 0.5) * 255)
            data[out + 2] = Math.round((nz * 0.5 + 0.5) * 255)
            data[out + 3] = Math.round(heights[y * TEX_SIZE + x] * 255)
        }
    }
    const texture = new DataTexture(data, TEX_SIZE, TEX_SIZE, RGBAFormat, UnsignedByteType)
    texture.wrapS = RepeatWrapping
    texture.wrapT = RepeatWrapping
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter
    texture.generateMipmaps = true
    texture.needsUpdate = true
    cachedNormalMap = texture
    return texture
}

/** 释放共享水面法线贴图（仅测试清理用） */
export const disposeWaterNormalMap = (): void => {
    cachedNormalMap?.dispose()
    cachedNormalMap = undefined
}
