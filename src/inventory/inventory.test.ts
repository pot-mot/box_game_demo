import {describe, it, expect, vi} from 'vitest'
import {pieceWeight} from '../character/equipment/load.ts'
import {addItem, canEquipStack, inventoryLoad, createInventory, equipStack, unequipSlot, tryUnequipSlot, removeAt, inventoryToSave, inventoryFromSave, createInstanceId, transferStack, inventoryForEditedPlayer, seedInventoryEquipment, inventoryEquipment} from './inventory.ts'
import type {EquipSlotDef} from '../character/equipment/types.ts'

it('快速换装和卸装只在掉落成功后移除放不下的旧装备', () => {
    const inv = createInventory()
    const old = addItem(inv, 'weapon_long_sword', 1).instanceId!
    expect(equipStack(inv, old, 'weapon:main_hand')).toBe(true)
    inv.width = inv.height = 1
    const grenade = addItem(inv, 'weapon_grenade', 1).instanceId!
    const drop = vi.fn<(stack: {readonly instanceId: string}) => boolean>(() => false)
    const before = structuredClone(inv)
    expect(equipStack(inv, grenade, 'weapon:main_hand', {dropDisplaced: drop})).toBe(false)
    expect(inv).toEqual(before)
    drop.mockReturnValue(true)
    expect(equipStack(inv, grenade, 'weapon:main_hand', {dropDisplaced: drop})).toBe(true)
    expect(drop.mock.lastCall?.[0]).toMatchObject({instanceId: old})
    const blocker = addItem(inv, 'key_rusted', 1).instanceId!
    drop.mockReturnValue(false)
    expect(tryUnequipSlot(inv, 'weapon:main_hand', drop)).toBe('full')
    expect(inv.equipment['weapon:main_hand']).toBe(grenade)
    drop.mockReturnValue(true)
    expect(tryUnequipSlot(inv, 'weapon:main_hand', drop)).toBe('ok')
    expect(inv.stacks.map(stack => stack.instanceId)).toEqual([blocker])
})

it('旧档保留原始容量、坐标和占格，新物品使用当前占格', () => {
    const bag = inventoryFromSave({
        width: 1, height: 1, equipment: {},
        items: [{instanceId: 'old-limb', defId: 'limb_orc_legs', count: 1, grid: {x: 0, y: 0, rot: 0}}],
    })
    expect(bag).toMatchObject({width: 1, height: 1, stacks: [{
        instanceId: 'old-limb', legacyFootprint: true, grid: {x: 0, y: 0, rot: 0},
    }]})
    expect(inventoryFromSave(inventoryToSave(bag))).toEqual(bag)
    const newBag = createInventory(1, 1)
    expect(addItem(newBag, 'limb_orc_legs', 1).ok).toBe(false)
    const chest = createInventory(1, 1)
    expect(transferStack(bag, chest, 'old-limb')).toBe(true)
    expect(chest.stacks[0].legacyFootprint).toBe(true)
    const largerBag = createInventory()
    expect(addItem(largerBag, 'limb_orc_legs', 1).ok).toBe(true)
    const saved = inventoryToSave(largerBag)
    expect(saved.items[0].legacyFootprint).toBe(false)
    expect(inventoryFromSave(saved)).toEqual(largerBag)
})

describe('装备负重预检与提交', () => {
    it('只统计已装备物品，替换时扣除原槽，满载换手不重复计重，拒绝后背包不变', () => {
        const inv = createInventory()
        const sword = addItem(inv, 'weapon_long_sword', 1).instanceId!
        const spare = addItem(inv, 'weapon_long_sword', 1).instanceId!
        const helm = addItem(inv, 'armor_iron_helmet', 1).instanceId!
        const capacity = pieceWeight('weapon', 'long_sword')
        const context = {loadCapacity: capacity}
        expect(inventoryLoad(inv).weight).toBe(0)
        expect(equipStack(inv, sword, 'weapon:main_hand', context)).toBe(true)
        expect(canEquipStack(inv, spare, 'weapon:main_hand', context)).toBe(true)
        expect(equipStack(inv, spare, 'weapon:main_hand', context)).toBe(true)
        expect(equipStack(inv, spare, 'weapon:off_hand', context)).toBe(true)
        expect(inventoryLoad(inv).weight).toBe(capacity)
        const before = structuredClone(inv)
        expect(canEquipStack(inv, helm, 'armor:head', context)).toBe(false)
        expect(equipStack(inv, helm, 'armor:head', context)).toBe(false)
        expect(inv).toEqual(before)
    })

    it('旧档超重时保留装备，允许逐步减重', () => {
        const inv = createInventory()
        const sword = addItem(inv, 'weapon_long_sword', 1).instanceId!
        const helm = addItem(inv, 'armor_iron_helmet', 1).instanceId!
        equipStack(inv, sword, 'weapon:main_hand')
        equipStack(inv, helm, 'armor:head')
        const context = {loadCapacity: pieceWeight('weapon', 'long_sword') / 2}
        const restored = inventoryFromSave(inventoryToSave(inv), context)
        expect(restored.equipment).toEqual(inv.equipment)
        expect(unequipSlot(restored, 'armor:head')).toBe(true)
        expect(equipStack(restored, helm, 'armor:head', context)).toBe(false)
    })
})

