import {expect, it} from 'vitest'
import {BODY_FORMS} from '../../../entity/character/body_form/index.ts'
import {addItem, createInventory, findItemDef, moveStack} from '../../../inventory/index.ts'
import {SCATTER_COUNT} from '../constants.ts'
import {scatterItems, createShowcaseInventory, resizeShowcaseChest, visibleSlots} from './inventory.ts'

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
