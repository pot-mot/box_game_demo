import {describe, expect, it, vi} from 'vitest'
import {createWorldCoordinates, worldPosition, type RuntimePosition} from './index.ts'

const focus: RuntimePosition = {space: 'runtime', x: 0, y: 30, z: 0}

describe('世界坐标', () => {
    it.each([
        [-256.25, -2, 255.75], [-256, -1, 0], [-0.5, -1, 255.5],
        [0, 0, 0], [255.5, 0, 255.5], [256, 1, 0],
    ])('按半开区间拆分并还原 %s', (x, index, local) => {
        const service = createWorldCoordinates(vi.fn())
        const position = worldPosition(x, -3, x)
        const parts = service.splitWorld(position)
        expect(parts.region).toEqual({rx: index, rz: index})
        expect(parts.local).toEqual({space: 'region', x: local, y: -3, z: local})
        expect(service.joinWorld(parts.region, parts.local)).toEqual(position)
    })

    it('飞行越界、传送和异步分片挂载均保持世界位置，多世界相互独立', () => {
        const shift = vi.fn()
        const service = createWorldCoordinates(shift)
        const other = createWorldCoordinates(vi.fn())
        const saved = worldPosition(-10240.5, 82, 8192)
        const pending = service.splitWorld(saved)
        expect(service.rebaseIfNeeded({...focus, y: 5000, x: 1023})).toBe(false)
        expect(service.rebaseIfNeeded({...focus, x: 800, z: -800})).toBe(true)
        expect(shift).toHaveBeenCalledWith({dx: -768, dz: 768, revision: 1})
        for (const target of [saved, worldPosition(10240, 0, 0), saved]) {
            expect(service.rebaseIfNeeded(focus, target)).toBe(true)
            expect(service.rebaseIfNeeded(service.toRuntime(target))).toBe(false)
            expect(service.toWorld(service.toRuntime(target))).toEqual(target)
        }
        expect(service.toRuntime(service.joinWorld(pending.region, pending.local))).toEqual({...focus, x: -0.5, y: 82})
        expect(service.originRevision).toBe(4)
        expect(other.originRevision).toBe(0)
        expect(other.toWorld(focus)).toEqual(worldPosition(0, 30, 0))
    })

    it('拒绝非法配置、位置与重入，不发布失败的修订', () => {
        expect(() => createWorldCoordinates(vi.fn(), 0)).toThrow()
        const service = createWorldCoordinates(() => { service.rebaseIfNeeded(focus) })
        expect(() => service.rebaseIfNeeded({...focus, x: NaN})).toThrow()
        expect(() => service.rebaseIfNeeded({...focus, x: 2048})).toThrow('重入')
        expect(service.originRevision).toBe(0)
        expect(() => service.joinWorld({rx: 0, rz: 0}, {space: 'region', x: 256, y: 0, z: 0})).toThrow()
    })
})
