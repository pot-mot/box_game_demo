import {DEFAULT_CHARACTER_MAX_HEALTH} from '../../../character/combat/constants.ts'
import {Vector3} from 'three'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseStage} from '../scene.ts'
import {createItemModel} from '../../play/inventory_ui/silhouette.ts'
import {setupItemEntities, type ItemEntityContext} from '../../../entity/item/index.ts'
import {bindItemPickup, dropInventoryItem, spawnInventoryDrop} from '../../play/world_items.ts'
import {useInventoryItem} from '../../play/inventory_ui/use_item.ts'
import {setupShowcasePlayer} from '../player.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from '../../../entity/character/physics/world.ts'
import {setupInteractables, defaultInteractableConfig} from '../../../entity/interactable/index.ts'
import type {InteractableContext, InteractableEntity} from '../../../entity/interactable/index.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'
import {BODY_FORMS, HUMANOID_BODY_FORM, type BodyForm} from '../../../entity/character/body_form/index.ts'
import {equipSlotKey} from '../../../character/equipment/types.ts'
import {getInputRegistry} from '../../../input/registry.ts'
import {bindInventoryTab, createInventoryPanel, type InventoryPanel} from '../../play/inventory_ui/panel.ts'
import {createContainerPanel, type ContainerPanel} from '../../play/container_ui/panel.ts'
import {createEquipmentPreview, type EquipmentPreview} from '../../play/equipment_ui/preview.ts'
import {
    addItem,
    createInventory,
    equipStack,
    canEquipStack,
    slotAccepts,
    moveStack,
    tryUnequipSlot,
    inventoryEquipment,
} from '../../../inventory/index.ts'
import {ITEM_DEFS} from '../../../inventory/items.ts'
import type {EquipSlot, InventoryState} from '../../../inventory/types.ts'
import {ref, watch} from 'vue'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import InventoryHud from './InventoryHud.vue'
import {
    ACTOR_SCALE, SCATTER_ARC, SCATTER_COUNT, SCATTER_JITTER, SCATTER_RADIUS,
    INVENTORY_CAMERA_DISTANCE,
    INVENTORY_CHEST_Z,
    PLAYER_JUMP_HEIGHT,
    PLAYER_SPAWN_Z,
    PLAYER_SPEED,
    SHOWCASE_INVENTORY_STACK,
    SHOWCASE_INVENTORY_WIDTH,
    SHOWCASE_INVENTORY_HEIGHT,
} from '../constants.ts'

export interface ShowcaseInventorySettings {
    readonly hideLimbs: boolean
    readonly width: number
    readonly height: number
    readonly chestWidth: number
    readonly chestHeight: number
}

export const visibleSlots = (form: BodyForm, hideLimbs: boolean) =>
    hideLimbs ? form.equipSlots.filter(slot => slot.kind !== 'limb') : form.equipSlots

const slotsOf = (form: BodyForm, hideLimbs: boolean) => visibleSlots(form, hideLimbs).map(s => equipSlotKey(s.kind, s.bodyPart))

export const scatterItems = (
    items: Pick<ItemEntityContext, 'drop'>, form: BodyForm, hideLimbs: boolean,
    origin: {readonly x: number; readonly y: number; readonly z: number}, yaw: number,
): number[] => {
    const slots = slotsOf(form, hideLimbs)
    const pool = ITEM_DEFS.filter(def => !def.equipKind || slots.some(slot => slotAccepts(def, slot, form.id)))
    const ids: number[] = []
    for (let i = 0; i < SCATTER_COUNT; i++) {
        const def = pool[Math.floor(Math.random() * pool.length)]
        const angle = yaw + SCATTER_ARC * ((i + 0.5) / SCATTER_COUNT - 0.5)
        const radius = SCATTER_RADIUS + Math.random() * SCATTER_JITTER
        const count = 1 + Math.floor(Math.random() * Math.min(SHOWCASE_INVENTORY_STACK, def.maxStack))
        const dropped = items.drop(def.id, count, origin.x - Math.sin(angle) * radius, origin.y, origin.z - Math.cos(angle) * radius)
        if (dropped) ids.push(dropped.id)
    }
    return ids
}

