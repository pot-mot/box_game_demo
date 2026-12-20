import type {SlotAnchors} from '../equipment_ui/layout.ts'
import {ref, shallowRef} from 'vue'
import type {EquipSlot, InventoryState, Placement} from '../../../inventory/types.ts'
import type {EquipSlotDef} from '../../../character/equipment/types.ts'
import {mountVue} from '../../../ui/mount.ts'
import InventoryPanelView from './InventoryPanel.vue'

export interface InventoryPanelCallbacks {
    getInventory: () => InventoryState
    /** 当前体形声明的装备槽（由 body_form 提供） */
    getSlots: () => readonly EquipSlotDef[]
    /** 拖动到新格位（返回是否成功，失败由调用方负责刷新） */
    onMove: (instanceId: string, placement: Placement) => boolean
    onEquip: (instanceId: string, slot?: EquipSlot) => boolean
    onUnequip: (slot: EquipSlot) => boolean
    onDrop: (instanceId: string) => void
    /** 装备变化后回调（同步角色外观与数值） */
    onEquipmentChanged: () => void
}

export interface InventoryPanel {
    toggle: () => void
    setVisible: (visible: boolean) => void
    isVisible: () => boolean
    refresh: () => void
    setAnchors: (anchors: SlotAnchors) => void
    attachPreview: (canvas: HTMLCanvasElement) => void
    destroy: () => void
}

export const createInventoryPanel = (cb: InventoryPanelCallbacks): InventoryPanel => {
    const visible = ref(false)
    const version = ref(0)

    const anchors = shallowRef<SlotAnchors>(new Map())

    const setVisible = (v: boolean): void => {
        visible.value = v
        if (v) version.value += 1
    }

    const handle = mountVue(InventoryPanelView, {
        cb,
        visible,
        version,
        onRequestClose: () => setVisible(false),
        anchors,
    })
    const host = handle.host.querySelector<HTMLElement>('.inv-panel__preview-host')
    if (!host) throw new Error('装备预览挂载点缺失')

    return {
        toggle: () => setVisible(!visible.value),
        setVisible,
        isVisible: () => visible.value,
        refresh: () => { version.value += 1 },
        setAnchors: value => { anchors.value = value },
        attachPreview: canvas => host.prepend(canvas),
        destroy: () => {
            handle.unmount()
        },
    }
}
