import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {setupCharacterEntities} from '../../../entity/character/physics/world.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {createInputRegistry} from '../../../input/registry.ts'
import {nextTick} from 'vue'
import {useInventoryItem} from './use_item.ts'
import {itemDetailRows} from './detail.ts'
import {bindInventoryTab, createInventoryPanel} from './panel.ts'
import {translate} from '../../../i18n/index.ts'
import {expect, it, vi} from 'vitest'
import {createShowcaseInventory} from '../../showcase/modules/inventory.ts'
import {BODY_FORMS, HUMANOID_BODY_FORM} from '../../../entity/character/body_form/index.ts'
import {INVENTORY_CELL_PX as CELL, addItem, canEquipStack, createInventory, equipStack, findItemDef, inventoryEquipment, moveStack, shapeInfo, transferStack, tryUnequipSlot, removeAt} from '../../../inventory/index.ts'
import {layoutSlots} from '../equipment_ui/layout.ts'
import {PREVIEW_HEIGHT} from '../equipment_ui/constants.ts'

it('展示背包的每一占格只属于一个实例', () => {
    const inv = createShowcaseInventory()
    const cells = new Set<number>()
    for (const stack of inv.stacks) {
        if (!stack.grid) continue
        const {x, y, rot} = stack.grid
        const shape = findItemDef(stack.defId)!.shape
        const info = shapeInfo(shape, rot)
        info.mask.forEach((row, dy) => row.forEach((taken, dx) => {
            if (!taken) return
            const cell = (y + dy) * inv.width + x + dx
            expect(cells.has(cell)).toBe(false)
            cells.add(cell)
        }))
    }
    expect(cells.size).toBeGreaterThan(0)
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

it('所有体形的同部位槽位分开', () => {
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

it('背包开启期间实时反映角色消耗和换装，关闭时不轮询，重开立即同步', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 0, 0)
    const actor = system.getAll()[0]!
    const inv = createInventory()
    let reads = 0
    const panel = createInventoryPanel({
        getInventory: () => inv,
        getCharacter: () => {
            reads++
            return actor
        },
        getSlots: () => HUMANOID_BODY_FORM.equipSlots,
        canEquip: (id, slot) => canEquipStack(inv, id, slot),
        onMove: (id, placement) => moveStack(inv, id, placement),
        onEquip: (id, slot) => equipStack(inv, id, slot),
        onUnequip: slot => tryUnequipSlot(inv, slot),
        onEquipmentChanged: () => panel.refresh(),
        onDrop: () => { throw new Error('不应触发丢弃') },
    })
    try {
        panel.setVisible(true)
        await nextTick()
        const {combat, stamina} = actor.state
        combat.health -= 1
        stamina.current -= 2
        system.updateCharacterConfig(actor.state.identity.id, {}, {weaponId: 'long_sword'})
        panel.refreshStats()
        await nextTick()
        const text = () => document.querySelector('.inv-panel')?.textContent
        expect(text()).toContain(`${combat.health} / ${combat.maxHealth}`)
        expect(text()).toContain(`${stamina.current} / ${stamina.max}`)
        expect(text()).toContain(`${combat.load.weight} / ${combat.load.capacity}`)
        panel.setVisible(false)
        const before = reads
        stamina.current = stamina.max
        panel.refreshStats()
        expect(reads).toBe(before)
        panel.setVisible(true)
        await nextTick()
        expect(text()).toContain(`${stamina.max} / ${stamina.max}`)
    } finally {
        panel.destroy()
        shared.world.free()
    }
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
        panel.setAnchors(new Map([['weapon:main_hand', {x: 400, y: 460}]]), initial)
        await nextTick()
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
        expect(offhand.querySelector('.inv-panel__slot-label')).toBeNull()
        expect(offhand.querySelector('.inv-panel__slot-name')).toBeNull()
        expect(offhand.querySelector('.inv-panel__slot-model')).not.toBeNull()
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

it('双击装备进出槽位，恢复药只在饮用生效后从所选堆扣一瓶', async () => {
    const input = createInputRegistry()
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 0, 0)
    const actor = system.getAll()[0]
    const inv = createInventory()
    const sword = addItem(inv, 'weapon_long_sword', 1).instanceId!
    const potion = addItem(inv, 'consumable_flask', 2).instanceId!
    let activate: (() => void) | undefined
    const panel = createInventoryPanel({
        getInventory: () => inv,
        getSlots: () => HUMANOID_BODY_FORM.equipSlots,
        getCharacter: () => actor,
        canEquip: (id, slot) => canEquipStack(inv, id, slot),
        onMove: (id, placement) => moveStack(inv, id, placement),
        onEquip: (id, slot) => equipStack(inv, id, slot),
        onQuickEquip: (id, slot) => equipStack(inv, id, slot),
        onUnequip: slot => tryUnequipSlot(inv, slot),
        onEquipmentChanged: () => panel.refresh(),
        onDrop: () => {},
        onUse: id => useInventoryItem(inv, id, () => actor, fn => { activate = fn; return true }, () => panel.refresh()),
    })
    const doubleClick = (selector: string) => {
        const element = document.querySelector(selector)
        expect(element).not.toBeNull()
        element?.dispatchEvent(new MouseEvent('dblclick', {bubbles: true}))
    }
    try {
        panel.setVisible(true)
        await nextTick()
        doubleClick(`[data-instance-id="${sword}"]`)
        expect(inv.equipment['weapon:main_hand']).toBe(sword)
        await nextTick()
        doubleClick('.inv-panel__slot.is-filled')
        expect(inv.equipment['weapon:main_hand']).toBeUndefined()

        const {combat} = actor.state
        combat.health = combat.maxHealth - 1
        await nextTick()
        doubleClick(`[data-instance-id="${potion}"]`)
        expect(inv.stacks.find(stack => stack.instanceId === potion)?.count).toBe(2)
        expect(combat.health).toBe(combat.maxHealth - 1)
        expect(activate).toBeDefined()
        activate?.()
        expect(inv.stacks.find(stack => stack.instanceId === potion)?.count).toBe(1)
        expect(combat.health).toBe(combat.maxHealth)

        inv.consumableSlots = ['', 'consumable_flask']
        panel.refresh()
        await nextTick()
        combat.health -= 1
        activate = undefined
        for (const code of ['KeyE', 'KeyR']) {
            window.dispatchEvent(new KeyboardEvent('keydown', {code}))
            window.dispatchEvent(new KeyboardEvent('keyup', {code}))
        }
        expect(activate).toBeDefined()
    } finally {
        panel.destroy()
        input.destroy()
    }
})

it('消耗品快捷槽支持拖放、详情携带与取消，HUD 仅显示对应按键', async () => {
    const input = createInputRegistry()
    const inv = createInventory()
    const potion = addItem(inv, 'consumable_flask', 3).instanceId!
    const other = addItem(inv, 'consumable_flask_small', 1).instanceId!
    const stone = addItem(inv, 'material_stone', 1).instanceId!
    const grid = inv.stacks.map(s => ({...s, grid: {...s.grid}}))
    const hud = document.createElement('div')
    document.body.append(hud)
    const use = vi.fn(() => true)
    const move = vi.fn(() => false)
    const panel = createInventoryPanel({
        consumableHost: hud, getInventory: () => inv, getSlots: () => HUMANOID_BODY_FORM.equipSlots,
        canEquip: () => false, onMove: move, onEquip: () => false, onUnequip: () => 'full',
        onEquipmentChanged: () => {}, onDrop: () => {}, onUse: use,
    })
    const item = (id: string) => document.querySelector<HTMLElement>(`[data-instance-id="${id}"]`)!
    const slot = (index: number) => document.querySelector<HTMLElement>(`[data-consumable-slot="${index}"]`)!
    const drag = async (id: string, index: number) => {
        item(id).dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0, pointerId: 4}))
        const event = {bubbles: true, pointerId: 4, clientX: 700, clientY: 200}
        slot(index).dispatchEvent(new PointerEvent('pointermove', event))
        slot(index).dispatchEvent(new PointerEvent('pointerup', event))
        await nextTick()
    }
    const detail = async (id: string) => {
        item(id).dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0}))
        item(id).dispatchEvent(new PointerEvent('pointerup', {bubbles: true}))
        await vi.waitFor(() => expect(document.querySelector('[data-action=carry]')).not.toBeNull(), {timeout: 2000})
        return document.querySelector<HTMLButtonElement>('[data-action=carry]')!
    }
    try {
        panel.setVisible(true)
        await nextTick()
        await drag(potion, 3)
        expect(inv.consumableSlots?.[3]).toBe('consumable_flask')
        await drag(stone, 3)
        expect(inv.consumableSlots?.[3]).toBe('consumable_flask')
        await drag(potion, 5)
        expect(inv.consumableSlots?.[3]).toBe('')
        expect(inv.consumableSlots?.[5]).toBe('consumable_flask')
        const cancel = await detail(potion)
        expect(cancel.textContent).toBe(translate('play.inventory.cancel_carry'))
        cancel.click()
        await nextTick()
        expect(inv.consumableSlots?.[5]).toBe('')
        const carry = await detail(potion)
        expect(carry.textContent).toBe(translate('play.inventory.carry'))
        carry.click()
        await nextTick()
        expect(inv.consumableSlots?.[5]).toBe('consumable_flask')
        await drag(other, 6)
        expect(inv.stacks).toEqual(grid)
        expect(move).not.toHaveBeenCalled()
        expect(use).not.toHaveBeenCalled()
        expect(document.querySelectorAll('[data-consumable-slot]')).toHaveLength(8)
        for (let i = 0; i < 8; i++) expect(slot(i).textContent?.trim()).toBe('')
        panel.setVisible(false)
        await nextTick()
        expect(hud.querySelectorAll('.inv-consumables__slot')).toHaveLength(2)
        expect(hud.querySelector('.inv-consumables__track')?.textContent?.trim()).toBe('')
        expect(hud.querySelector('.prev-key')?.textContent).toBe('Q')
        expect(hud.querySelector('.use-key')?.textContent).toBe('R')
        expect(hud.querySelector('.next-key')?.textContent).toBe('E')
        for (const code of ['KeyQ', 'KeyR']) {
            window.dispatchEvent(new KeyboardEvent('keydown', {code}))
            window.dispatchEvent(new KeyboardEvent('keyup', {code}))
        }
        expect(use).toHaveBeenCalledWith(potion)
    } finally {
        panel.destroy()
        hud.remove()
        input.destroy()
    }
})
