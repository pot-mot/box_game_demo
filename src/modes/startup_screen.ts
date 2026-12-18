import type {GameMode} from './constants.ts'
import type {SaveData} from '../save_load/types.ts'
import {mountVue, type VueMountHandle} from '../ui/mount.ts'
import StartupScreen from './StartupScreen.vue'

export interface StartupHandlers {
    onStart: (mode: GameMode, saveData?: SaveData) => void
}

/** 创建启动界面：标题 + 模式按钮 + 导入存档 + 语言切换 */
export const setupStartupScreen = (handlers: StartupHandlers): VueMountHandle => {
    const handle = mountVue(StartupScreen, {
        onStart: (mode: GameMode, saveData?: SaveData) => {
            handle.unmount()
            handlers.onStart(mode, saveData)
        },
    })
    return handle
}
