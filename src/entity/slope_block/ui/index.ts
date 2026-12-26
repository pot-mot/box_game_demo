import {ref} from 'vue'
import type {PanelContext} from '../../common/ui/index.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import {SLOPE_BLOCK_MAX_SIZE} from '../constants.ts'
import type {SlopeBlockContext} from '../types.ts'
import {DEFAULT_SLOPE_BLOCK_CONFIG} from '../validation.ts'
import SlopeBlockPanel from './SlopeBlockPanel.vue'

export const createSlopeBlockPanel = (ctx: Omit<SlopeBlockContext, 'panel'>): PanelContext => {
    let handle: VueMountHandle | undefined
    const form = ref({...DEFAULT_SLOPE_BLOCK_CONFIG, x: 0, y: 0, z: 0, yaw: 0})
    const refresh = (): void => {
        if (handle === undefined || handle.host.contains(document.activeElement)) return
        const entity = ctx.getById(ctx.getSelectedId() ?? -1)
        if (entity === undefined) return
        const {position, rotation} = entity.mesh
        Object.assign(form.value, entity.config, {
            x: Number(position.x.toFixed(2)),
            y: Number(position.y.toFixed(2)),
            z: Number(position.z.toFixed(2)),
            yaw: Math.round(rotation.y * 2 / Math.PI) * 90,
        })
    }
    const onApply = (): void => {
        const id = ctx.getSelectedId()
        if (id === undefined) return
        const {x, y, z, yaw, axis, material} = form.value
        const size = Math.max(1, Math.min(SLOPE_BLOCK_MAX_SIZE, Math.trunc(form.value.size) || DEFAULT_SLOPE_BLOCK_CONFIG.size))
        ctx.updateConfig(id, {size, axis, material})
        if ([x, y, z].every(Number.isFinite)) {
            ctx.setTransform(id, {x, y, z}, {x: 0, y: Number.isFinite(yaw) ? yaw : 0, z: 0})
        }
    }
    const onDelete = (): void => {
        const id = ctx.getSelectedId()
        if (id !== undefined) ctx.remove(id)
    }
    return {
        render: container => {
            handle?.unmount()
            handle = mountVue(SlopeBlockPanel, {form: form.value, onApply, onDelete}, container)
            refresh()
        },
        destroy: () => {
            handle?.unmount()
            handle = undefined
        },
        update: refresh,
    }
}
