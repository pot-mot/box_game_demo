import type {OrthographicCamera, Scene} from 'three'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {findItemDef} from '../../../inventory/items.ts'
import {bindItemView, updateItemPreview} from './item_view.ts'
import {ITEM_TURN_SPEED} from './constants.ts'

const frames = vi.hoisted(() => new Array<{yaw: number; zoom: number}>())

// 只替换显卡提交，保留实际模型、场景与相机投影。
vi.mock('three', async importOriginal => ({
    ...await importOriginal<typeof import('three')>(),
    WebGLRenderer: class {
        readonly domElement = document.createElement('canvas')
        readonly setSize = vi.fn()
        readonly setViewport = vi.fn()
        readonly dispose = vi.fn()
        readonly forceContextLoss = vi.fn()
        readonly render = (scene: Scene, camera: OrthographicCamera): void => {
            frames.push({yaw: scene.children.at(-1)!.rotation.y, zoom: camera.zoom})
        }
    },
}))

beforeEach(() => {
    frames.length = 0
    vi.stubGlobal('WebGL2RenderingContext', vi.fn())
    type VisibilityEntry = Pick<IntersectionObserverEntry, 'target' | 'isIntersecting'>
    vi.stubGlobal('IntersectionObserver', class {
        readonly disconnect = vi.fn()
        readonly unobserve = vi.fn()
        readonly observe: (target: Element) => void

        constructor(show: (entries: VisibilityEntry[]) => void) {
            this.observe = target => show([{target, isIntersecting: true}])
        }
    })
})

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

it('未绘制就卸载的格子撤销排队，其他格子不受影响', () => {
    const item = findItemDef('block_common')!
    const retained = document.createElement('canvas')
    const cancelled = document.createElement('canvas')
    const unbind = bindItemView(retained, item)
    try {
        const cancel = bindItemView(cancelled, item)
        const access = vi.spyOn(cancelled, 'getContext')
        cancel()
        updateItemPreview(0)
        updateItemPreview(0)
        expect(access).not.toHaveBeenCalled()
        expect(frames).toHaveLength(1)
    } finally {
        unbind()
    }
})

it('仅详情悬停时连续转动，视野固定，离开复位，销毁后停止绘制', () => {
    const item = findItemDef('block_common')!
    const grid = document.createElement('canvas')
    const detail = document.createElement('canvas')
    const unbindGrid = bindItemView(grid, item)
    updateItemPreview(0)
    const unbindDetail = bindItemView(detail, item, true)
    try {
        grid.dispatchEvent(new PointerEvent('pointerenter'))
        grid.dispatchEvent(new PointerEvent('pointermove'))
        updateItemPreview(1)
        expect(frames).toHaveLength(2)
        detail.dispatchEvent(new PointerEvent('pointerenter'))
        updateItemPreview(0.5)
        updateItemPreview(0.5)
        detail.dispatchEvent(new PointerEvent('pointerleave'))
        updateItemPreview(1)
        expect(frames.slice(1).map(frame => frame.yaw)).toEqual([0, ITEM_TURN_SPEED / 2, ITEM_TURN_SPEED, 0])
        expect(new Set(frames.slice(1).map(frame => frame.zoom)).size).toBe(1)
        detail.dispatchEvent(new PointerEvent('pointerenter'))
    } finally {
        unbindGrid()
        unbindDetail()
    }
    updateItemPreview(1)
    expect(frames).toHaveLength(5)
})
