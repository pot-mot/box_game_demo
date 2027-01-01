import {createApp, defineComponent, h, onBeforeUnmount, onMounted} from 'vue'
import {createRouter, createWebHashHistory, RouterView} from 'vue-router'
import {clearPanels, PanelOutlet} from '../ui/mount.ts'
import type {SaveData} from '../save_load/types.ts'
import {GAME_MODE_VALUES, type GameMode} from './constants.ts'
import {showSceneLoading} from './scene_loading.ts'
import StartupScreen from './StartupScreen.vue'

export interface ModeSession {
    readonly mode: GameMode
    readonly saveData?: SaveData
    readonly loading: ReturnType<typeof showSceneLoading>
    readonly signal: AbortSignal
    readonly exitToStartup: () => void
}

/** 路由只保存模式名。存档按普通对象传给下一次装配，不写入 URL 或浏览器历史。 */
export const mountGame = (parent: HTMLElement, start: (session: ModeSession) => void): void => {
    let pending: {mode: GameMode; data?: SaveData} | undefined
    const onStart = (mode: GameMode, data?: SaveData): void => {
        pending = {mode, data}
        void router.push({name: mode})
    }
    const exitToStartup = (): void => {
        if (router.options.history.state.back === '/') router.back()
        else void router.replace('/')
    }

    const modeView = (mode: GameMode) => defineComponent({
        name: 'GameScene',
        setup: () => {
            const session = new AbortController()
            const {signal} = session
            const saveData = pending?.mode === mode ? pending.data : undefined
            pending = undefined
            onMounted(() => start({mode, saveData, loading: showSceneLoading(), signal, exitToStartup}))
            onBeforeUnmount(() => {
                session.abort()
                clearPanels()
            })
            return () => null
        },
    })

    const router = createRouter({
        history: createWebHashHistory(),
        routes: [
            {path: '/', component: StartupScreen, props: {onStart}},
            ...GAME_MODE_VALUES.map(mode => ({path: '/' + mode, name: mode, component: modeView(mode)})),
            {path: '/:pathMatch(.*)*', redirect: '/'},
        ],
    })
    createApp({render: () => [h(PanelOutlet), h(RouterView)]}).use(router).mount(parent)
}
