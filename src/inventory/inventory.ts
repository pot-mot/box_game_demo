import {canChangeLoad, loadOf, pieceWeight} from '../character/equipment/load.ts'
import type {EquipSlot, InventorySaveData, InventoryState, ItemStack, Placement, PlacementRot} from './types.ts'
import {CONSUMABLE_SLOT_COUNT, INVENTORY_DEFAULT_HEIGHT, INVENTORY_DEFAULT_WIDTH} from './types.ts'
import {
    EMPTY_EQUIPMENT_STATE,
    equipSlotKey,
    equipmentEntriesOf,
    parseEquipSlotKey,
    withEquipmentAt,
    type EquipKind,
    type EquipmentState,
    type EquipSlotDef,
} from '../character/equipment/types.ts'
import {findWeaponPreset} from '../character/weapon/catalog.ts'
import {breathModuleOf} from '../character/weapon/breath_module.ts'
import {findArmorPreset, findLimbPreset} from '../character/armor/catalog.ts'
import {ITEM_DEFS, findItemDef, itemFootprint, savedStackCount, type ItemDef} from './items.ts'
import {buildOccupancy, canPlace, findPlacement, shapeInfo} from './grid.ts'

let instanceCounter = 0

/** 生成物品实例 id（时间戳 + 自增，避免同帧冲突） */
export const createInstanceId = (): string =>
    `item_${Date.now().toString(36)}_${(instanceCounter++).toString(36)}`

export const createInventory = (
    width = INVENTORY_DEFAULT_WIDTH,
    height = INVENTORY_DEFAULT_HEIGHT,
): InventoryState => ({width, height, stacks: [], equipment: {}})

export const findStack = (inv: InventoryState, instanceId: string): ItemStack | undefined =>
    inv.stacks.find(s => s.instanceId === instanceId)

/** 背包是否持有至少 count 件指定 defId 物品 */
export const hasItem = (inv: InventoryState, defId: string, count = 1): boolean => {
    if (defId.length === 0 || count <= 0) return false
    let total = 0
    for (const s of inv.stacks) {
        if (s.defId === defId) total += s.count
        if (total >= count) return true
    }
    return false
}

/** 按 defId 消耗指定数量物品（不足时返回 false 且不扣减） */
export const consumeItemByDefId = (inv: InventoryState, defId: string, count = 1): boolean => {
    if (!hasItem(inv, defId, count)) return false
    let remaining = count
    for (let i = inv.stacks.length - 1; i >= 0 && remaining > 0; i--) {
        const s = inv.stacks[i]
        if (s.defId !== defId) continue
        if (s.count > remaining) {
            s.count -= remaining
            remaining = 0
        } else {
            remaining -= s.count
            clearEquipmentSlot(inv, s.instanceId)
            inv.stacks.splice(i, 1)
        }
    }
    return true
}

export interface AddItemResult {
    ok: boolean
    instanceId?: string
    reason?: 'full' | 'unknown'
}

const planMerges = (stacks: readonly ItemStack[], def: ItemDef, count: number) => {
    let remaining = count
    // 只记录可合并数量，由调用方决定是否允许部分转移。
    const merges: {stack: ItemStack; moved: number}[] = []
    if (def.maxStack > 1) {
        for (const stack of stacks) {
            if (stack.defId !== def.id || stack.grid === undefined) continue
            const space = def.maxStack - stack.count
            if (space <= 0) continue
            const moved = Math.min(space, remaining)
            merges.push({stack, moved})
            remaining -= moved
            if (remaining <= 0) break
        }
    }

    return {merges, remaining}
}

/**
 * 添加物品：可堆叠物品优先合并到既有未满堆叠（且未被装备），剩余按形状寻找格位。
 * 空间不足时回滚本次已加入的堆叠，保证「要么全进、要么不进」（拾取语义）。
 */
export const addItem = (
    inv: InventoryState,
    defId: string,
    count: number,
    idFactory: () => string = createInstanceId,
): AddItemResult => {
    const def = findItemDef(defId)
    if (def === undefined) return {ok: false, reason: 'unknown'}
    const amount = Number.isSafeInteger(count) && count > 0 ? count : 1
    const initialLength = inv.stacks.length
    const plan = planMerges(inv.stacks, def, amount)
    const {merges} = plan
    let remaining = plan.remaining

    while (remaining > 0) {
        const chunk = Math.min(remaining, def.maxStack)
        const occ = buildOccupancy(inv)
        const placement = findPlacement(occ, inv.width, inv.height, def.shape)
        if (placement === undefined) {
            inv.stacks.length = initialLength
            return {ok: false, reason: 'full'}
        }
        const instanceId = idFactory()
        inv.stacks.push({instanceId, defId, count: chunk, grid: placement})
        remaining -= chunk
    }

    for (const {stack, moved} of merges) stack.count += moved
    const instanceId = inv.stacks.length > initialLength ? inv.stacks.at(-1)?.instanceId : merges[0]?.stack.instanceId
    return {ok: true, instanceId}
}

