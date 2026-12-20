import {afterEach, expect, it, vi} from 'vitest'
import {PerspectiveCamera} from 'three'
import {bindViewport} from './setup.ts'

const resizeWindow = (width: number, height: number): void => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', height)
    window.dispatchEvent(new Event('resize'))
}

afterEach(() => {
    vi.unstubAllGlobals()
})

it('横竖屏切换时同步画布与相机投影，退出展示子场景后仅保留宿主监听', () => {
    const host = new AbortController()
    const stage = new AbortController()
    const camera = new PerspectiveCamera()
    const preview = new PerspectiveCamera()
    const setSize = vi.fn()
    try {
        resizeWindow(1200, 600)
        bindViewport(camera, host.signal, {setSize})
        expect(setSize).toHaveBeenCalledWith(1200, 600)
        const initialScale = camera.projectionMatrix.elements[0]
        bindViewport(preview, stage.signal)
        expect(preview.aspect).toBe(2)

        resizeWindow(600, 1200)
        expect(setSize).toHaveBeenCalledTimes(2)
        expect(setSize).toHaveBeenLastCalledWith(600, 1200)
        expect(camera.projectionMatrix.elements[0]).toBeCloseTo(initialScale * 4)
        expect(preview.projectionMatrix.equals(camera.projectionMatrix)).toBe(true)

        stage.abort()
        resizeWindow(0, 0)
        expect(setSize).toHaveBeenLastCalledWith(1, 1)
        expect(camera.aspect).toBe(1)
        expect(preview.aspect).toBe(0.5)

        host.abort()
        resizeWindow(1200, 600)
        expect(setSize).toHaveBeenCalledTimes(3)
    } finally {
        stage.abort()
        host.abort()
    }
})
