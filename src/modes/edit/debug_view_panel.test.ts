import {expect, it, onTestFinished, vi} from 'vitest'
import {nextTick} from 'vue'
import {CHARACTER_DEBUG_VIEWS} from '../../character/debug_views.ts'
import DebugViewPanel, {type DebugViewSource} from '../../ui/DebugViewPanel.vue'
import {mountVue} from '../../ui/mount.ts'

const mountDebugPanel = (source: DebugViewSource): HTMLElement => {
    const {host, unmount} = mountVue(DebugViewPanel, {source})
    onTestFinished(unmount)
    return host.querySelector<HTMLElement>('#edit-debug-panel')!
}

it('显示控制面板挂载时默认关闭全部调试视图', () => {
    const setDebugVisible = vi.fn()
    const panel = mountDebugPanel({setDebugVisible, setDebugFocusedOnly: vi.fn()})
    expect(panel.isConnected).toBe(true)
    expect(panel.classList.contains('edit-debug-panel')).toBe(true)
    expect(panel.querySelectorAll('input:checked')).toHaveLength(0)
    expect(setDebugVisible.mock.calls).toEqual(CHARACTER_DEBUG_VIEWS.map(view => [view, false]))
})

it('各调试开关独立开启和关闭，不改变其他视图', async () => {
    const setDebugVisible = vi.fn()
    const panel = mountDebugPanel({setDebugVisible, setDebugFocusedOnly: vi.fn()})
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
})

it('仅显示聚焦元素的开关位于分类前，且保留原分类勾选', () => {
    const setDebugVisible = vi.fn()
    const setDebugFocusedOnly = vi.fn()
    const panel = mountDebugPanel({setDebugVisible, setDebugFocusedOnly})
    const scope = panel.querySelector<HTMLInputElement>('#edit-debug-focused-only')!
    const collision = panel.querySelector<HTMLInputElement>('#edit-debug-collision')!
    expect(panel.querySelector('input')).toBe(scope)
    collision.click()
    setDebugVisible.mockClear()
    scope.click()
    expect(collision.checked).toBe(true)
    expect(setDebugVisible).not.toHaveBeenCalled()
    expect(setDebugFocusedOnly).toHaveBeenCalledWith(true)
})

it('折叠和展开显示控制时保留勾选与已启用的调试显示', async () => {
    const setDebugVisible = vi.fn()
    const setDebugFocusedOnly = vi.fn()
    const panel = mountDebugPanel({setDebugVisible, setDebugFocusedOnly})
    const toggle = panel.querySelector<HTMLButtonElement>('[aria-controls="edit-debug-content"]')!
    const content = panel.querySelector<HTMLElement>('#edit-debug-content')!
    panel.querySelector<HTMLInputElement>('#edit-debug-focused-only')?.click()
    panel.querySelector<HTMLInputElement>('#edit-debug-collision')?.click()
    setDebugVisible.mockClear()
    setDebugFocusedOnly.mockClear()

    toggle.click()
    await nextTick()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(content.style.display).toBe('none')
    toggle.click()
    await nextTick()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(content.style.display).not.toBe('none')
    expect(content.querySelectorAll('input:checked')).toHaveLength(2)
    expect(setDebugVisible).not.toHaveBeenCalled()
    expect(setDebugFocusedOnly).not.toHaveBeenCalled()
})
