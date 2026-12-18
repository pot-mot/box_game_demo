import {ref} from 'vue'
import type {PanelContext} from '../../box/base/ui/index.ts'
import type {ItemEntityContext} from '../types.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import ItemPanel from './ItemPanel.vue'

/** 掉落物编辑面板：只读展示 + 删除（掉落内容由拾取 / 世界逻辑驱动） */
export const createItemPanel = (ctx: Omit<ItemEntityContext, 'panel'>): PanelContext => {
    const refreshTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container) => {
            handle?.unmount()
            refreshTick.value += 1
            handle = mountVue(ItemPanel, {ctx, refreshTick}, container)
        },
        destroy: () => {
            handle?.unmount()
            handle = undefined
        },
        update: () => {
            refreshTick.value += 1
        },
    }
}
