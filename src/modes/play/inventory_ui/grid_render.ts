import type {InventoryState} from '../../../inventory/types.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import InventoryGrid from './InventoryGrid.vue'

export interface GridRenderOptions {
    getInventory: () => InventoryState
    /** 物品按下（拖拽 / 选择） */
    onItemPointerDown: (ev: PointerEvent, instanceId: string) => void
    /** 物品双击（快速转移，用于双栏容器） */
    onItemDoubleClick?: (instanceId: string) => void
    selectedId?: string
    /** 空背包占位文案 */
    emptyHint?: string
}

const mountedHandles = new WeakMap<HTMLElement, VueMountHandle>()

/**
 * 把某个背包（玩家 / 箱子）渲染进容器：背景格线 + 俄罗斯方块形状物品。
 * 供背包面板与双栏容器面板共用，底层由 `InventoryGrid.vue` 渲染。
 */
export const renderInventoryGrid = (container: HTMLElement, options: GridRenderOptions): void => {
    mountedHandles.get(container)?.unmount()
    const handle = mountVue(
        InventoryGrid,
        {
            inventory: options.getInventory(),
            version: 0,
            ...(options.selectedId !== undefined ? {selectedId: options.selectedId} : {}),
            onItemPointerDown: options.onItemPointerDown,
            ...(options.onItemDoubleClick !== undefined ? {onItemDoubleClick: options.onItemDoubleClick} : {}),
        },
        container,
    )
    mountedHandles.set(container, handle)
}
