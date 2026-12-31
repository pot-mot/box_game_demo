import type {StageFrame} from './actor_framing.ts'
import {ref} from 'vue'
import type {ActorStatus} from './actor.ts'
import type {ShowcaseDebugKind} from './actor_debug.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {mountVue} from '../../ui/mount.ts'
import ShowcasePanelView, {type ShowcaseRefreshState} from './ShowcasePanel.vue'

/** 面板控件的回调（由模式装配注入实际控制逻辑） */
export interface PanelCallbacks {
    readonly onLayout?: (frame: StageFrame) => void
    readonly onPreview?: (open: boolean) => void
    readonly onTogglePause: () => void
    readonly onStep: () => void
    readonly onSpeed: (speed: number) => void
    readonly onFocus: (actorId: number | null) => void
    readonly onDebugToggle: (kind: ShowcaseDebugKind, on: boolean) => void
    readonly onTab?: (key: string) => void
    readonly onAction?: (value: string) => void
}

/** 建行所需的静态信息 */
export interface PanelRowInfo {
    readonly preview?: () => Omit<import('./actor.ts').ShowcaseActorInit, 'scene'>
    readonly id: number
    readonly nameOf: () => string
    readonly subOf: () => string
    readonly colorHex: string
}

/** Tab 条目 */
export interface PanelTab {
    readonly key: string
    readonly labelKey: StringLocaleKey
}

export interface ShowcasePanel {
    setInfos: (infos: readonly PanelRowInfo[], activeTabKey?: string) => void
    refresh: (
        statuses: readonly ActorStatus[],
        playing: boolean,
        speed: number,
        focusedId: number | null,
        debug: Readonly<Record<ShowcaseDebugKind, boolean>>,
    ) => void
    dispose: () => void
}

export interface PanelActionChoice {
    readonly value: string
    readonly labelKey: StringLocaleKey
}

export interface PanelOptions {
    readonly titleKey?: StringLocaleKey
    readonly subtitleKey?: StringLocaleKey
    readonly tabs?: readonly PanelTab[]
    readonly actionSelect?: {
        readonly labelKey: StringLocaleKey
        readonly initialValue: string
        readonly choices: readonly PanelActionChoice[]
    }
}

export const createPanel = (
    initialInfos: readonly PanelRowInfo[],
    callbacks: PanelCallbacks,
    options?: PanelOptions,
): ShowcasePanel => {
    const infos = ref<readonly PanelRowInfo[]>(initialInfos)
    const activeTabKey = ref<string | undefined>(options?.tabs?.[0]?.key)
    const state = ref<ShowcaseRefreshState>({
        statuses: [],
        playing: true,
        speed: 1,
        focusedId: null,
        debug: {collision: false, hurt: false, attack: false},
    })

    const handle = mountVue(ShowcasePanelView, {
        infos,
        activeTabKey,
        state,
        callbacks,
        ...(options !== undefined ? {options} : {}),
    })

    return {
        setInfos: (next, tabKey) => {
            infos.value = next
            if (tabKey !== undefined) activeTabKey.value = tabKey
        },
        refresh: (statuses, playing, speed, focusedId, debug) => {
            state.value = {statuses, playing, speed, focusedId, debug: {...debug}}
        },
        dispose: () => {
            handle.unmount()
        },
    }
}