describe('背包增删与堆叠', () => {
    it('可堆叠材料合并到未满堆叠', () => {
        const inv = createInventory()
        expect(addItem(inv, 'material_stone', 3).ok).toBe(true)
        expect(addItem(inv, 'material_stone', 2).ok).toBe(true)
        expect(inv.stacks.length).toBe(1)
        expect(inv.stacks[0].count).toBe(5)
    })

    it.each([
        ['material_stone', 64],
        ['block_common', 64],
        ['block_water', 64],
        ['consumable_flask', 20],
        ['weapon_short_sword', 1],
        ['armor_iron_helmet', 1],
        ['limb_wolf_blue_head', 1],
        ['item_breath_fireball', 1],
        ['key_rusted', 1],
    ] as const)('%s 新增时拆堆，旧档超限时截断', (defId, limit) => {
        const inv = createInventory()
        expect(addItem(inv, defId, limit + 1).ok).toBe(true)
        expect(inv.stacks.map(stack => stack.count)).toEqual([limit, 1])
        expect(new Set(inv.stacks.map(stack => stack.instanceId)).size).toBe(2)
        const restored = inventoryFromSave({
            width: 8, height: 6, equipment: {},
            items: [{instanceId: 'old', defId, count: 99, grid: {x: 0, y: 0, rot: 0}}],
        })
        expect(restored.stacks).toHaveLength(1)
        expect(restored.stacks[0]).toMatchObject({instanceId: 'old', count: limit})
    })

    it('拾取仍要求整批容纳，双击转移则补满目标并原位保留余数', () => {
        const bag = createInventory(1, 1)
        const chest = createInventory()
        addItem(bag, 'material_stone', 63)
        const id = addItem(chest, 'material_stone', 2).instanceId!
        expect(addItem(bag, 'material_stone', 2).ok).toBe(false)
        expect(bag.stacks[0].count).toBe(63)
        const grid = chest.stacks[0].grid
        expect(transferStack(chest, bag, id)).toBe(true)
        expect(bag.stacks[0].count).toBe(64)
        expect(chest.stacks[0]).toMatchObject({instanceId: id, count: 1, grid})
        expect(transferStack(chest, bag, id)).toBe(false)
        removeAt(bag, bag.stacks[0].instanceId, 1)
        expect(transferStack(chest, bag, id)).toBe(true)
        expect(bag.stacks[0].count).toBe(64)
        expect(chest.stacks).toHaveLength(0)
    })

    it('拖入指定同类堆时优先补该堆，再补其他堆，余数自动寻找空位', () => {
        const bag = createInventory()
        const chest = createInventory(3, 1)
        addItem(chest, 'material_stone', 126)
        removeAt(chest, chest.stacks[0].instanceId, 3)
        const target = chest.stacks[1].grid!
        const first = addItem(bag, 'material_stone', 3).instanceId!
        expect(transferStack(bag, chest, first, target)).toBe(true)
        expect(chest.stacks.map(s => s.count)).toEqual([62, 64])
        const second = addItem(bag, 'material_stone', 7).instanceId!
        expect(transferStack(bag, chest, second, target)).toBe(true)
        expect(chest.stacks.map(s => s.count)).toEqual([64, 64, 5])
        expect(chest.stacks[2]).toMatchObject({instanceId: second, grid: {x: 2, y: 0}})
        expect(bag.stacks).toHaveLength(0)
    })

    it('拆堆拒绝非法数量，成功后保留源实例并为新堆分配独立标识', () => {
        const bag = createInventory()
        const chest = createInventory(1, 1)
        const id = addItem(bag, 'material_stone', 5).instanceId!
        addItem(chest, 'material_stone', 63)
        for (const count of [0, -1, 1.5, NaN, Infinity, 6]) {
            expect(transferStack(bag, chest, id, count)).toBe(false)
            expect(bag.stacks[0].count).toBe(5)
            expect(chest.stacks[0].count).toBe(63)
        }
        expect(transferStack(bag, chest, id, 2)).toBe(true)
        expect(chest.stacks[0].count).toBe(64)
        const other = createInventory()
        expect(transferStack(bag, other, id, 3)).toBe(true)
        expect(bag.stacks[0]).toMatchObject({instanceId: id, count: 1})
        expect(other.stacks[0].instanceId).not.toBe(id)
        expect(other.stacks[0].count).toBe(3)
    })

    it('武器不可堆叠，逐件占格', () => {
        const inv = createInventory()
        addItem(inv, 'weapon_long_sword', 1)
        addItem(inv, 'weapon_long_sword', 1)
        expect(inv.stacks.length).toBe(2)
    })

    it('未知 defId 拒绝添加', () => {
        const inv = createInventory()
        expect(addItem(inv, 'no_such_item', 1)).toEqual({ok: false, reason: 'unknown'})
    })

    it('背包塞满后添加失败并回滚已加入堆叠', () => {
        const inv = createInventory(1, 1)
        addItem(inv, 'material_stone', 1)
        const result = addItem(inv, 'weapon_short_sword', 1)
        expect(result.ok).toBe(false)
        expect(inv.stacks.length).toBe(1)
    })
})

