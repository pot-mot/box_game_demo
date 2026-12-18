import {ref} from 'vue'
import type {WebGLRenderer} from 'three'
import {createShowcaseMenu} from './menu.ts'
import type {ShowcaseMenu} from './menu.ts'
import {SHOWCASE_MODULES} from './modules/index.ts'
import type {ShowcaseModuleId, ShowcaseModuleRuntime} from './module.ts'
import {mountVue} from '../../ui/mount.ts'
import ShowcaseBackButton from './ShowcaseBackButton.vue'

/** 展示模式控制器：遵循 modes 分包约定，updater 由主页单 RAF 循环统一调度 */
export interface ShowcaseModeController {
    readonly updater: (dt: number) => void
    readonly exit: () => void
}

/** 展示模式装配所需的宿主上下文 */
export interface ShowcaseModeHost {
    readonly renderer: WebGLRenderer
    readonly onExit: () => void
}

export const setupShowcaseMode = (host: ShowcaseModeHost): ShowcaseModeController => {
    const {renderer, onExit} = host

    let current: ShowcaseModuleRuntime | undefined
    const backVisible = ref(false)

    const disposeCurrent = (): void => {
        current?.dispose()
        current = undefined
    }

    const backToMenu = (): void => {
        disposeCurrent()
        backVisible.value = false
        menu.show()
    }

    const backHandle = mountVue(ShowcaseBackButton, {visible: backVisible, onBack: backToMenu})

    const selectModule = (id: ShowcaseModuleId): void => {
        const module = SHOWCASE_MODULES.find(m => m.id === id)
        if (module === undefined) return
        disposeCurrent()
        current = module.setup({renderer})
        menu.hide()
        backVisible.value = true
    }

    const menu: ShowcaseMenu = createShowcaseMenu(SHOWCASE_MODULES, id => selectModule(id))

    const updater = (dt: number): void => {
        current?.updater(dt)
    }

    const exit = (): void => {
        disposeCurrent()
        menu.dispose()
        backHandle.unmount()
        onExit()
    }

    return {updater, exit}
}
