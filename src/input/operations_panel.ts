import type {MouseOperationsMode} from './types.ts'
import {mountVue, type VueMountHandle} from '../ui/mount.ts'
import OperationsPanel from './OperationsPanel.vue'

/**
 * 创建并打开操作设置面板（键盘 + 鼠标）。
 * @param mode 当前模式，决定“不可修改”的鼠标操作清单
 */
export const openOperationsPanel = (mode: MouseOperationsMode): VueMountHandle => {
    const handle = mountVue(OperationsPanel, {
        mode,
        onClose: () => {
            handle.unmount()
        },
    })
    return handle
}
