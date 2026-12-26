import {expect, it, vi} from 'vitest'
import {nextTick} from 'vue'
import {translate} from '../i18n/index.ts'
import {cameraShakeEnabled, setCameraShake} from './camera_shake.ts'
import {setupSettingsPanel} from './settings_panel.ts'

const openMenu = async (onSaveWorld?: () => void, onReturnHome?: () => void) => {
    const panel = setupSettingsPanel(vi.fn(), onReturnHome, undefined, onSaveWorld)
    panel.host.querySelector<HTMLButtonElement>('#settings-btn')!.click()
    await nextTick()
    const menu = panel.host.querySelector<HTMLElement>('#settings-menu')!
    const save = Array.from(menu.querySelectorAll<HTMLElement>('.dc-menu-item'))
        .find(item => item.textContent.trim() === translate('settings.save_world'))
    return {menu, save, unmount: panel.unmount}
}

it('展示模式原地返回主页时先释放设置组件，再进入其他模式只有一个齿轮', async () => {
    const onReturnHome = vi.fn(() => {
        expect(document.querySelector('#settings-btn, #settings-menu')).toBeNull()
    })
    const {menu, unmount} = await openMenu(undefined, onReturnHome)
    try {
        const home = Array.from(menu.querySelectorAll<HTMLElement>('.dc-menu-item'))
            .find(item => item.textContent.trim() === translate('settings.return_home'))
        home!.click()
        await nextTick()
        expect(onReturnHome).toHaveBeenCalledTimes(1)
        const next = setupSettingsPanel(vi.fn())
        try {
            expect(document.querySelectorAll('#settings-btn')).toHaveLength(1)
        } finally {
            next.unmount()
        }
    } finally {
        unmount()
    }
})

it('保存世界只触发一次回调并收起设置菜单', async () => {
    const onSave = vi.fn()
    const {menu, save, unmount} = await openMenu(onSave)
    try {
        expect(menu.style.display).not.toBe('none')
        expect(save).toBeDefined()
        save!.click()
        await nextTick()
        expect(onSave).toHaveBeenCalledTimes(1)
        expect(menu.style.display).toBe('none')
    } finally {
        unmount()
    }
})

it('未提供保存回调时菜单中没有保存入口', async () => {
    const {menu, save, unmount} = await openMenu()
    try {
        expect(menu.style.display).not.toBe('none')
        expect(save).toBeUndefined()
    } finally {
        unmount()
    }
})

it('按模式提供光照选择并即时通知宿主', async () => {
    const change = vi.fn()
    const panel = setupSettingsPanel(vi.fn(), undefined, undefined, undefined, change)
    try {
        const select = panel.host.querySelector<HTMLSelectElement>('#settings-lighting')!
        expect(select.options).toHaveLength(3)
        select.value = 'dramatic'
        select.dispatchEvent(new Event('change'))
        await nextTick()
        expect(change).toHaveBeenCalledWith('dramatic')
    } finally {
        panel.unmount()
    }
    const other = setupSettingsPanel(vi.fn())
    expect(other.host.querySelector('#settings-lighting')).toBeNull()
    other.unmount()
})

it('切换镜头震动立即生效并持久化', async () => {
    const initial = cameraShakeEnabled()
    const saved = localStorage.getItem('box_demo_camera_shake')
    const {menu, unmount} = await openMenu()
    try {
        const checkbox = menu.querySelector<HTMLInputElement>('#settings-camera-shake')!
        expect(checkbox.checked).toBe(initial)
        checkbox.click()
        await nextTick()
        expect(cameraShakeEnabled()).toBe(!initial)
        expect(localStorage.getItem('box_demo_camera_shake')).toBe(String(!initial))
    } finally {
        unmount()
        setCameraShake(initial)
        if (saved === null) localStorage.removeItem('box_demo_camera_shake')
        else localStorage.setItem('box_demo_camera_shake', saved)
    }
})