describe('装备与卸下', () => {
    it('武器装备到主手、护甲装备到对应槽位', () => {
        const inv = createInventory()
        const w = addItem(inv, 'weapon_long_sword', 1).instanceId!
        const a = addItem(inv, 'armor_iron_helmet', 1).instanceId!
        expect(equipStack(inv, w, 'weapon:main_hand')).toBe(true)
        expect(equipStack(inv, a, 'armor:head')).toBe(true)
        expect(inv.equipment['weapon:main_hand']).toBe(w)
        expect(inv.equipment['armor:head']).toBe(a)
        expect(inv.stacks.find(s => s.instanceId === w)?.grid).toBeUndefined()
    })

    it('护甲不能装备到错误槽位', () => {
        const inv = createInventory()
        const a = addItem(inv, 'armor_iron_helmet', 1).instanceId!
        expect(equipStack(inv, a, 'armor:legs')).toBe(false)
    })

    it('卸下后回到背包格位', () => {
        const inv = createInventory()
        const w = addItem(inv, 'weapon_long_sword', 1).instanceId!
        equipStack(inv, w, 'weapon:main_hand')
        expect(unequipSlot(inv, 'weapon:main_hand')).toBe(true)
        expect(inv.equipment['weapon:main_hand']).toBeUndefined()
        expect(inv.stacks.find(s => s.instanceId === w)?.grid).toBeDefined()
    })

    it('移除装备中的物品同步清理装备映射', () => {
        const inv = createInventory()
        const w = addItem(inv, 'weapon_long_sword', 1).instanceId!
        equipStack(inv, w, 'weapon:main_hand')
        removeAt(inv, w)
        expect(inv.equipment['weapon:main_hand']).toBeUndefined()
    })
})

describe('背包存档往返', () => {
    it('合法背包往返保持结构与装备', () => {
        const inv = createInventory(6, 4)
        const w = addItem(inv, 'weapon_long_sword', 1, () => 'w1').instanceId!
        addItem(inv, 'material_stone', 4, () => 'm1')
        equipStack(inv, w, 'weapon:main_hand')
        const restored = inventoryFromSave(inventoryToSave(inv))
        expect(restored.width).toBe(6)
        expect(restored.equipment['weapon:main_hand']).toBe('w1')
        expect(restored.stacks.find(s => s.instanceId === 'm1')?.count).toBe(4)
    })

    it('未知 defId / 非法格位安全回退，不抛错', () => {
        const data = {
            width: 4,
            height: 4,
            items: [
                {instanceId: 'x', defId: 'no_such', count: 1},
                {instanceId: 'y', defId: 'material_stone', count: 1, grid: {x: 99, y: 99, rot: 9}},
            ],
            equipment: {},
        }
        const inv = inventoryFromSave(data)
        expect(inv.stacks.some(s => s.defId === 'no_such')).toBe(false)
        /* 非法格位物品被重新自动归位（而非丢弃） */
        expect(inv.stacks.find(s => s.instanceId === 'y')?.grid).toBeDefined()
    })

    it('createInstanceId 生成唯一键', () => {
        expect(createInstanceId()).not.toBe(createInstanceId())
    })
})

