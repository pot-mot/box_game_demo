import {ref} from 'vue'
import type {BuildingBrush} from '../edit/brush.ts'
import type {BuildingGeneratorContext} from '../types/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import BrushPanel from './BrushPanel.vue'

/** 面板只依赖建筑源的选中事件与当前选中 id */
type BuildingSelectionSource = Pick<BuildingGeneratorContext, 'events' | 'getSelectedId'>

/**
 * 建造笔刷面板（编辑模式）：工具 / 材质 / 道具种类 / 预制体参数 + 启用开关。
 * 默认隐藏，仅当建筑源选中某个建筑（`select` 事件 id 非空）时显示；
 * 取消选中时隐藏并强制关闭笔刷（避免无 UI 可操作却仍拦截指针）。
 * 启用时通过 `onToggle` 通知编辑模式关闭实体选中 / 生成交互。
 */
export const setupBuildingBrushPanel = (
    brush: BuildingBrush,
    building: BuildingSelectionSource,
    onToggle: (enabled: boolean) => void,
): (() => void) => {
    const visible = ref(building.getSelectedId() !== undefined)
    const enabled = ref(false)

    const setVisible = (nextVisible: boolean): void => {
        visible.value = nextVisible
        if (nextVisible) return
        enabled.value = false
        if (brush.isEnabled()) {
            brush.setEnabled(false)
            onToggle(false)
        }
    }

    const handle = mountVue(BrushPanel, {
        brush,
        visible,
        enabled,
        onEnableChange: (checked: boolean) => {
            enabled.value = checked
            brush.setEnabled(checked)
            onToggle(checked)
        },
    })

    const unsubscribe = building.events.on('select', (id) => {
        setVisible(id !== undefined)
    })

    setVisible(building.getSelectedId() !== undefined)

    return () => {
        unsubscribe()
        handle.unmount()
    }
}
