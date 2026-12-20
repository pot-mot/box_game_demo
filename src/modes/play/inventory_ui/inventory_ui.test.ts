import {Box3, Color, Mesh, MeshStandardMaterial} from 'three'
import {nextTick} from 'vue'
import {itemDetailRows} from './detail.ts'
import {bindInventoryTab, createInventoryPanel} from './panel.ts'
import {translate} from '../../../i18n/index.ts'
import {expect, it} from 'vitest'
import {createShowcaseInventory} from '../../showcase/modules/inventory.ts'
import {BODY_FORMS, HUMANOID_BODY_FORM} from '../../../entity/character/body_form/index.ts'
import {INVENTORY_CELL_PX as CELL, addItem, canEquipStack, createInventory, equipStack, findItemDef, inventoryEquipment, ITEM_DEFS, moveStack, shapeInfo, transferStack, tryUnequipSlot, removeAt} from '../../../inventory/index.ts'
import {layoutSlots} from '../equipment_ui/layout.ts'
import {PREVIEW_HEIGHT} from '../equipment_ui/constants.ts'
import {createItemModel} from './silhouette.ts'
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
        for (const left of [true, false]) {
            let bottom = 0
            for (const entry of entries.filter(entry => entry.left === left)) {
                expect(entry.y - entry.height / 2).toBeGreaterThanOrEqual(bottom - Number.EPSILON * PREVIEW_HEIGHT)
                bottom = entry.y + entry.height / 2
            }
            expect(bottom).toBeLessThanOrEqual(PREVIEW_HEIGHT)
        }
    }
    for (const def of ITEM_DEFS) {
        const model = createItemModel(def)
        expect(model.size.x, def.id).toBeGreaterThan(0)
        expect(model.size.y, def.id).toBeGreaterThan(0)
        const bounds = new Box3().setFromObject(model.group, true)
        expect(bounds.isEmpty(), def.id).toBe(false)
        expect(bounds.max.x, def.id).toBeGreaterThan(bounds.min.x)
        model.dispose()
    }
})

it('模型保留武器分色、同槽不同染色和箱体特性颜色', () => {
    const colors = (id: string) => {
        const model = createItemModel(findItemDef(id)!)
        const result = new Set<string>()
        model.group.traverseVisible(node => {
            if (!(node instanceof Mesh)) return
            const materials = Array.isArray(node.material) ? node.material : [node.material]
            for (const mat of materials) {
                if (mat instanceof MeshStandardMaterial && mat.color instanceof Color) result.add(mat.color.getHexString())
            }
        })
        model.dispose()
        return result
    }
    expect(colors('weapon_short_sword').size).toBeGreaterThan(1)
    expect(colors('limb_wolf_blue_head')).not.toEqual(colors('limb_wolf_red_head'))
    expect(colors('block_burning')).not.toEqual(colors('block_magnet'))
})


it('不同体形刷新后保留适用装备，人形预装不受排列顺序影响', () => {
    for (const form of Object.values(BODY_FORMS)) {
        for (const shuffle of [false, true]) {
            const inv = createShowcaseInventory(form, shuffle)
            if (form === HUMANOID_BODY_FORM) expect(Object.keys(inv.equipment)).toHaveLength(5)
            const wearable = inv.stacks.filter(stack => findItemDef(stack.defId)?.equipKind)
            expect(wearable.length).toBeGreaterThan(0)
            for (const stack of wearable) {
                expect(form.equipSlots.some(slot => canEquipStack(inv, stack.instanceId,
                    `${slot.kind}:${slot.bodyPart}`, {bodyFormId: form.id})), stack.defId).toBe(true)
            }
        }
    }
})

it('属性列表按类别读取武器、护甲、吐息和方块数据', () => {
    const rows = (id: string) => itemDetailRows(findItemDef(id)!)
    expect(rows('weapon_long_sword')).toContainEqual({label: translate('play.inventory.cells'), value: 4})
    expect(rows('armor_iron_plate').some(row => row.label.includes(translate('play.inventory.defense')))).toBe(true)
    expect(rows('item_breath_fireball').some(row => row.label === translate('character.range'))).toBe(true)
    expect(rows('block_common')).toContainEqual({label: translate('play.inventory.limit'), value: findItemDef('block_common')!.maxStack})
})

