import {ref} from 'vue'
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
    /** 挂载模型预览画布（P4），置于环绕槽位之下 */
    attachPreview: (canvas: HTMLCanvasElement) => void
    /** 供 P4 预览画布挂载点（右侧容器） */
    readonly rightColumn: HTMLElement
    destroy: () => void
}

export const createInventoryPanel = (cb: InventoryPanelCallbacks): InventoryPanel => {
    const visible = ref(false)
    const version = ref(0)

    let rightColumnEl: HTMLElement | undefined
    let previewHostEl: HTMLElement | undefined
    let slotsLayerEl: HTMLElement | undefined

    const setVisible = (v: boolean): void => {
        visible.value = v
        if (v) version.value += 1
    }

    const handle = mountVue(InventoryPanelView, {
        cb,
        visible,
        version,
        onRequestClose: () => setVisible(false),
        onRegisterHosts: (hosts: {readonly rightColumn: HTMLElement; readonly previewHost: HTMLElement; readonly slotsLayer: HTMLElement}) => {
            rightColumnEl = hosts.rightColumn
            previewHostEl = hosts.previewHost
            slotsLayerEl = hosts.slotsLayer
        },
    })

    /* 直接通过 DOM 结构解析宿主（Vue 挂载同步完成，无需等待 onMounted 外部回调） */
    const panelEl = handle.host.querySelector<HTMLElement>('.dc-panel')!
    const bodyEl = panelEl.children[1] as HTMLElement
    rightColumnEl = rightColumnEl ?? (bodyEl.children[1] as HTMLElement)
    previewHostEl = previewHostEl ?? (rightColumnEl.children[0] as HTMLElement)
    slotsLayerEl = slotsLayerEl ?? (previewHostEl.children[0] as HTMLElement)

    return {
        toggle: () => setVisible(!visible.value),
        setVisible,
        isVisible: () => visible.value,
        refresh: () => { version.value += 1 },
        attachPreview: (canvas: HTMLCanvasElement) => {
            if (previewHostEl !== undefined && slotsLayerEl !== undefined) {
                previewHostEl.insertBefore(canvas, slotsLayerEl)
            }
        },
        rightColumn: rightColumnEl,
        destroy: () => {
            handle.unmount()
        },
    }
}
