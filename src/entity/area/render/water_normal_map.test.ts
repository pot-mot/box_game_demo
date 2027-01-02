import {describe, expect, it} from 'vitest'
import {disposeWaterNormalMap, getWaterNormalMap} from './water_normal_map.ts'

describe('getWaterNormalMap 无缝水面法线贴图', () => {
    it('复用同一单例，左右/上下边缘连续且法线近似单位长度', () => {
        const tex = getWaterNormalMap()
        expect(getWaterNormalMap()).toBe(tex)
        const {data, width, height} = tex.image as {data: Uint8Array; width: number; height: number}
        expect(width).toBe(256)
        expect(height).toBe(256)

        // 校验法线单位长度（采样步长 16）
        for (let y = 0; y < height; y += 16) {
            for (let x = 0; x < width; x += 16) {
                const i = (y * width + x) * 4
                const nx = (data[i] / 255) * 2 - 1
                const ny = (data[i + 1] / 255) * 2 - 1
                const nz = (data[i + 2] / 255) * 2 - 1
                expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 1)
            }
        }

        // 校验首尾行/列高度值平滑衔接（无硬接缝）
        for (let x = 0; x < width; x += 16) {
            const topA = data[x * 4 + 3]
            const botA = data[((height - 1) * width + x) * 4 + 3]
            expect(Math.abs(topA - botA)).toBeLessThan(40)
        }
        for (let y = 0; y < height; y += 16) {
            const leftA = data[y * width * 4 + 3]
            const rightA = data[(y * width + width - 1) * 4 + 3]
            expect(Math.abs(leftA - rightA)).toBeLessThan(40)
        }

        disposeWaterNormalMap()
    })
})
