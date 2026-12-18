import {ref} from 'vue'
import type {TerrainSculpt} from '../edit/sculpt.ts'
import type {SourceEmitter} from '../../../box/base/types/event_emitter.ts'
import {mountVue} from '../../../../ui/mount.ts'
import SculptPanel from './SculptPanel.vue'

/** 地形雕刻面板所需的地形源最小接口（便于测试注入，避免依赖完整 `TerrainContext`） */
export interface TerrainSculptPanelSource {
    getSelectedId: () => number | undefined
    readonly events: SourceEmitter
}

/**
 * 地形雕刻面板（编辑模式）：仅当选中某个地形时显示，含「启用雕刻」复选框。
 * 取消选中时隐藏并强制关闭雕刻（避免无 UI 可操作却仍拦截滚轮）。
 * 启用时通过 `onToggle` 通知编辑模式关闭相机滚轮缩放（保留旋转 / 平移与实体选中）。
 */
export const setupTerrainSculptPanel = (
    sculpt: TerrainSculpt,
    terrainSources: readonly TerrainSculptPanelSource[],
    onToggle: (enabled: boolean) => void,
): (() => void) => {
    const hasSelection = (): boolean => terrainSources.some(ts => ts.getSelectedId() !== undefined)
    const visible = ref(hasSelection())
    const enabled = ref(false)

    const setVisible = (nextVisible: boolean): void => {
        visible.value = nextVisible
        if (nextVisible) return
        enabled.value = false
        if (sculpt.isEnabled()) {
            sculpt.setEnabled(false)
            onToggle(false)
        }
    }

    const handle = mountVue(SculptPanel, {
        visible,
        enabled,
        onChange: (checked: boolean) => {
            enabled.value = checked
            sculpt.setEnabled(checked)
            onToggle(checked)
        },
    })

    const unsubscribers = terrainSources.map(ts => ts.events.on('select', () => { setVisible(hasSelection()) }))
    setVisible(hasSelection())

    return () => {
        for (const unsubscribe of unsubscribers) unsubscribe()
        handle.unmount()
    }
}