it('拖动时禁用不匹配的槽，不改变装备，单击才打开详情', async () => {
    const inv = createInventory()
    const id = addItem(inv, 'weapon_long_sword', 1).instanceId!
    const panel = createInventoryPanel({
        getInventory: () => inv,
        getSlots: () => HUMANOID_BODY_FORM.equipSlots,
        canEquip: (iid, slot) => canEquipStack(inv, iid, slot, {bodyFormId: HUMANOID_BODY_FORM.id}),
        onMove: (iid, placement) => moveStack(inv, iid, placement),
        onEquip: (iid, slot) => equipStack(inv, iid, slot),
        onUnequip: slot => tryUnequipSlot(inv, slot),
        onEquipmentChanged: () => panel.refresh(),
        onDrop: () => { throw new Error('不应触发丢弃') },
    })
    try {
        panel.setVisible(true)
        await nextTick()
        const item = document.querySelector<HTMLElement>(`[data-instance-id="${id}"]`)!
        expect(item.querySelector('.item-silhouette.is-rotatable')).toBeNull()
        const head = document.querySelector<HTMLButtonElement>('[data-slot="armor:head"]')!
        const hand = document.querySelector<HTMLButtonElement>('[data-slot="weapon:main_hand"]')!
        const initial = new Map([['weapon:main_hand', {x: 100, y: 120}]] as const)
        panel.setAnchors(initial, initial)
        await nextTick()
        const position = hand.style.cssText
        panel.setAnchors(new Map([['weapon:main_hand', {x: 400, y: 460}]]), initial)
        await nextTick()
        expect(hand.style.cssText).toBe(position)
        expect(document.querySelector('.inv-panel__links line')?.getAttribute('x2')).toBe('400')
        const pointer = (event: string, x = 0) => item.dispatchEvent(new PointerEvent(event, {bubbles: true, clientX: x}))
        pointer('pointerdown')
        await nextTick()
        expect(head.disabled).toBe(true)
        expect(hand.disabled).toBe(false)
        expect(inv.equipment).toEqual({})
        pointer('pointermove', CELL)
        pointer('pointerup', CELL)
        await nextTick()
        expect(head.disabled).toBe(false)
        expect(document.querySelector('.inv-panel__detail')).toBeNull()
        pointer('pointerdown')
        pointer('pointerup')
        await nextTick()
        expect(document.querySelectorAll('.inv-panel__grid-wrap .inv-panel__detail dt').length).toBeGreaterThan(3)
        expect(document.querySelector('.inv-panel__detail .is-rotatable')?.getAttribute('data-model')).toBe('weapon_long_sword')
        expect(document.querySelector('.inv-panel__detail-title')?.textContent).not.toContain('×1')
        expect(document.querySelector('.inv-panel__stats')?.textContent).not.toContain(translate('play.inventory.limit'))
        const rotate = () => document.querySelector<HTMLButtonElement>('[data-action="rotate"]')
        const before = inv.stacks[0].grid!
        rotate()!.click()
        await nextTick()
        expect(inv.stacks[0].grid).toEqual({...before, rot: 1})
        expect(document.querySelector('.inv-panel__detail')).toBeNull()
        pointer('pointerdown')
        pointer('pointerup')
        await nextTick()
        const handAction = (slot: string) => document.querySelector<HTMLButtonElement>(`[data-equip-slot="weapon:${slot}"]`)!
        expect(handAction('main_hand').disabled).toBe(false)
        handAction('off_hand').click()
        await nextTick()
        expect(inv.equipment).toEqual({'weapon:off_hand': id})
        expect(document.querySelector('.inv-panel__detail')).toBeNull()
        const offhand = document.querySelector<HTMLButtonElement>('[data-slot="weapon:off_hand"]')!
        expect(offhand.querySelector('.inv-panel__slot-label + .inv-panel__slot-model + .inv-panel__slot-name')).not.toBeNull()
        expect(offhand.querySelector('.item-silhouette')?.getAttribute('data-model')).toBe('weapon_long_sword')
        expect(offhand.querySelector('.is-rotatable')).toBeNull()
        offhand.click()
        await nextTick()
        expect(document.querySelector('.inv-panel__detail .is-rotatable')?.getAttribute('data-model')).toBe('weapon_long_sword')
        expect(inv.equipment).toEqual({'weapon:off_hand': id})
        expect(document.querySelector('.inv-panel__stats dd')?.textContent).toBe(translate('equip_slot.off_hand'))
        expect(handAction('off_hand')).toBeNull()
        expect(rotate()).toBeNull()
        handAction('main_hand').click()
        await nextTick()
        expect(inv.equipment).toEqual({'weapon:main_hand': id})
        expect(offhand.querySelector('canvas')).toBeNull()
        expect(hand.querySelector('[data-model="weapon_long_sword"]')).not.toBeNull()
        expect(inv.stacks).toHaveLength(1)
    } finally {
        panel.destroy()
    }
})

