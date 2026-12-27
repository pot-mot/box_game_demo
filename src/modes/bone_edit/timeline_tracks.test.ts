import {expect, it, vi} from 'vitest'
import {createAnimationStore} from './animation_store.ts'
import {setupTrackView} from './timeline_tracks.ts'

it('轨道区再次显示时恢复横向弹性布局并保留原画布', () => {
    const store = createAnimationStore()
    store.createEmpty('测试动画')
    const view = setupTrackView({
        store,
        world: {getFocus: () => undefined},
        history: {startEdit: vi.fn(), endEdit: vi.fn()},
        runtime: {
            rebuildPlayer: vi.fn(),
            refreshControls: vi.fn(),
            renderList: vi.fn(),
            renderCanvas: vi.fn(),
            addKeyframeAt: vi.fn(),
            syncWeaponForCurrentClip: vi.fn(),
        },
        getSelection: () => new Map(),
        setSelection: vi.fn(),
        getPlayhead: () => 0,
        getPxPerSec: () => 120,
        setPxPerSec: vi.fn(),
        onScrub: vi.fn(),
        onCurveUpdate: vi.fn(),
    })
    const canvas = view.element.querySelector('canvas')
    expect(canvas).not.toBeNull()
    view.setVisible(false)
    expect(view.element.style.display).toBe('none')
    view.setVisible(true)
    expect(view.element.style.display).not.toBe('none')
    expect(view.element.querySelector('canvas')).toBe(canvas)
})
