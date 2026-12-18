import {ref} from 'vue'
import type {ShowcaseModule, ShowcaseModuleId} from './module.ts'
import {mountVue} from '../../ui/mount.ts'
import ShowcaseMenuView from './ShowcaseMenu.vue'

/** 展示模式二级菜单：进入展示模式后先显示，选择具体子模块 */
export interface ShowcaseMenu {
    /** 显示菜单（隐藏后重新显示时复用同一 DOM） */
    readonly show: () => void
    readonly hide: () => void
    readonly dispose: () => void
}

/**
 * 创建二级菜单。仅负责条目展示与选择回调，具体模块装配由展示模式控制器负责。
 * 菜单 z-index 低于设置面板（200），保证右上角设置齿轮 / 返回主页面始终可点。
 */
export const createShowcaseMenu = (
    modules: readonly ShowcaseModule[],
    onSelect: (id: ShowcaseModuleId) => void,
): ShowcaseMenu => {
    const visible = ref(true)
    const handle = mountVue(ShowcaseMenuView, {modules, visible, onSelect})

    return {
        show: () => { visible.value = true },
        hide: () => { visible.value = false },
        dispose: () => { handle.unmount() },
    }
}
