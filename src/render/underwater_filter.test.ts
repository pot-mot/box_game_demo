import {Fog, Scene} from 'three'
import {describe, expect, it, vi} from 'vitest'
import {setupUnderwaterFilter, type UnderwaterFilterRenderer} from './underwater_filter.ts'

describe('setupUnderwaterFilter 游戏层 WebGL 水下滤镜', () => {
    it('水面上不绘制；水下临时切雾并保留主画面叠绘滤镜，异常时恢复状态', () => {
        const scene = new Scene()
        const originalFog = new Fog(0xffffff, 10, 100)
        scene.fog = originalFog
        const sawAutoClear: boolean[] = []
        const renderer: UnderwaterFilterRenderer = {
            autoClear: true,
            setRenderTarget: vi.fn(),
            render: vi.fn(() => { sawAutoClear.push(renderer.autoClear) }),
        }
        const ac = new AbortController()
        const filter = setupUnderwaterFilter(renderer, scene, ac.signal)

        // 未入水时不绘制全屏 Quad
        filter.renderOverlay(1 / 60, false)
        expect(renderer.render).not.toHaveBeenCalled()

        // 入水期间临时切换水下雾，并在完成后恢复
        let sawUnderwaterFog = false
        filter.withFog(true, () => {
            sawUnderwaterFog = scene.fog !== originalFog && scene.fog !== null
        })
        expect(sawUnderwaterFog).toBe(true)
        expect(scene.fog).toBe(originalFog)

        expect(() => {
            filter.withFog(true, () => { throw new Error('boom') })
        }).toThrow('boom')
        expect(scene.fog).toBe(originalFog)

        // 入水时关闭 autoClear 叠绘到主画面，结束后恢复
        filter.renderOverlay(1 / 60, true)
        expect(renderer.render).toHaveBeenCalledTimes(1)
        expect(sawAutoClear).toEqual([false])
        expect(renderer.autoClear).toBe(true)

        ac.abort()
    })
})
