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
        const {position, quaternion} = entity.mesh
        // 反向坡道的 XYZ 欧拉角会把半圈偏航分解到 X 和 Z。
        const yaw = Math.round(Math.atan2(quaternion.y, quaternion.w) * 4 / Math.PI)
        Object.assign(form.value, entity.config, {
            width: entity.config.width ?? entity.config.size,
            x: Number(position.x.toFixed(2)),
            y: Number(position.y.toFixed(2)),
            z: Number(position.z.toFixed(2)),
            yaw: ((yaw % 4 + 4) % 4) * 90,
        })
    }
    const onApply = (): void => {
        const id = ctx.getSelectedId()
        if (id === undefined) return
        const {x, y, z, yaw, axis, material} = form.value
        const size = Math.max(1, Math.min(SLOPE_BLOCK_MAX_SIZE, Math.trunc(form.value.size) || DEFAULT_SLOPE_BLOCK_CONFIG.size))
        const entity = ctx.getById(id)
        if (entity === undefined) return
        const width = Math.max(1, Math.min(SLOPE_BLOCK_MAX_SIZE, Math.trunc(form.value.width ?? size) || size))
        ctx.updateConfig(id, {...entity.config, size, width, axis, material})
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
