import {describe, it, expect, beforeEach} from 'vitest'
import {renderInventoryGrid} from './grid_render.ts'
import {addItem, createInventory} from '../../../inventory/index.ts'

describe('背包网格渲染', () => {
    beforeEach(() => {
        document.body.innerHTML = ''
    })

    it('每个物品渲染模型画布（背包 / 容器共用）', () => {
        const inv = createInventory()
        addItem(inv, 'weapon_short_sword', 1)
        addItem(inv, 'material_stone', 3)
        const host = document.createElement('div')
        document.body.appendChild(host)

        renderInventoryGrid(host, {getInventory: () => inv, onItemPointerDown: () => {}})

        const views = host.querySelectorAll('canvas.item-silhouette')
        expect(Array.from(views, view => view.getAttribute('data-model'))).toEqual(['weapon_short_sword', 'material_stone'])
        expect(host.querySelector('use')).toBeNull()
        const weapon = host.querySelector<HTMLElement>('[data-item="weapon_short_sword"]')
        expect(weapon?.title).not.toContain('×1')
        expect(weapon?.querySelector('.inv-grid__count')).toBeNull()
        expect(host.querySelector<HTMLElement>('[data-item="material_stone"]')?.title).toContain('×3')
    })

    it('堆叠数量大于 1 时显示数量角标', () => {
        const inv = createInventory()
        addItem(inv, 'material_stone', 3)
        const host = document.createElement('div')
        document.body.appendChild(host)

        renderInventoryGrid(host, {getInventory: () => inv, onItemPointerDown: () => {}})

        const item = host.querySelector<HTMLElement>('[data-instance-id]')
        expect(item?.textContent).toContain('3')
    })
})
