import {ref} from 'vue'
import type {PanelContext} from '../../box/base/ui'
import type {Area, AreaEntityContext, AreaShape} from '../types'
import {enabledFields} from '../constants.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import AreaPanel from './AreaPanel.vue'

const shapeSummaryOf = (shape: AreaShape): string => {
    if (shape.kind === 'box') return `${shape.width}×${shape.height}×${shape.depth}`
    if (shape.kind === 'sphere') return `r${shape.radius}`
    return `r${shape.radius}×h${shape.height}`
}

/** 实体列表行文本（含坐标，供编辑模式列表 / 自动化测试读取世界位置） */
export const formatRowText = (area: Area): string => {
    const p = area.mesh.position
    const fields = enabledFields(area.config.fields)
    return `#${area.id}  (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})  ${shapeSummaryOf(area.config.shape)}  ${area.config.material}  [${fields.join(',')}]`
}

export const createAreaPanel = (ctx: Omit<AreaEntityContext, 'panel'>): PanelContext => {
    const refreshTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            handle?.unmount()
            refreshTick.value += 1
            handle = mountVue(AreaPanel, {ctx, refreshTick}, container)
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
