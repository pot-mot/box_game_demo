import {ref} from 'vue'
import type {PanelContext} from '../../../box/base/ui'
import type {TerrainContext} from '../types'
import type {StringLocaleKey} from '../../../../i18n/index.ts'
import {mountVue, type VueMountHandle} from '../../../../ui/mount.ts'
import TerrainPanel from './TerrainPanel.vue'

export const createTerrainPanel = (
    ctx: Omit<TerrainContext, 'panel'>,
    generatorOptions: {id: string; labelKey: StringLocaleKey}[],
): PanelContext => {
    const refreshTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            handle?.unmount()
            refreshTick.value += 1
            handle = mountVue(TerrainPanel, {ctx, generatorOptions, refreshTick}, container)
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
