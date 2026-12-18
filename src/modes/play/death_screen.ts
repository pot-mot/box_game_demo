/**
 * 死亡重启弹窗
 */
import {mountVue, type VueMountHandle} from '../../ui/mount.ts'
import DeathScreenView from './DeathScreen.vue'

export interface DeathScreen {
    show: () => void
    destroy: () => void
}

export const createDeathScreen = (onRestart: () => void, onBackToMenu: () => void): DeathScreen => {
    let handle: VueMountHandle | undefined

    const destroy = (): void => {
        if (handle === undefined) return
        handle.unmount()
        handle = undefined
    }

    const show = (): void => {
        if (handle !== undefined) return
        handle = mountVue(DeathScreenView, {
            onRestart: () => {
                destroy()
                onRestart()
            },
            onBackToMenu: () => {
                destroy()
                onBackToMenu()
            },
        })
    }

    return {show, destroy}
}
