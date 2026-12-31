import type {CharacterEntity} from '../../../character/types.ts'
import {readInventoryStats, type InventoryStats} from './stats.ts'
import type {UnequipResult} from '../../../inventory/inventory.ts'
import type {SlotAnchors} from '../equipment_ui/layout.ts'
import {ref} from 'vue'
import type {EquipSlot, InventoryState, Placement} from '../../../inventory/types.ts'
import type {EquipSlotDef} from '../../../character/equipment/types.ts'
import {mountVue} from '../../../ui/mount.ts'
import InventoryPanelView from './InventoryPanel.vue'

export interface InventoryPanelCallbacks {
    /** 由本场景的玩家状态栏提供，独立背包可省略。 */
    readonly consumableHost?: HTMLElement
    onOpen?: () => void
    onVisibleChange?: (visible: boolean) => void
    getInventory: () => InventoryState
    /** 当前体形声明的装备槽（由 body_form 提供） */
    getSlots: () => readonly EquipSlotDef[]
    getCharacter?: () => CharacterEntity | undefined
    /** 拖动到新格位（返回是否成功，失败由调用方负责刷新） */
    onMove: (instanceId: string, placement: Placement) => boolean
    canEquip: (instanceId: string, slot: EquipSlot) => boolean
    onEquip: (instanceId: string, slot: EquipSlot) => boolean
    onUnequip: (slot: EquipSlot, quick?: boolean) => UnequipResult
    onQuickEquip?: (id: string, slot: EquipSlot) => boolean
    onUse?: (id: string) => boolean
    onDrop: (instanceId: string) => void
    /** 装备变化后回调（同步角色外观与数值） */
    onEquipmentChanged: () => void
}

export interface InventoryPanel {
    toggle: () => void
    setVisible: (visible: boolean) => void
    isVisible: () => boolean
    refresh: () => void
    refreshStats: () => void
    setAnchors: (anchors: SlotAnchors, initial: SlotAnchors) => void
    attachPreview: (canvas: HTMLCanvasElement) => void
    destroy: () => void
}

export const createInventoryPanel = (cb: InventoryPanelCallbacks): InventoryPanel => {
    const visible = ref(false)
    const version = ref(0)
    const stats = ref<InventoryStats>()
    const refreshStats = (): void => {
        if (!visible.value) return
        const player = cb.getCharacter?.()
        stats.value = player && readInventoryStats(player, stats.value)
    }

    const anchors = ref<SlotAnchors>(new Map())
    const layoutAnchors = ref<SlotAnchors>(new Map())

    const setVisible = (v: boolean): void => {
        visible.value = v
        cb.onVisibleChange?.(v)
        if (v) {
            refreshStats()
            version.value += 1
        }
    }

    const handle = mountVue(InventoryPanelView, {
        cb,
        visible,
        version,
        stats,
        onRequestClose: () => setVisible(false),
        anchors,
        layoutAnchors,
    })
    const host = handle.host.querySelector<HTMLElement>('.inv-panel__preview-host')
    if (!host) throw new Error('装备预览挂载点缺失')

    return {
        toggle: () => setVisible(!visible.value),
        setVisible,
        isVisible: () => visible.value,
        refresh: () => {
            refreshStats()
            version.value += 1
        },
        refreshStats,
        setAnchors: (value, initial) => {
            layoutAnchors.value = initial
            anchors.value = value
        },
        attachPreview: canvas => host.prepend(canvas),
        destroy: () => {
            cb.onVisibleChange?.(false)
            handle.unmount()
        },
    }
}

/** 玩家操作后焦点会落在渲染画布上，表单和设置控件仍保留原生导航。 */
export const bindInventoryTab = (toggle: () => void): (() => void) => {
    const onKey = (event: KeyboardEvent): void => {
        if (event.code !== 'Tab' || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
        const focus = document.activeElement
        if (focus !== document.body && !(focus instanceof HTMLCanvasElement) &&
            !(focus instanceof HTMLButtonElement && focus.closest('.inv-panel, .container-panel'))) return
        event.preventDefault()
        if (!event.repeat) toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
}
