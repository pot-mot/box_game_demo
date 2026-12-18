import {ref} from 'vue'
import type {PanelContext} from '../../box/base/ui/index.ts'
import type {InteractableContext} from '../types.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import InteractablePanel from './InteractablePanel.vue'

export const createInteractablePanel = (ctx: Omit<InteractableContext, 'panel'>): PanelContext => {
    const refreshTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            handle?.unmount()
            refreshTick.value += 1
            handle = mountVue(InteractablePanel, {ctx, refreshTick}, container)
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
