import {ref} from 'vue'
import type {PanelContext} from '../../common/ui'
import type {Box, BoxEntityContext} from '../types'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import BoxPanel from './BoxPanel.vue'

/** 实体列表行文本（含坐标，供编辑模式列表 / 自动化测试读取世界位置） */
export const formatRowText = (box: Box): string => {
    let text = `#${box.id}  (${box.mesh.position.x.toFixed(1)}, ${box.mesh.position.y.toFixed(1)}, ${box.mesh.position.z.toFixed(1)})  ${box.config.width}×${box.config.height}×${box.config.depth}  m:${box.config.mass}`
    const dest = box.runtime.destructible
    if (dest !== undefined) text += `  HP:${dest.health.toFixed(0)}/${dest.maxHealth}`
    const burn = box.runtime.burning
    if (burn !== undefined) text += `  B:${burn.health.toFixed(0)}/${burn.maxHealth}`
    const elastic = box.runtime.elastic
    if (elastic !== undefined) text += `  Δ:${elastic.def[0].toFixed(3)}/${elastic.def[1].toFixed(3)}/${elastic.def[2].toFixed(3)}`
    return text
}

export const createBoxPanel = (ctx: Omit<BoxEntityContext, 'panel'>): PanelContext => {
    const refreshTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            handle?.unmount()
            refreshTick.value += 1
            handle = mountVue(BoxPanel, {ctx, refreshTick}, container)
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
