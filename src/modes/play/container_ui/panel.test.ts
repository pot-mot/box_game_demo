import {nextTick} from 'vue'
import {expect, it} from 'vitest'
import {addItem, createInventory} from '../../../inventory/index.ts'
import {createContainerPanel} from './panel.ts'

it('左栏始终绑定背包，右栏绑定当前箱子，双击双向转移并保留数量', async () => {
    const player = createInventory()
    const chest = createInventory(6, 4)
    const id = addItem(player, 'material_stone', 3).instanceId!
    addItem(chest, 'key_rusted', 1)
    const panel = createContainerPanel({getPlayerInventory: () => player})
    try {
        panel.open(chest)
        await nextTick()
        const columns = document.querySelectorAll<HTMLElement>('.container-panel__col')
        expect(Array.from(columns, col => col.dataset.side)).toEqual(['player', 'chest'])
        const [left, right] = columns
        const stone = (column: HTMLElement) => column.querySelector(`[data-instance-id="${id}"]`)
        expect(right.querySelector('[data-item="key_rusted"]')).not.toBeNull()
        stone(left)!.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}))
        await nextTick()
        expect(stone(left)).toBeNull()
        expect(chest.stacks.find(stack => stack.instanceId === id)?.count).toBe(3)
        stone(right)!.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}))
        await nextTick()
        expect(stone(right)).toBeNull()
        expect(player.stacks[0].count).toBe(3)
        panel.open(createInventory(6, 4))
        await nextTick()
        expect(stone(left)).not.toBeNull()
        expect(right.querySelector('[data-item]')).toBeNull()
    } finally {
        panel.destroy()
    }
})