describe('跨容器转移（箱子存取）', () => {
    it('背包 → 箱子 → 背包 往返保留实例与数量', () => {
        const bag = createInventory()
        const chest = createInventory(6, 4)
        const id = addItem(bag, 'weapon_long_sword', 1, () => 'w1').instanceId!
        expect(transferStack(bag, chest, id)).toBe(true)
        expect(bag.stacks.length).toBe(0)
        expect(chest.stacks.find(s => s.instanceId === id)?.grid).toBeDefined()
        expect(transferStack(chest, bag, id)).toBe(true)
        expect(chest.stacks.length).toBe(0)
        expect(bag.stacks.find(s => s.instanceId === id)?.grid).toBeDefined()
    })

    it('装备中的物品转移时解除装备映射', () => {
        const bag = createInventory()
        const chest = createInventory(6, 4)
        const id = addItem(bag, 'weapon_long_sword', 1, () => 'w1').instanceId!
        equipStack(bag, id, 'weapon:main_hand')
        expect(transferStack(bag, chest, id)).toBe(true)
        expect(bag.equipment['weapon:main_hand']).toBeUndefined()
        expect(chest.stacks.some(s => s.instanceId === id)).toBe(true)
    })

    it('目标容器无空间时转移失败且源不变', () => {
        const bag = createInventory()
        const chest = createInventory(1, 1)
        addItem(chest, 'material_stone', 1)
        const id = addItem(bag, 'weapon_long_sword', 1, () => 'w1').instanceId!
        expect(transferStack(bag, chest, id)).toBe(false)
        expect(bag.stacks.some(s => s.instanceId === id)).toBe(true)
    })
})

describe('seedInventoryEquipment 初始装备同步', () => {
    const humanoidSlots: readonly EquipSlotDef[] = [
        {kind: 'weapon', bodyPart: 'main_hand', mountJointIds: []},
        {kind: 'weapon', bodyPart: 'off_hand', mountJointIds: []},
        {kind: 'armor', bodyPart: 'head', mountJointIds: []},
        {kind: 'armor', bodyPart: 'chest', mountJointIds: []},
        {kind: 'armor', bodyPart: 'arms', mountJointIds: []},
        {kind: 'armor', bodyPart: 'legs', mountJointIds: []},
    ]

    it('编辑后新玩家不继承旧背包，原玩家卸装后旧装备留在背包，指定装备不重复', () => {
        const inv = createInventory()
        const context = {bodyFormId: 'humanoid'}
        const equipped = {limb: {}, weapon: {main_hand: 'long_sword'}, armor: {head: 'iron_helmet'}}
        seedInventoryEquipment(inv, equipped, context)
        const saved = inventoryToSave(inv)
        expect(saved.items).toHaveLength(2)
        expect(inventoryForEditedPlayer(saved, undefined, context)).toBeUndefined()
        const empty = {limb: {}, weapon: {}, armor: {}}
        const edited = inventoryFromSave(inventoryForEditedPlayer(saved, empty, context))
        expect(edited.equipment).toEqual({})
        expect(edited.stacks.every(stack => stack.grid !== undefined)).toBe(true)
        const kept = inventoryForEditedPlayer(saved, equipped, context)!
        expect(kept.equipment).toEqual(saved.equipment)
        expect(kept.items).toHaveLength(2)
    })

    it('将角色出生预装同步进空背包装备槽，且不覆盖已有槽位', () => {
        const inv = createInventory()
        const initialEquipment = {
            limb: {},
            weapon: {main_hand: 'long_sword', off_hand: 'shield_medium'},
            armor: {head: 'iron_helmet', chest: 'leather_armor', legs: 'iron_greaves'},
        }
        const added = seedInventoryEquipment(inv, initialEquipment, {
            bodyFormId: 'humanoid',
            allowedSlots: humanoidSlots.map(s => `${s.kind}:${s.bodyPart}` as const),
        })
        expect(added).toBe(5)
        expect(inventoryEquipment(inv, humanoidSlots)).toEqual(initialEquipment)

        /* 再次调用不重复创建或覆盖已有槽位 */
        expect(seedInventoryEquipment(inv, {
            limb: {},
            weapon: {main_hand: 'short_sword'},
            armor: {},
        }, {
            bodyFormId: 'humanoid',
            allowedSlots: humanoidSlots.map(s => `${s.kind}:${s.bodyPart}` as const),
        })).toBe(0)
        expect(inventoryEquipment(inv, humanoidSlots).weapon.main_hand).toBe('long_sword')
    })
})

describe('龙吐息装备槽', () => {
    it('三件吐息物品只能装备到 breath 槽，且仅 wyvern 可装备', () => {
        const inv = createInventory()
        const fireball = addItem(inv, 'item_breath_fireball', 1, () => 'b1').instanceId!
        expect(equipStack(inv, fireball, 'weapon:breath', {bodyFormId: 'wolf'})).toBe(false)
        expect(equipStack(inv, fireball, 'weapon:breath', {bodyFormId: 'wyvern'})).toBe(true)
        expect(inv.equipment['weapon:breath']).toBe('b1')
        expect(unequipSlot(inv, 'weapon:breath')).toBe(true)
    })

    it('吐息物品不可进入主手 / 副手槽', () => {
        const inv = createInventory()
        const laser = addItem(inv, 'item_breath_laser', 1).instanceId!
        expect(equipStack(inv, laser, 'weapon:main_hand', {bodyFormId: 'wyvern'})).toBe(false)
    })
})
