import {expect, it, vi} from 'vitest'
import {nextTick} from 'vue'
import {createShowcaseMenu} from './menu.ts'
import {SHOWCASE_MODULES} from './modules'

it('展示卡片逐一对应注册模块，销毁后移除菜单', () => {
    const select = vi.fn()
    const menu = createShowcaseMenu(SHOWCASE_MODULES, select)
    try {
        const cards = document.querySelectorAll<HTMLButtonElement>('.sch-menu-card')
        expect(cards).toHaveLength(SHOWCASE_MODULES.length)
        cards.forEach(card => card.click())
        expect(select.mock.calls).toEqual(SHOWCASE_MODULES.map(mod => [mod.id]))
    } finally {
        menu.dispose()
    }
    expect(document.querySelector('.sch-menu')).toBeNull()
})

it('进入模块再返回时复用同一个菜单并重新显示', async () => {
    const menu = createShowcaseMenu(SHOWCASE_MODULES, vi.fn())
    try {
        const overlay = document.querySelector<HTMLElement>('.sch-menu')!
        menu.hide()
        await nextTick()
        expect(overlay.style.display).toBe('none')
        menu.show()
        await nextTick()
        expect(document.querySelector('.sch-menu')).toBe(overlay)
        expect(overlay.style.display).not.toBe('none')
    } finally {
        menu.dispose()
    }
})
