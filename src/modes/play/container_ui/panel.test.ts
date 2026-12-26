import {nextTick, ref} from 'vue'
import {expect, it, vi} from 'vitest'
import {CONTAINER_DETAIL_DELAY_MS} from '../inventory_ui/constants.ts'
import {addItem, createInventory} from '../../../inventory/index.ts'
import {createContainerPanel} from './panel.ts'

it('容器保留共享背包，切换箱子时取消旧拖拽并刷新当前物品', async () => {
    const player = createInventory()
    const first = createInventory()
    const second = ref(createInventory())
    addItem(first, 'key_rusted', 1)
    const panel = createContainerPanel({getPlayerInventory: () => player})
    const right = () => document.querySelector<HTMLElement>('[data-side="chest"] [data-instance-id]')
    try {
        panel.open(first)
        await nextTick()
        right()!.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))
        await nextTick()
        expect(document.querySelector('.container-panel__ghost')?.getAttribute('data-item')).toBe('key_rusted')
        panel.open(second.value)
        await nextTick()
        expect(document.querySelector('.container-panel__ghost')).toBeNull()
        expect(right()).toBeNull()
        addItem(second.value, 'material_stone', 4)
        panel.refresh()
        await nextTick()
        right()!.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}))
        await nextTick()
        expect(second.value.stacks).toHaveLength(0)
        expect(first.stacks[0].defId).toBe('key_rusted')
        expect(player.stacks[0]).toMatchObject({defId: 'material_stone', count: 4})
        panel.close()
        await nextTick()
        expect(right()).toBeNull()
    } finally {
        panel.destroy()
    }
})

it('双击与跨栏拖拽都能补满无空格的同类堆，余数留在原栏', async () => {
    const player = createInventory(1, 1)
    const chest = createInventory(1, 1)
    addItem(player, 'material_stone', 10)
    addItem(chest, 'material_stone', 60)
    const panel = createContainerPanel({getPlayerInventory: () => player})
    try {
        panel.open(chest)
        await nextTick()
        const left = document.querySelector('[data-side="player"] [data-instance-id]')!
        left.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}))
        await nextTick()
        expect([player.stacks[0].count, chest.stacks[0].count]).toEqual([6, 64])
        const right = document.querySelector('[data-side="chest"] [data-instance-id]')!
        const host = document.querySelector('[data-side="chest"] .container-panel__grid-wrap')!
        vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 44, 44))
        for (const viewport of document.querySelectorAll('.container-panel__viewport')) {
            vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 150, 50))
        }
        right.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, clientX: 110, clientY: 10}))
        window.dispatchEvent(new PointerEvent('pointermove', {clientX: 10, clientY: 10}))
        await nextTick()
        expect(document.querySelector('.container-panel__ghost.is-valid')).not.toBeNull()
        window.dispatchEvent(new PointerEvent('pointerup', {clientX: 10, clientY: 10}))
        await nextTick()
        expect([player.stacks[0].count, chest.stacks[0].count]).toEqual([64, 6])
    } finally {
        vi.restoreAllMocks()
        panel.destroy()
    }
})

it('两侧详情原位旋转各自的物品，重叠或越界时保持原位并提示', async () => {
    vi.useFakeTimers()
    const player = createInventory(3, 3)
    const chest = createInventory(1, 3)
    addItem(player, 'weapon_short_sword', 1)
    addItem(player, 'material_stone', 1)
    addItem(chest, 'weapon_short_sword', 1)
    const onChanged = vi.fn()
    const panel = createContainerPanel({getPlayerInventory: () => player, onChanged})
    const open = async (side: string) => {
        const col = document.querySelector(`[data-side="${side}"]`)!
        const item = col.querySelector('[data-item="weapon_short_sword"]')!
        item.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))
        item.dispatchEvent(new PointerEvent('pointerup', {bubbles: true}))
        vi.advanceTimersByTime(CONTAINER_DETAIL_DELAY_MS)
        await nextTick()
        col.querySelector<HTMLButtonElement>('[data-action="rotate"]')!.click()
        await nextTick()
        expect(col.querySelector('[role="alert"]')).not.toBeNull()
    }
    try {
        panel.open(chest)
        await nextTick()
        await open('chest')
        await open('player')
        expect(onChanged).not.toHaveBeenCalled()
        expect(chest.stacks[0].grid?.rot).toBe(0)
        expect(player.stacks[0].grid?.rot).toBe(0)
    } finally {
        panel.destroy()
        vi.useRealTimers()
    }
})

it('两栏单击在来源面板显示详情，按数量双向移出，部分容纳后满堆拒绝继续转入', async () => {
    vi.useFakeTimers()
    const player = createInventory(1, 1)
    const chest = createInventory()
    addItem(player, 'material_stone', 64)
    const onChanged = vi.fn()
    const panel = createContainerPanel({getPlayerInventory: () => player, onChanged})
    const select = async (side: string) => {
        const column = document.querySelector(`[data-side="${side}"]`)!
        const item = column.querySelector('[data-instance-id]')!
        item.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))
        item.dispatchEvent(new PointerEvent('pointerup', {bubbles: true}))
        vi.advanceTimersByTime(CONTAINER_DETAIL_DELAY_MS)
        await nextTick()
        const detail = column.querySelector('.inv-panel__detail')!
        expect(detail.querySelector('.is-rotatable')?.getAttribute('data-model')).toBe('material_stone')
        expect(detail.querySelector('dt')).not.toBeNull()
        expect(document.querySelectorAll('.inv-panel__detail')).toHaveLength(1)
        const input = detail.querySelector('input')!
        const button = detail.querySelector<HTMLButtonElement>('.dc-btn--primary')!
        const setCount = async (count: string) => {
            input.value = count
            input.dispatchEvent(new Event('input', {bubbles: true}))
            await nextTick()
        }
        return {input, button, setCount}
    }
    try {
        panel.open(chest)
        await nextTick()
        const left = await select('player')
        expect(left.input.value).toBe('64')
        for (const invalid of ['', '0', '1.5', '65']) {
            await left.setCount(invalid)
            expect(left.button.disabled).toBe(true)
        }
        await left.setCount('4')
        left.button.click()
        await nextTick()
        expect(player.stacks[0].count).toBe(60)
        expect(chest.stacks[0].count).toBe(4)
        expect(document.querySelector('.inv-panel__detail')).toBeNull()
        addItem(chest, 'material_stone', 2)
        panel.refresh()
        await nextTick()
        const right = await select('chest')
        await right.setCount('5')
        right.button.click()
        await nextTick()
        expect(player.stacks[0].count).toBe(64)
        expect(chest.stacks[0].count).toBe(2)
        const retry = await select('chest')
        retry.button.click()
        await nextTick()
        expect(document.querySelector('[role="alert"]')).not.toBeNull()
        expect(onChanged).toHaveBeenCalledTimes(2)
        for (const side of ['player', 'chest']) {
            await select(side)
            document.querySelector<HTMLButtonElement>('[data-action="rotate"]')!.click()
            await nextTick()
            expect(document.querySelector('.inv-panel__detail')).toBeNull()
        }
        expect(player.stacks[0].grid?.rot).toBe(1)
        expect(chest.stacks[0].grid?.rot).toBe(1)
        expect(onChanged).toHaveBeenCalledTimes(4)
    } finally {
        panel.destroy()
        vi.useRealTimers()
    }
})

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
