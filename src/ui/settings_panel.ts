/**
 * 设置面板（右上角齿轮按钮）。
 * 提供语言切换、回到主页面、打开操作设置的入口；play 模式额外提供「传送至最近存档点」（脱困）。
 * @param openOperations 打开操作设置面板（键盘 + 鼠标绑定）
 * @param onReturnHome 可选，覆盖“返回主页面”的默认 reload 行为（展示模式需优雅退出）
 * @param onTeleportToSave 可选，play 模式「传送至最近存档点」回调（脱困）
 * @param onSaveWorld 可选，手动存档回调（编辑 / 游玩模式；游玩模式 Ctrl+S 已禁用，改由菜单触发）
 */
import type {LightingPreset} from '../render/lighting.ts'
import SettingsPanel from './SettingsPanel.vue'
import {mountVue, type VueMountHandle} from './mount.ts'

export const setupSettingsPanel = (
    openOperations: () => void,
    onReturnHome?: () => void,
    onTeleportToSave?: () => void,
    onSaveWorld?: () => void,
    onLightingChange?: (preset: LightingPreset) => void,
): VueMountHandle => {
    const handle = mountVue(SettingsPanel, {
        openOperations,
        ...(onLightingChange !== undefined ? {onLightingChange} : {}),
        ...(onReturnHome !== undefined ? {
            onReturnHome: () => {
                // 展示模式原地返回启动屏，先释放齿轮、菜单和文档点击监听。
                handle.unmount()
                onReturnHome()
            },
        } : {}),
        ...(onTeleportToSave !== undefined ? {onTeleportToSave} : {}),
        ...(onSaveWorld !== undefined ? {onSaveWorld} : {}),
    })
    return handle
}
