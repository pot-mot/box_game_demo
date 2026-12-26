import {expect, it, vi} from 'vitest'
import {nextTick, ref} from 'vue'
import {mountVue} from '../../../ui/mount.ts'
import InventoryHud from './InventoryHud.vue'
import {BODY_FORMS} from '../../../entity/character/body_form/index.ts'
import {addItem, createInventory, findItemDef, moveStack} from '../../../inventory/index.ts'
import {SCATTER_COUNT} from '../constants.ts'
import {scatterItems, createShowcaseInventory, resizeShowcaseChest, visibleSlots} from './inventory.ts'

it('背包展示的尺寸草稿只在应用时提交，再次编辑不会污染已应用设置', async () => {
    const settings = {width: 8, height: 6, chestWidth: 6, chestHeight: 4, hideLimbs: false}
    const onApply = vi.fn()
    const {host, unmount} = mountVue(InventoryHud, {
        forms: [], formId: ref('humanoid'), settings, onApply,
        moduleKey: ref('character.idle'), statusKey: ref('showcase.inventory.hint'),
        onToggleInventory: vi.fn(), onScatter: vi.fn(), onRefreshItems: vi.fn(), onChangeForm: vi.fn(),
    })
    const editWidth = async (width: number) => {
        host.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click()
        await nextTick()
        const input = host.querySelector<HTMLInputElement>('input[type="number"]')!
        input.value = String(width)
        input.dispatchEvent(new Event('input'))
    }
    try {
        await editWidth(9)
        expect(settings.width).toBe(8)
        expect(onApply).not.toHaveBeenCalled()
        host.querySelector('form')!.dispatchEvent(new Event('submit', {cancelable: true}))
        await nextTick()
        await editWidth(10)
        expect(onApply).toHaveBeenCalledExactlyOnceWith({...settings, width: 9})
    } finally {
        unmount()
    }
})

it('散落物分布在玩家前方，遵守体形、肢体开关及单堆数量限制', () => {
    for (const form of Object.values(BODY_FORMS)) {
        const positions = new Set<string>()
        const ids = scatterItems({drop: (defId, count, x, y, z) => {
            const def = findItemDef(defId)!
            expect(def.category).not.toBe('limb')
            expect(count).toBeGreaterThan(0)
            expect(count).toBeLessThanOrEqual(def.maxStack)
            expect(z).toBeLessThan(0)
            expect(y).toBe(0)
            positions.add([x, z].join())
            return {id: positions.size}
        }}, form, true, {x: 0, y: 0, z: 0}, 0)
        expect(new Set(ids).size).toBe(SCATTER_COUNT)
    }
})

it('所有体形共用肢体开关，刷新时保留尺寸并排除肢体物品', () => {
    for (const form of Object.values(BODY_FORMS)) {
        expect(visibleSlots(form, false)).toEqual(form.equipSlots)
        expect(visibleSlots(form, true)).toEqual(form.equipSlots.filter(slot => slot.kind !== 'limb'))
        for (const shuffle of [true, false]) {
            const inv = createShowcaseInventory(form, shuffle, {width: 9, height: 7, hideLimbs: true})
            expect([inv.width, inv.height]).toEqual([9, 7])
            expect(inv.stacks.some(stack => stack.grid)).toBe(true)
            expect(inv.stacks.some(stack => findItemDef(stack.defId)?.category === 'limb')).toBe(false)
        }
    }
    const tiny = createShowcaseInventory(undefined, true, {width: 1, height: 1, hideLimbs: true})
    expect(tiny.stacks.filter(stack => stack.grid)).toHaveLength(1)
})

it('箱子扩容保持位置，缩小时物品重新寻位，实例和数量保留', () => {
    const chest = createInventory(6, 4)
    const id = addItem(chest, 'material_stone', 5).instanceId!
    moveStack(chest, id, {x: 5, y: 3, rot: 0})
    const larger = resizeShowcaseChest(chest, 8, 5)
    expect(larger.stacks[0].grid).toEqual({x: 5, y: 3, rot: 0})
    const smaller = resizeShowcaseChest(larger, 5, 3)
    expect([smaller.width, smaller.height]).toEqual([5, 3])
    expect(smaller.stacks[0]).toMatchObject({instanceId: id, count: 5, grid: {x: 0, y: 0}})
})