const clearEquipmentSlot = (inv: InventoryState, instanceId: string): void => {
    for (const [key, id] of Object.entries(inv.equipment)) {
        if (id !== instanceId) continue
        const slot = parseEquipSlotKey(key)
        if (slot !== undefined) delete inv.equipment[equipSlotKey(slot.kind, slot.bodyPart)]
    }
}

/** 移除实例（数量缺省为全部）；装备映射同步清理 */
export const removeAt = (inv: InventoryState, instanceId: string, count?: number): boolean => {
    const idx = inv.stacks.findIndex(s => s.instanceId === instanceId)
    if (idx === -1) return false
    const stack = inv.stacks[idx]
    if (count !== undefined && (!Number.isSafeInteger(count) || count <= 0)) return false
    if (count !== undefined && count < stack.count) {
        stack.count -= count
        return true
    }
    clearEquipmentSlot(inv, instanceId)
    inv.stacks.splice(idx, 1)
    return true
}

/** 移动背包内物品到指定格位（校验形状与占用） */
export const moveStack = (inv: InventoryState, instanceId: string, placement: Placement): boolean => {
    const stack = findStack(inv, instanceId)
    if (stack?.grid === undefined) return false
    const def = findItemDef(stack.defId)
    if (def === undefined) return false
    const info = shapeInfo(itemFootprint(def, stack.legacyFootprint), placement.rot)
    const occ = buildOccupancy(inv, instanceId)
    if (!canPlace(occ, inv.width, inv.height, info, placement.x, placement.y)) return false
    stack.grid = placement
    return true
}

export const slotAccepts = (def: ItemDef, slot: EquipSlot, bodyFormId: string | undefined, allowedSlots?: readonly EquipSlot[]): boolean => {
    const parsed = parseEquipSlotKey(slot)
    if (parsed === undefined) return false
    if (allowedSlots !== undefined && !allowedSlots.includes(slot)) return false
    if (def.equipKind !== parsed.kind) return false
    if (bodyFormId !== undefined && def.equipBodyFormId !== undefined && def.equipBodyFormId !== bodyFormId) return false
    if (def.category === 'weapon') {
        const weapon = findWeaponPreset(def.weaponId ?? '')
        if (weapon === undefined) return false
        if (bodyFormId !== undefined && weapon.formId !== bodyFormId) return false
        return weapon.equipBodyParts.includes(parsed.bodyPart)
    }
    if (def.category === 'breath') {
        const module = breathModuleOf(def.breathModuleId)
        if (module === undefined) return false
        if (bodyFormId !== undefined && module.formId !== bodyFormId) return false
        return parsed.bodyPart === 'breath'
    }
    if (def.category === 'armor') {
        const piece = findArmorPreset(def.armorId)
        if (piece === undefined || piece.slot !== parsed.bodyPart) return false
        return piece.allowedBodyFormIds === undefined || bodyFormId === undefined || piece.allowedBodyFormIds.includes(bodyFormId)
    }
    if (def.category === 'limb') {
        const piece = findLimbPreset(def.limbId)
        if (piece === undefined || piece.slot !== parsed.bodyPart) return false
        return piece.allowedBodyFormIds === undefined || bodyFormId === undefined || piece.allowedBodyFormIds.includes(bodyFormId)
    }
    return false
}

/** 物品 id → 装备目录 id（武器 / 护甲 / 肢体 / 吐息共用） */
export const equipItemIdOf = (def: ItemDef): string | undefined =>
    def.weaponId ?? def.armorId ?? def.limbId ?? def.breathModuleId

/** 按装备槽与装备目录 id 反查可放入该槽位的物品定义 */
const findEquipItemDef = (
    kind: EquipKind,
    slot: EquipSlot,
    itemId: string,
    context: EquipContext,
): ItemDef | undefined =>
    ITEM_DEFS.find(def =>
        def.equipKind === kind
        && equipItemIdOf(def) === itemId
        && slotAccepts(def, slot, context.bodyFormId, context.allowedSlots),
    )

