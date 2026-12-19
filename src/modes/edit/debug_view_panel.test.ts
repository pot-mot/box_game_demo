import {expect, it, vi} from 'vitest'
import {nextTick} from 'vue'
import {CHARACTER_DEBUG_VIEWS} from '../../character/debug_views.ts'
import {setupEditDebugPanel} from './debug_view_panel.ts'

it('显示控制面板挂载时默认关闭全部调试视图', () => {
    const setDebugVisible = vi.fn()
    const panel = setupEditDebugPanel({setDebugVisible})
    expect(panel.isConnected).toBe(true)
    expect(panel.classList.contains('edit-debug-panel')).toBe(true)
    expect(panel.querySelectorAll('input:checked')).toHaveLength(0)
    expect(setDebugVisible.mock.calls).toEqual(CHARACTER_DEBUG_VIEWS.map(view => [view, false]))
    panel.parentElement?.remove()
})

it('各调试开关独立开启和关闭，不改变其他视图', async () => {
    const setDebugVisible = vi.fn()
    const panel = setupEditDebugPanel({setDebugVisible})
    for (const view of CHARACTER_DEBUG_VIEWS) {
        const input = panel.querySelector<HTMLInputElement>(`#edit-debug-${view}`)!
        setDebugVisible.mockClear()
        input.click()
        await nextTick()
        expect(Array.from(panel.querySelectorAll('input:checked'))).toEqual([input])
        input.click()
        await nextTick()
        expect(input.checked).toBe(false)
        expect(setDebugVisible.mock.calls).toEqual([[view, true], [view, false]])
    }
    panel.parentElement?.remove()
})