export const createShowcaseInventory = (
    form = HUMANOID_BODY_FORM,
    shuffle = false,
    options: Pick<ShowcaseInventorySettings, 'width' | 'height' | 'hideLimbs'> = {
        width: SHOWCASE_INVENTORY_WIDTH, height: SHOWCASE_INVENTORY_HEIGHT, hideLimbs: false,
    },
): InventoryState => {
    const inventory = createInventory(options.width, options.height)
    const slots = slotsOf(form, options.hideLimbs)
    // 先给预装物品分配格位，装配后这些空格可用于卸装。
    const initial = new Map<string, EquipSlot>()
    if (form.id === HUMANOID_BODY_FORM.id) {
        initial.set('weapon_short_sword', 'weapon:main_hand')
        initial.set('armor_iron_helmet', 'armor:head')
        initial.set('armor_iron_plate', 'armor:chest')
        initial.set('armor_iron_bracers', 'armor:arms')
        initial.set('armor_iron_greaves', 'armor:legs')
    }
    for (const id of initial.keys()) addItem(inventory, id, 1)
    const items = ITEM_DEFS.filter(def => !initial.has(def.id) &&
        (!def.equipKind || slots.some(slot => slotAccepts(def, slot, form.id))))
    if (shuffle) {
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            ;[items[i], items[j]] = [items[j], items[i]]
        }
    } else {
        items.sort((a, b) => Number(!!a.equipKind) - Number(!!b.equipKind))
    }
    const fill = () => {
        for (const def of items) addItem(inventory, def.id, Math.min(def.maxStack, SHOWCASE_INVENTORY_STACK))
    }
    fill()
    for (const [id, slot] of initial) {
        const stack = inventory.stacks.find(s => s.defId === id)
        if (stack) equipStack(inventory, stack.instanceId, slot, {bodyFormId: form.id, allowedSlots: slots})
    }
    // 极小背包可能被预装物品占满，装备后至少留一件可操作的物品。
    if (!inventory.stacks.some(stack => stack.grid)) fill()
    return inventory
}

export const resizeShowcaseChest = (source: InventoryState, width: number, height: number): InventoryState => {
    if (width >= source.width && height >= source.height) return {...source, width, height}
    const resized = createInventory(width, height)
    for (const stack of source.stacks) addItem(resized, stack.defId, stack.count, () => stack.instanceId)
    return resized
}