/**
 * 将角色当前装备状态同步进背包的空装备槽（如箱庭/游玩无存档开局时，把初始预装同步到装备面板）。
 * 仅填充尚未占用的槽位，避免覆盖已有存档或玩家操作；返回新填入的槽位数量。
 */
export const seedInventoryEquipment = (
    inv: InventoryState,
    equipment: EquipmentState,
    context: EquipContext = {},
): number => {
    let added = 0
    for (const entry of equipmentEntriesOf(equipment)) {
        if (inv.equipment[entry.key] !== undefined) continue
        const def = findEquipItemDef(entry.kind, entry.key, entry.itemId, context)
        if (def === undefined) continue
        const stack: ItemStack = {
            instanceId: createInstanceId(),
            defId: def.id,
            count: 1,
        }
        inv.stacks.push(stack)
        inv.equipment[entry.key] = stack.instanceId
        added += 1
    }
    return added
}

/** 以实际放入的槽位为准，物品默认槽只用于快捷装备。 */
export const inventoryEquipment = (inv: InventoryState, slots: readonly EquipSlotDef[]): EquipmentState => {
    let state = EMPTY_EQUIPMENT_STATE
    for (const {kind, bodyPart} of slots) {
        const id = inv.equipment[equipSlotKey(kind, bodyPart)]
        if (id === undefined) continue
        const def = findItemDef(findStack(inv, id)?.defId)
        if (def !== undefined) state = withEquipmentAt(state, kind, bodyPart, equipItemIdOf(def))
    }
    return state
}

/** 装备上下文：当前体形 id 与体形声明的槽位键（由 body_form 提供） */
export interface EquipContext {
    readonly dropDisplaced?: (stack: Readonly<ItemStack>) => boolean
    readonly loadCapacity?: number
    readonly bodyFormId?: string
    readonly allowedSlots?: readonly EquipSlot[]
}

const itemWeight = (def: ItemDef): number => {
    const id = equipItemIdOf(def)
    return def.equipKind && id ? pieceWeight(def.equipKind, id) : 0
}

/** 只计算装备槽，换手时先扣除来源槽，替换时同时扣除目标槽。 */
export const inventoryLoad = (inv: InventoryState, capacity?: number) => {
    let weight = 0
    for (const {stack} of equippedStacks(inv)) {
        const def = findItemDef(stack.defId)
        if (def) weight += itemWeight(def)
    }
    return loadOf(weight, capacity)
}

export const exceedsLoad = (inv: InventoryState, stack: ItemStack, slot: EquipSlot, capacity?: number): boolean => {
    const def = findItemDef(stack.defId)
    if (!def) return false
    const current = inventoryLoad(inv, capacity)
    const previous = findItemDef(findStack(inv, inv.equipment[slot] ?? '')?.defId)
    const added = Object.values(inv.equipment).includes(stack.instanceId) ? 0 : itemWeight(def)
    const removed = previous && inv.equipment[slot] !== stack.instanceId ? itemWeight(previous) : 0
    return !canChangeLoad(current, current.weight + added - removed)
}

/** 预检负重与回收位置，拖动提示与实际提交共用。 */
const planEquip = (
    inv: InventoryState,
    instanceId: string,
    slot: EquipSlot,
    context: EquipContext = {},
): {stack: ItemStack; displaced?: {prev: ItemStack; placement: Placement | undefined}} | undefined => {
    const stack = findStack(inv, instanceId)
    if (stack === undefined) return undefined
    const def = findItemDef(stack.defId)
    if (def === undefined || !slotAccepts(def, slot, context.bodyFormId, context.allowedSlots)) return undefined

    if (exceedsLoad(inv, stack, slot, context.loadCapacity)) return undefined
    const prevId = inv.equipment[slot]
    if (prevId !== undefined && prevId !== instanceId) {
        const prev = findStack(inv, prevId)
        if (prev !== undefined) {
            const prevDef = findItemDef(prev.defId)
            if (prevDef === undefined) return undefined
            const occ = buildOccupancy(inv, instanceId)
            const placement = findPlacement(occ, inv.width, inv.height, itemFootprint(prevDef, prev.legacyFootprint))
            if (placement === undefined && !context.dropDisplaced) return undefined
            return {stack, displaced: {prev, placement}}
        }
    }

    return {stack}
}

export const canEquipStack = (
    inv: InventoryState, instanceId: string, slot: EquipSlot, context: EquipContext = {},
): boolean => planEquip(inv, instanceId, slot, context) !== undefined

