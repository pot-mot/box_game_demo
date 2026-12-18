import {ref} from 'vue'
import type {PanelContext} from '../../box/base/ui'
import type {BuildingGeneratorContext, BuildingWorld} from '../types'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import BuildingPanel from './BuildingPanel.vue'

export const formatRowText = (world: BuildingWorld): string =>
    `#${world.id}  ${world.config.recipe}  seed:${world.config.seed}  chunks:${world.chunks.size}`

export const createBuildingPanel = (ctx: Omit<BuildingGeneratorContext, 'panel'>): PanelContext => {
    const refreshTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            handle?.unmount()
            refreshTick.value += 1
            handle = mountVue(BuildingPanel, {ctx, refreshTick}, container)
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
