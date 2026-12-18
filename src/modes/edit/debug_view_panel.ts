import type {CharacterDebugView} from '../../character/debug_views.ts'
import {mountVue} from '../../ui/mount.ts'
import DebugViewPanel from './DebugViewPanel.vue'

/** 可独立控制调试可视化的最小角色系统接口 */
export interface EditDebugViewSource {
    readonly setDebugVisible: (view: CharacterDebugView, visible: boolean) => void
}

/**
 * 编辑模式「显示控制」小面板：位于实体列表上方，各类角色调试可视化各自独立勾选。
 * 默认全部关闭；勾选后对全部角色常态显示，且不再由选中状态绕过开关。
 */
export const setupEditDebugPanel = (source: EditDebugViewSource): HTMLElement => {
    const handle = mountVue(DebugViewPanel, {source})
    return handle.host.querySelector<HTMLElement>('#edit-debug-panel')!
}