export const equipStack = (
    inv: InventoryState, instanceId: string, slot: EquipSlot, context: EquipContext = {},
): boolean => {
    const plan = planEquip(inv, instanceId, slot, context)
    if (!plan) return false
    const {stack, displaced} = plan
    if (displaced?.placement) displaced.prev.grid = displaced.placement
    else if (displaced) {
        if (!context.dropDisplaced?.(displaced.prev)) return false
        removeAt(inv, displaced.prev.instanceId)
    }
    clearEquipmentSlot(inv, instanceId)
    stack.grid = undefined
    inv.equipment[slot] = instanceId
    return true
}

export type UnequipResult = 'ok' | 'full' | 'invalid'

/** 卸下：把装备中的物品放回背包（无空位则失败） */
export const tryUnequipSlot = (
    inv: InventoryState, slot: EquipSlot, dropDisplaced?: (stack: Readonly<ItemStack>) => boolean,
): UnequipResult => {
    const instanceId = inv.equipment[slot]
    if (instanceId === undefined) return 'invalid'
    const stack = findStack(inv, instanceId)
    if (stack === undefined) {
        delete inv.equipment[slot]
        return 'invalid'
    }
    const def = findItemDef(stack.defId)
    if (def === undefined) return 'invalid'
    const occ = buildOccupancy(inv)
    const placement = findPlacement(occ, inv.width, inv.height, itemFootprint(def, stack.legacyFootprint))
    if (placement === undefined) return dropDisplaced?.(stack) && removeAt(inv, instanceId) ? 'ok' : 'full'
    stack.grid = placement
    delete inv.equipment[slot]
    return 'ok'
}

export const unequipSlot = (inv: InventoryState, slot: EquipSlot): boolean =>
    tryUnequipSlot(inv, slot) === 'ok'

export const equippedStacks = (inv: InventoryState): ReadonlyArray<{slot: EquipSlot; stack: ItemStack}> => {
    const out: Array<{slot: EquipSlot; stack: ItemStack}> = []
    for (const slot of Object.keys(inv.equipment) as EquipSlot[]) {
        const id = inv.equipment[slot]
        if (id === undefined) continue
        const stack = findStack(inv, id)
        if (stack !== undefined) out.push({slot, stack})
    }
    return out
}

/** 只有同种可堆叠物品的跨栏落点可以覆盖已有堆，满堆仍可将余数自动寻位。 */
export const mergeTargetAt = (to: InventoryState, def: ItemDef, x: number, y: number): ItemStack | undefined =>
    def.maxStack > 1 ? to.stacks.find(s => s.defId === def.id && s.grid?.x === x && s.grid.y === y) : undefined

/** 跨栏转移，优先补满指定堆，再补其他同类堆。余数无处放置时只扣除已转入数量。 */
export const transferStack = (
    from: InventoryState,
    to: InventoryState,
    instanceId: string,
    placementOrCount?: Placement | number,
): boolean => {
    if (findStack(to, instanceId) !== undefined) return false
    const stack = findStack(from, instanceId)
    if (stack === undefined) return false
    const def = findItemDef(stack.defId)
    if (def === undefined) return false

    const count = typeof placementOrCount === 'number' ? placementOrCount : stack.count
    if (!Number.isSafeInteger(count) || count < 1 || count > stack.count || count > def.maxStack) return false
    const placement = typeof placementOrCount === 'object' ? placementOrCount : undefined
    const target = placement && mergeTargetAt(to, def, placement.x, placement.y)
    if (placement && !target) {
        // 拖到空格时尊重指定位置和朝向，异类占用或越界不自动改放。
        const info = shapeInfo(itemFootprint(def, stack.legacyFootprint), placement.rot)
        if (!canPlace(buildOccupancy(to), to.width, to.height, info, placement.x, placement.y)) return false
        to.stacks.push({...stack, count, grid: placement})
        return removeAt(from, instanceId)
    }

    const ordered = target ? [target, ...to.stacks.filter(s => s !== target)] : to.stacks
    const {merges, remaining} = planMerges(ordered, def, count)
    let moved = count - remaining
    if (remaining > 0) {
        // 来源最多一堆，补满目标后至多再占用一个新格位。
        const grid = findPlacement(buildOccupancy(to), to.width, to.height, itemFootprint(def, stack.legacyFootprint))
        if (grid) {
            const id = count === stack.count ? instanceId : createInstanceId()
            to.stacks.push({...stack, instanceId: id, count: remaining, grid})
            moved += remaining
        }
    }
    if (moved === 0) return false
    for (const merge of merges) merge.stack.count += merge.moved
    return removeAt(from, instanceId, moved)
}

