import type {Camera} from 'three'
import {bindItemPickup, dropInventoryItem, spawnInventoryDrop} from './world_items.ts'
import {useInventoryItem} from './inventory_ui/use_item.ts'
import type {CharacterEntitySystem} from '../../entity/character/physics/world.ts'
import type {ItemEntityContext} from '../../entity/item/types.ts'
import type {InteractableContext, InteractableEntity} from '../../entity/interactable/types.ts'
import type {BuildingGeneratorContext} from '../../entity/building_generator/types/index.ts'
import type {EquipSlot, InventoryState} from '../../inventory/types.ts'
import {
    equipStack,
    canEquipStack,
    hasItem,
    consumeItemByDefId,
    inventoryFromSave,
    inventoryToSave,
    moveStack,
    seedInventoryEquipment,
    tryUnequipSlot,
    inventoryEquipment,
} from '../../inventory/index.ts'
import {getInputRegistry} from '../../input/registry.ts'
import {equipSlotKey, type EquipSlotDef} from '../../character/equipment/types.ts'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import {bindInventoryTab, createInventoryPanel, type InventoryPanel} from './inventory_ui/panel.ts'
import {createContainerPanel, type ContainerPanel} from './container_ui/panel.ts'
import {createEquipmentPreview} from './equipment_ui/preview.ts'
import {createMapPanel, type MapMarker} from './map_ui/panel.ts'
import type {PlayModeController} from './index.ts'
import type {PlaySaveData} from './save.ts'

export interface HakoniwaSystems {
    updater: (dt: number) => void
    getSaveData: () => PlaySaveData
    /** 打开箱子：自动收集箱内存放的物品定义 */
    openChest: (e: InteractableEntity) => void
    /** 交互传送点：解锁并打开地图 / 传送选点 */
    onTeleport: (e: InteractableEntity) => void
    /** 校验玩家背包是否持有指定钥匙物品 */
    hasKey: (keyDefId: string) => boolean
    /** 消耗一把指定钥匙并刷新背包面板 */
    consumeKey: (keyDefId: string) => boolean
    /** 脱困：传送至最近存档点（无存档点则回退最近已解锁传送点） */
    teleportToNearestSavePoint: () => boolean
    dispose: () => void
}

/**
 * 箱庭背包 / 装备子系统：管理玩家背包、装备应用（与角色战斗数值互通）与背包面板。
 * 面板开关响应输入事件，打开期间由渲染帧刷新角色属性和地图。
 */