it('画布聚焦时 Tab 每次按下只切换一次，表单和销毁后不接管按键', () => {
    let toggles = 0
    const unbind = bindInventoryTab(() => { toggles++ })
    const canvas = document.createElement('canvas')
    canvas.tabIndex = 0
    const select = document.createElement('select')
    document.body.append(canvas, select)
    const press = (repeat = false) => document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {code: 'Tab', bubbles: true, cancelable: true, repeat}),
    )
    try {
        canvas.focus()
        expect(document.activeElement).toBe(canvas)
        expect(press()).toBe(false)
        press(true)
        expect(toggles).toBe(1)
        select.focus()
        expect(press()).toBe(true)
        expect(toggles).toBe(1)
        select.blur()
        press()
        expect(toggles).toBe(2)
        unbind()
        press()
        expect(toggles).toBe(2)
    } finally {
        unbind()
        canvas.remove()
        select.remove()
    }
})

it('没有连续空格时提示卸装失败，腾出空间后重试成功并清除提示', async () => {
    const inv = createInventory(1, 3)
    const sword = addItem(inv, 'weapon_short_sword', 1).instanceId!
    expect(equipStack(inv, sword, 'weapon:main_hand')).toBe(true)
    const stone = addItem(inv, 'material_stone', 1).instanceId!
    let changes = 0
    const panel = createInventoryPanel({
        getInventory: () => inv,
        getSlots: () => HUMANOID_BODY_FORM.equipSlots,
        canEquip: (id, slot) => canEquipStack(inv, id, slot),
        onMove: (id, placement) => moveStack(inv, id, placement),
        onEquip: (id, slot) => equipStack(inv, id, slot),
        onUnequip: slot => tryUnequipSlot(inv, slot),
        onEquipmentChanged: () => { changes++ },
        onDrop: id => { removeAt(inv, id) },
    })
    try {
        panel.setVisible(true)
        await nextTick()
        const button = document.querySelector<HTMLButtonElement>('[data-slot="weapon:main_hand"]')!
        const alert = () => document.querySelector('.inv-panel [role="alert"]')
        const unequip = () => document.querySelector<HTMLButtonElement>('[data-action="unequip"]')!
        button.click()
        await nextTick()
        expect(alert()).toBeNull()
        expect(changes).toBe(0)
        expect(inv.equipment['weapon:main_hand']).toBe(sword)
        expect(document.querySelector('.inv-panel__detail .dc-btn--danger')).toBeNull()
        unequip().click()
        await nextTick()
        expect(alert()?.textContent).toContain(translate('play.inventory.unequip_full'))
        expect(inv.equipment['weapon:main_hand']).toBe(sword)
        expect(changes).toBe(0)
        removeAt(inv, stone)
        panel.refresh()
        await nextTick()
        expect(alert()).toBeNull()
        button.click()
        await nextTick()
        unequip().click()
        await nextTick()
        expect(document.querySelector('.inv-panel__detail')).toBeNull()
        expect(inv.equipment['weapon:main_hand']).toBeUndefined()
        expect(inv.stacks[0].grid).toBeDefined()
        expect(changes).toBe(1)
        expect(alert()).toBeNull()
    } finally {
        panel.destroy()
    }
})
