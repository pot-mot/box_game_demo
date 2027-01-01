import {ref} from 'vue'
import type {WebGLRenderer} from 'three'
import {createShowcaseMenu} from './menu.ts'
import type {ShowcaseMenu} from './menu.ts'
import {SHOWCASE_MODULES} from './modules/index.ts'
import {showSceneLoading} from '../scene_loading.ts'
import type {ShowcaseModule, ShowcaseModuleId, ShowcaseModuleRuntime} from './module.ts'
import {mountVue} from '../../ui/mount.ts'
import ShowcaseBackButton from './ShowcaseBackButton.vue'

/** 展示模式控制器：遵循 modes 分包约定，updater 由主页单 RAF 循环统一调度 */
export interface ShowcaseModeController {
    readonly updater: (dt: number) => void
    readonly dispose: () => void
}

/** 展示模式装配所需的宿主上下文 */
export interface ShowcaseModeHost {
    readonly renderer: WebGLRenderer
    readonly retainPrograms: () => void
}

export const setupShowcaseMode = (host: ShowcaseModeHost): ShowcaseModeController => {
    const {renderer} = host

    let current: ShowcaseModuleRuntime | undefined
    const backVisible = ref(false)
    let pending: {
        readonly module: ShowcaseModule
        readonly loading: ReturnType<typeof showSceneLoading>
        phase: 'cover' | 'setup' | 'render' | 'failed'
    } | undefined

    const disposeCurrent = (): void => {
        pending?.loading.close()
        pending = undefined
        if (current) host.retainPrograms()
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
        pending = {module, loading: showSceneLoading(), phase: 'cover'}
    }

    const menu: ShowcaseMenu = createShowcaseMenu(SHOWCASE_MODULES, id => selectModule(id))

    const updater = (dt: number): void => {
        if (!pending) {
            current?.updater(dt)
            return
        }
        const task = pending
        if (task.phase === 'failed') return
        // 先留一帧绘制遮罩，仍由主页的单帧循环驱动装配和首帧。
        if (task.phase === 'cover') {
            task.phase = 'setup'
            return
        }
        try {
            if (task.phase === 'setup') {
                current = task.module.setup({renderer})
                menu.hide()
                backVisible.value = true
                task.phase = 'render'
            }
            current?.updater(dt)
            if (!current?.isLoading?.() && task.loading.finishFrame()) {
                pending = undefined
                renderer.domElement.focus()
            }
        } catch (error) {
            task.phase = 'failed'
            task.loading.fail(error)
        }
    }

    const dispose = (): void => {
        disposeCurrent()
        menu.dispose()
        backHandle.unmount()
    }

    return {updater, dispose}
}