export const setupHakoniwa = (
    characterSystem: CharacterEntitySystem,
    itemEntities: ItemEntityContext,
    interactables: InteractableContext,
    building: BuildingGeneratorContext,
    saved: PlaySaveData | undefined,
    camera: Camera,
    player?: Pick<PlayModeController, 'requestDrink' | 'consumableHost' | 'setInventoryOpen'>,
    requestTeleport?: (point: {x: number; y: number; z: number}) => void,
): HakoniwaSystems => {
    const input = getInputRegistry()
    const knownTeleports = new Set<string>(saved?.teleports ?? [])

    const playerForm = (): ReturnType<typeof bodyFormOf> | undefined => {
        const player = characterSystem.getPlayerCharacter()
        return player !== undefined ? bodyFormOf(player.state.config.bodyFormId) : undefined
    }
    const allowedSlots = (): readonly EquipSlotDef[] => playerForm()?.equipSlots ?? []
    const slotKeys = (): readonly EquipSlot[] => allowedSlots().map(slot => equipSlotKey(slot.kind, slot.bodyPart))
    const getLoadCapacity = () => characterSystem.getPlayerCharacter()?.state.combat.load.capacity
    const equipContext = () => {
        const form = playerForm()
        return {bodyFormId: form?.id, allowedSlots: slotKeys(), loadCapacity: getLoadCapacity()}
    }

    const inventory: InventoryState = inventoryFromSave(saved?.inventory, playerForm() ? equipContext() : {})
    /* 无背包存档时（箱庭/游玩新开局），将角色出生自带的装备同步进装备槽，避免打开装备面板为空或首次换装覆盖预装 */
    if (saved?.inventory === undefined) {
        const player = characterSystem.getPlayerCharacter()
        if (player !== undefined) {
            seedInventoryEquipment(inventory, player.state.combat.equipment, equipContext())
        }
    }
    const requestUse = player?.requestDrink
    const panel: InventoryPanel = createInventoryPanel({
        consumableHost: player?.consumableHost,
        onOpen: () => openInventory(),
        onVisibleChange: player?.setInventoryOpen,
        getInventory: () => inventory,
        getSlots: () => allowedSlots(),
        getCharacter: characterSystem.getPlayerCharacter,
        onMove: (instanceId, placement) => moveStack(inventory, instanceId, placement),
        canEquip: (id, slot) => canEquipStack(inventory, id, slot, equipContext()),
        onEquip: (id, slot) => equipStack(inventory, id, slot, equipContext()),
        onUnequip: (slot, quick) => tryUnequipSlot(inventory, slot, quick ? stack => spawnInventoryDrop(stack, characterSystem.getPlayerCharacter()?.mesh.position, camera, itemEntities) : undefined),
        onQuickEquip: (id, slot) => equipStack(inventory, id, slot, {...equipContext(), dropDisplaced: stack => spawnInventoryDrop(stack, characterSystem.getPlayerCharacter()?.mesh.position, camera, itemEntities)}),
        onUse: requestUse && (id => useInventoryItem(inventory, id, characterSystem.getPlayerCharacter, requestUse, () => panel.refresh())),
        onDrop: id => dropInventoryItem(inventory, id, characterSystem.getPlayerCharacter()?.mesh.position, camera, itemEntities),
        onEquipmentChanged: () => applyEquipment(),
    })

    /* 模型展示预览 + 环绕式装备槽（挂到背包面板右侧；首次打开背包时惰性创建，避免额外 WebGL 上下文） */
    let preview: ReturnType<typeof createEquipmentPreview> | undefined
    const ensurePreview = (): void => {
        if (!preview) {
            preview = createEquipmentPreview(panel.setAnchors)
            panel.attachPreview(preview.canvas)
        }
        const player = characterSystem.getPlayerCharacter()
        if (player) preview.setEquipment(player)
    }

    const applyEquipment = (): void => {
        const player = characterSystem.getPlayerCharacter()
        if (!player) return
        const equipment = inventoryEquipment(inventory, allowedSlots())
        characterSystem.updateCharacterConfig(player.state.identity.id, {}, undefined, undefined,
            undefined, undefined, undefined, {equipment})
        preview?.setEquipment(player)
    }

    /* 双栏容器（箱子）面板：玩家背包 ↔ 箱子，拖拽存取 */
    const containerPanel: ContainerPanel = createContainerPanel({
        getPlayerInventory: () => inventory,
        /* 转移只涉及有格位的物品，装备映射不受影响，无需重算角色装备 */
        onChanged: () => panel.refresh(),
    })
    bindItemPickup(itemEntities, () => inventory, () => {
        panel.refresh()
        containerPanel.refresh()
    })
    const openChest = (e: InteractableEntity): void => {
        panel.setVisible(false)
        containerPanel.open(e.container, e.id)
    }

    const openInventory = (): void => {
        if (!panel.isVisible()) {
            containerPanel.close()
            ensurePreview()
        }
        panel.toggle()
    }
    const unbindTab = bindInventoryTab(openInventory)
    const offInventory = input.onActionDown('open_inventory', openInventory)
    const offEquipment = input.onActionDown('open_equipment', openInventory)

    /* ── 地图 / 传送点 ── */
    const getMarkers = (): MapMarker[] => {
        const out: MapMarker[] = []
        for (const e of interactables.getAll()) {
            if (e.config.kind === 'teleport') {
                const key = `teleport:${e.config.name}`
                out.push({key, kind: 'teleport', name: e.config.name, x: e.base.x, z: e.base.z, known: knownTeleports.has(key)})
            } else if (e.config.kind === 'save_point') {
                out.push({key: `save_point:${e.config.name}`, kind: 'save_point', name: e.config.name, x: e.base.x, z: e.base.z, known: e.on})
            }
        }
        return out
    }
    const map = createMapPanel(building, getMarkers)

    const teleportPlayer = (marker: MapMarker): void => {
        const {x, z} = marker
        if (requestTeleport) {
            const target = interactables.getAll().find(e => e.base.x === x && e.base.z === z
                && (e.config.kind === 'teleport' || e.config.kind === 'save_point')
                && e.config.kind === marker.kind && e.config.name === marker.name)
            if (target) requestTeleport(target.base)
            return
        }
        const player = characterSystem.getPlayerCharacter()
        if (player === undefined) return
        const t = player.body.translation()
        player.body.setTranslation({x, y: t.y + 0.5, z}, true)
        player.body.setLinvel({x: 0, y: 0, z: 0}, true)
        player.body.wakeUp()
        /* 传送后重置渲染插值历史，避免相机 / 模型从旧位置滑行 */
        characterSystem.resetRenderState(player.state.identity.id)
    }

    const onTeleport = (e: InteractableEntity): void => {
        if (e.config.kind !== 'teleport') return
        const key = `teleport:${e.config.name}`
        knownTeleports.add(key)
        e.on = true
        if (knownTeleports.size <= 1) {
            map.setVisible(true)
            return
        }
        map.beginTeleportSelect((picked) => {
            map.setVisible(false)
            const marker = getMarkers().find(m => m.kind === 'teleport' && m.key === picked)
            if (marker !== undefined) teleportPlayer(marker)
        })
    }

    /* ── 脱困：传送至最近存档点（由右上角设置菜单触发，不占快捷键） ── */
    const teleportToNearestSavePoint = (): boolean => {
        const player = characterSystem.getPlayerCharacter()
        if (player === undefined) return false
        const t = player.body.translation()
        const all = getMarkers()
        /* 优先最近的已点燃存档点；没有则退而求其次到最近的已解锁传送点 */
        const saves = all.filter(m => m.kind === 'save_point' && m.known)
        const candidates = saves.length > 0 ? saves : all.filter(m => m.kind === 'teleport' && m.known)
        if (candidates.length === 0) return false
        let best = candidates[0]
        let bestDist = (best.x - t.x) ** 2 + (best.z - t.z) ** 2
        for (const p of candidates) {
            const d = (p.x - t.x) ** 2 + (p.z - t.z) ** 2
            if (d < bestDist) { bestDist = d; best = p }
        }
        teleportPlayer(best)
        return true
    }
    const offMap = input.onActionDown('open_map', () => map.toggle())

    const updater = (_dt: number): void => {
        panel.refreshStats()
        if (!map.isVisible()) return
        const player = characterSystem.getPlayerCharacter()
        if (player === undefined) return
        const t = player.body.translation()
        map.update(t.x, t.z, characterSystem.getFacing(player.state.identity.id) * Math.PI / 180)
    }

    /* 存档恢复了背包装备时同步到角色；无映射时保留原配置（不覆盖存档中的武器配置） */
    if (Object.keys(inventory.equipment).length > 0) applyEquipment()

    const getSaveData = (): PlaySaveData => ({
        inventory: inventoryToSave(inventory),
        teleports: [...knownTeleports],
    })

    const hasKey = (keyDefId: string): boolean => hasItem(inventory, keyDefId, 1)
    const consumeKey = (keyDefId: string): boolean => {
        const ok = consumeItemByDefId(inventory, keyDefId, 1)
        if (ok) panel.refresh()
        return ok
    }

    return {
        updater,
        getSaveData,
        openChest,
        onTeleport,
        hasKey,
        consumeKey,
        teleportToNearestSavePoint,
        dispose: () => {
            unbindTab()
            offInventory()
            offEquipment()
            offMap()
            itemEntities.setPickupHandler(() => false)
            panel.destroy()
            containerPanel.destroy()
            preview?.dispose()
            map.dispose()
        },
    }
}
