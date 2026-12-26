import {ref} from 'vue'
import type {InventoryState} from '../../../inventory/types.ts'
import {mountVue} from '../../../ui/mount.ts'
import ContainerPanelView from './ContainerPanel.vue'

export interface ContainerPanelCallbacks {
    getPlayerInventory: () => InventoryState
    /** 任意移动 / 转移后回调（用于刷新外部 UI） */
    onChanged?: () => void
}

export interface ContainerPanel {
    /** 打开指定容器（箱子持有其 InventoryState 引用）；containerId 用于标题本地化显示 */
    open: (container: InventoryState, containerId?: number) => void
    close: () => void
    isVisible: () => boolean
    refresh: () => void
    destroy: () => void
}

/**
 * 双栏容器面板：左侧玩家背包、右侧箱子，均为俄罗斯方块网格；
 * 支持栏内拖拽移动、跨栏拖拽存取、双击快速转移。
 */
export const createContainerPanel = (cb: ContainerPanelCallbacks): ContainerPanel => {
    const visible = ref(false)
    // 两栏拖拽按背包身份区分栏内移动和跨栏转移。沿用容器原引用，由版本号通知界面。
    let chest: InventoryState | undefined
    const titleId = ref<number | undefined>(undefined)
    const version = ref(0)

    const close = (): void => {
        visible.value = false
        chest = undefined
    }

    const handle = mountVue(ContainerPanelView, {
        cb,
        visible,
        getChest: () => chest,
        titleId,
        version,
        onRequestClose: close,
    })

    return {
        open: (container, containerId) => {
            chest = container
            titleId.value = containerId
            visible.value = true
            version.value += 1
        },
        close,
        isVisible: () => visible.value,
        refresh: () => {
            if (visible.value) version.value += 1
        },
        destroy: () => {
            close()
            handle.unmount()
        },
    }
}