/** 由游玩模式玩家控制器接管，允许体验飞行。 */
const PLAYER_CONFIG: CharacterSaveConfig = {
    speed: PLAYER_SPEED,
    jumpHeight: PLAYER_JUMP_HEIGHT,
    scale: ACTOR_SCALE,
    equipment: {limb: {}, weapon: {main_hand: 'short_sword'}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 0,
    maxHealth: DEFAULT_CHARACTER_MAX_HEALTH,
    isPlayer: true,
    flightEnabled: true,
    navEnabled: false,
}

/** 背包展示复用游玩模式的玩家能力与面板，配置只影响本次展示。 */
export const inventoryModule: ShowcaseModule = {
    id: 'inventory',
    title: 'showcase.module.inventory.title',
    description: 'showcase.module.inventory.desc',
    setup: host => {
        /* 玩家主控方案：WASD 交给玩家，相机第三人称跟随（鼠标环绕） */
        const stage = setupShowcaseStage(host.renderer)
        const shared = createSharedWorld()
        const items = setupItemEntities(stage.scene, shared, createItemModel)
        const interactables: InteractableContext = setupInteractables(stage.scene, shared)
        const characterSystem: CharacterEntitySystem = setupCharacterEntities(stage.scene, shared)

        /* —— 玩家：出生在箱子前方，隐藏碰撞胶囊 —— */
        const playerId = characterSystem.add(PLAYER_CONFIG, 0, 0.6, PLAYER_SPAWN_Z).id
        characterSystem.markPlayer(playerId)
        characterSystem.setCollisionVisible(false)

        /* —— 演示箱子：置于玩家前方地面（原点在底面，玩家自 +Z 面向 -Z 走向它） —— */
        const {id: chestId} = interactables.add(defaultInteractableConfig('chest'), 0, 0, INVENTORY_CHEST_Z, 0)
        const chest = interactables.getById(chestId)
        if (!chest) throw new Error('展示箱子创建失败')

        let settings: ShowcaseInventorySettings = {
            hideLimbs: false, width: SHOWCASE_INVENTORY_WIDTH, height: SHOWCASE_INVENTORY_HEIGHT,
            chestWidth: chest.container.width, chestHeight: chest.container.height,
        }
        let form = HUMANOID_BODY_FORM
        let inventory = createShowcaseInventory(form)
        const bags = new Map([[form.id, inventory]])
        const getLoadCapacity = () => characterSystem.getPlayerCharacter()?.state.combat.load.capacity
        const context = () => ({bodyFormId: form.id, loadCapacity: getLoadCapacity(), allowedSlots: slotsOf(form, settings.hideLimbs)})
        const applyEquipment = (): void => {
            const player = characterSystem.getPlayerCharacter()
            if (!player) return
            const equipment = inventoryEquipment(inventory, form.equipSlots)
            characterSystem.updateCharacterConfig(playerId, {}, undefined, undefined,
                undefined, undefined, undefined, {equipment})
            preview.setEquipment(player)
        }

        /* —— 背包面板（初始显示，`Tab` / 装备键可开关） —— */
        const player = setupShowcasePlayer(stage, host.renderer, shared, characterSystem, interactables, INVENTORY_CAMERA_DISTANCE, items)
        const panel: InventoryPanel = createInventoryPanel({
            consumableHost: player.consumableHost,
            getInventory: () => inventory,
            getCharacter: characterSystem.getPlayerCharacter,
            getSlots: () => visibleSlots(form, settings.hideLimbs),
            onMove: (instanceId, placement) => moveStack(inventory, instanceId, placement),
            canEquip: (id, slot) => canEquipStack(inventory, id, slot, context()),
            onEquip: (id, slot) => equipStack(inventory, id, slot, context()),
            onUnequip: (slot, quick) => tryUnequipSlot(inventory, slot, quick ? stack => spawnInventoryDrop(stack, characterSystem.getPlayerCharacter()?.mesh.position, stage.camera, items) : undefined),
            onQuickEquip: (id, slot) => equipStack(inventory, id, slot, {...context(), dropDisplaced: stack => spawnInventoryDrop(stack, characterSystem.getPlayerCharacter()?.mesh.position, stage.camera, items)}),
            onUse: id => useInventoryItem(inventory, id, characterSystem.getPlayerCharacter, player.requestDrink, () => panel.refresh()),
            onDrop: id => dropInventoryItem(inventory, id, characterSystem.getPlayerCharacter()?.mesh.position, stage.camera, items),
            onEquipmentChanged: () => applyEquipment(),
        })
        const preview: EquipmentPreview = createEquipmentPreview(panel.setAnchors)
        panel.attachPreview(preview.canvas)

        /* —— 双栏容器面板（打开箱子）：玩家背包 ↔ 箱子，拖拽 / 双击存取 —— */
        const containerPanel: ContainerPanel = createContainerPanel({
            getPlayerInventory: () => inventory,
            onChanged: () => panel.refresh(),
        })

        /* 背包面板开关（`Tab` / 开关背包键 / HUD 按钮共用）：与箱子容器面板互斥显示 */
        const toggleInventory = (): void => {
            if (panel.isVisible()) {
                panel.setVisible(false)
            } else {
                containerPanel.close()
                const current = characterSystem.getPlayerCharacter()
                if (current) preview.setEquipment(current)
                panel.setVisible(true)
            }
        }

        /* —— HUD（左上）：标题 / 操作说明 / 最近交互提示 / 状态 —— */
        bindItemPickup(items, () => inventory, () => {
            panel.refresh()
            containerPanel.refresh()
        })
        let scattered: number[] = []
        const scatter = (): void => {
            const current = characterSystem.getPlayerCharacter()
            if (!current) return
            for (const id of scattered) items.remove(id)
            const forward = stage.camera.getWorldDirection(new Vector3())
            scattered = scatterItems(items, form, settings.hideLimbs, current.mesh.position, Math.atan2(-forward.x, -forward.z))
        }
        scatter()
        const statusKey = ref<StringLocaleKey>('showcase.inventory.hint')
        const setStatus = (key: StringLocaleKey): void => {
            statusKey.value = key
        }
        const formId = ref(form.id)
        const replaceBag = (next: InventoryState): void => {
            containerPanel.close()
            inventory = next
            bags.set(form.id, inventory)
            applyEquipment()
            panel.refresh()
        }
        const hudHandle = mountVue(InventoryHud, {
            settings,
            onApply: (next: ShowcaseInventorySettings) => {
                const changeBag = next.width !== settings.width || next.height !== settings.height ||
                    next.hideLimbs !== settings.hideLimbs
                const changeChest = next.chestWidth !== settings.chestWidth || next.chestHeight !== settings.chestHeight
                const chestOpen = containerPanel.isVisible()
                const refreshGround = next.hideLimbs !== settings.hideLimbs
                settings = next
                if (refreshGround) scatter()
                if (changeBag) {
                    bags.clear()
                    replaceBag(createShowcaseInventory(form, true, settings))
                }
                if (changeChest) {
                    chest.container = resizeShowcaseChest(chest.container, next.chestWidth, next.chestHeight)
                }
                if (chestOpen) containerPanel.open(chest.container, chest.id)
            },
            forms: Object.values(BODY_FORMS),
            formId,
            onChangeForm: (id: string) => {
                if (!characterSystem.setBodyForm(playerId, id)) return
                form = BODY_FORMS[id]
                formId.value = form.id
                scatter()
                replaceBag(bags.get(id) ?? createShowcaseInventory(form, false, settings))
            },
            onScatter: scatter,
            onRefreshItems: () => replaceBag(createShowcaseInventory(form, true, settings)),
            moduleKey: player.moduleKey,
            statusKey,
            onToggleInventory: toggleInventory,
        })

        const unbindTab = bindInventoryTab(toggleInventory)

        /* —— 领域钩子：打开箱子 → 双栏容器面板（与背包面板互斥显示） —— */
        interactables.setHooks({
            onOpenChest: (e: InteractableEntity) => {
                panel.setVisible(false)
                containerPanel.open(e.container, e.id)
                setStatus('showcase.inventory.event_chest')
            },
        })

        const input = getInputRegistry()
        const stopWatching = watch(player.moduleKey, () => {
            const current = characterSystem.getPlayerCharacter()
            if (panel.isVisible() && current) preview.setEquipment(current)
        })

        const updater = (dt: number): void => {
            /* 输入采样与交互脉冲须早于固定步（角色状态机在步内消费） */
            if (input.wasActionPressed('open_inventory') || input.wasActionPressed('open_equipment')) {
                toggleInventory()
            }
            player.update(dt)
            panel.refreshStats()
            stage.followGrid()
            host.renderer.render(stage.scene, stage.camera)
        }

        /* 初始化：装备应用到玩家模型与预览，背包面板显示 */
        applyEquipment()
        panel.setVisible(true)

        return {
            updater,
            dispose: () => {
                stopWatching()
                unbindTab()
                panel.destroy()
                containerPanel.destroy()
                preview.dispose()
                /* 箱子随场景释放；显式移除以便释放其网格 / 刚体 */
                for (const item of [...items.getAll()]) items.remove(item.id)
                items.panel.destroy()
                interactables.remove(chest.id)
                hudHandle.unmount()
                stage.dispose()
            },
        }
    },
}