const clampInt = (v: number, min: number, max: number): number =>
    Math.min(Math.max(Math.floor(v), min), max)

/** 背包 → JSON-safe 存档 */
export const inventoryToSave = (inv: InventoryState): InventorySaveData => ({
    width: inv.width,
    height: inv.height,
    ...(inv.consumableSlots ? {consumableSlots: [...inv.consumableSlots]} : {}),
    items: inv.stacks.map(s => ({
        instanceId: s.instanceId,
        defId: s.defId,
        count: s.count,
        ...(findItemDef(s.defId)?.legacyShape ? {legacyFootprint: s.legacyFootprint === true} : {}),
        ...(s.grid !== undefined ? {grid: {x: s.grid.x, y: s.grid.y, rot: s.grid.rot}} : {}),
    })),
    equipment: {...inv.equipment},
})

/** JSON-safe 存档 → 背包（未知 defId / 非法格位 / 未知装备槽安全丢弃，绝不抛错） */
export const inventoryFromSave = (data: InventorySaveData | undefined, context: EquipContext = {}): InventoryState => {
    if (data === undefined) return createInventory()
    const inv = createInventory(clampInt(data.width, 1, 16), clampInt(data.height, 1, 12))
    if (data.consumableSlots) {
        const slots = data.consumableSlots
        inv.consumableSlots = Array.from({length: CONSUMABLE_SLOT_COUNT}, (_, index) => {
            const id = slots[index]
            return id && findItemDef(id)?.category === 'consumable' ? id : ''
        })
    }
    const seen = new Set<string>()
    for (const it of data.items) {
        const def = findItemDef(it.defId)
        if (def === undefined || seen.has(it.instanceId)) continue
        seen.add(it.instanceId)
        const stack: ItemStack = {
            instanceId: it.instanceId,
            defId: it.defId,
            count: savedStackCount(def, it.count),
            ...(def.legacyShape && it.legacyFootprint !== false ? {legacyFootprint: true as const} : {}),
        }
        if (it.grid !== undefined) {
            const rot = clampInt(it.grid.rot, 0, 3) as PlacementRot
            const placement: Placement = {x: Math.floor(it.grid.x), y: Math.floor(it.grid.y), rot}
            const info = shapeInfo(itemFootprint(def, stack.legacyFootprint), rot)
            if (canPlace(buildOccupancy(inv), inv.width, inv.height, info, placement.x, placement.y)) {
                stack.grid = placement
            }
        }
        inv.stacks.push(stack)
    }

    for (const [slot, id] of Object.entries(data.equipment) as Array<[EquipSlot, string | undefined]>) {
        if (id === undefined) continue
        const stack = findStack(inv, id)
        if (stack === undefined) continue
        const def = findItemDef(stack.defId)
        if (def === undefined || !slotAccepts(def, slot, context.bodyFormId, context.allowedSlots)) continue
        if (Object.values(inv.equipment).includes(id)) continue
        inv.equipment[slot] = id
        stack.grid = undefined
    }

    /* 仅修复无合法格位的损坏数据，正常旧物品保留坐标。 */
    for (const stack of inv.stacks) {
        if (stack.grid !== undefined || Object.values(inv.equipment).includes(stack.instanceId)) continue
        const def = findItemDef(stack.defId)
        if (!def) continue
        const placement = findPlacement(buildOccupancy(inv), inv.width, inv.height, itemFootprint(def, stack.legacyFootprint))
        if (placement !== undefined) stack.grid = placement
    }
    return inv
}

/** 编辑器以角色配置为准。替换玩家不继承背包，同一玩家卸下的物品回到背包。 */
export const inventoryForEditedPlayer = (
    saved: InventorySaveData,
    equipment: EquipmentState | undefined,
    context: EquipContext,
): InventorySaveData | undefined => {
    if (!equipment) return undefined
    const wanted = new Map(equipmentEntriesOf(equipment).map(entry => [entry.key, entry.itemId]))
    const kept = {...saved.equipment}
    for (const slot of Object.keys(kept) as EquipSlot[]) {
        const stack = saved.items.find(item => item.instanceId === kept[slot])
        const def = stack && findItemDef(stack.defId)
        if (!def || !wanted.has(slot) || equipItemIdOf(def) !== wanted.get(slot)) delete kept[slot]
    }
    const inv = inventoryFromSave({...saved, equipment: kept}, context)
    seedInventoryEquipment(inv, equipment, context)
    return inventoryToSave(inv)
}
