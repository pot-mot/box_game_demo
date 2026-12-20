import {expect, it} from 'vitest'
import {createShowcaseInventory} from '../../showcase/modules/inventory.ts'
import {BODY_FORMS, HUMANOID_BODY_FORM} from '../../../entity/character/body_form/index.ts'
import {INVENTORY_CELL_PX as CELL, addItem, createInventory, equipStack, findItemDef, inventoryEquipment, ITEM_DEFS, moveStack, shapeInfo, transferStack} from '../../../inventory/index.ts'
import {layoutSlots} from '../equipment_ui/layout.ts'
import {itemSilhouette} from './silhouette.ts'
import {footprint} from './footprint.ts'

it('展示背包的每一占格只属于一个实例，旋转和缺角匹配显示', () => {
    const inv = createShowcaseInventory()
    const cells = new Set<number>()
    for (const stack of inv.stacks) {
        if (!stack.grid) continue
        const {x, y, rot} = stack.grid
        const shape = findItemDef(stack.defId)!.shape
        const info = shapeInfo(shape, rot)
        const {style} = footprint(shape, rot)
        expect(style.width).toBe(info.w * CELL + 'px')
        expect(style.height).toBe(info.h * CELL + 'px')
        info.mask.forEach((row, dy) => row.forEach((taken, dx) => {
            expect(style.clipPath.includes('M' + dx * CELL + ' ' + dy * CELL + 'H')).toBe(taken)
            if (!taken) return
            const cell = (y + dy) * inv.width + x + dx
            expect(cells.has(cell)).toBe(false)
            cells.add(cell)
        }))
    }
    expect(cells.size).toBeGreaterThan(90)
})

it('占用格拒绝移动和跨栏落位，未占用缺角可放置', () => {
    const inv = createInventory()
    addItem(inv, 'weapon_crossbow', 1)
    const id = addItem(inv, 'material_stone', 1).instanceId!
    expect(moveStack(inv, id, {x: 0, y: 1, rot: 0})).toBe(true)
    expect(moveStack(inv, id, {x: 1, y: 1, rot: 0})).toBe(false)
    const chest = createInventory()
    addItem(chest, 'key_rusted', 1)
    expect(transferStack(inv, chest, id, {x: 0, y: 0, rot: 0})).toBe(false)
    expect(chest.stacks).toHaveLength(1)
})

it('副手不覆盖主手，同一实例换手后只占一槽', () => {
    const inv = createInventory()
    const id = addItem(inv, 'weapon_long_sword', 1).instanceId!
    equipStack(inv, id, 'weapon:main_hand')
    equipStack(inv, id, 'weapon:off_hand')
    expect(inventoryEquipment(inv, HUMANOID_BODY_FORM.equipSlots).weapon).toEqual({off_hand: 'long_sword'})
})

it('所有体形的同部位槽位分开，全部目录剪影可用', () => {
    for (const form of Object.values(BODY_FORMS)) {
        const entries = layoutSlots(form.equipSlots, new Map())
        expect(new Set(entries.map(e => [e.x, e.y].join())).size).toBe(form.equipSlots.length)
    }
    for (const def of ITEM_DEFS) {
        expect(itemSilhouette(def).path, def.id).toMatch(/^M/)
    }
})
