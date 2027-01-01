import {
    ANIM_SELECT_ID,
    BONE_FORM_SELECT_ID,
    BONE_TIMELINE_ZOOM_ID,
    HANDEDNESS_SELECT_ID,
    TIMELINE_MAX_HEIGHT,
    TIMELINE_MIN_HEIGHT,
    TIMELINE_MAX_PX_PER_SEC,
    TIMELINE_MIN_PX_PER_SEC,
} from './constants.ts'
import {nextTick} from 'vue'
import {mountVue} from '../../ui/mount.ts'
import TimelineControlsView from './TimelineControls.vue'

/** 时间轴控制条 DOM 句柄（事件绑定由时间轴主装配完成） */
export interface TimelineControls {
    /** 控制条容器（武器控制等需追加控件） */
    readonly bar: HTMLElement
    readonly formSelect: HTMLSelectElement
    readonly playBtn: HTMLButtonElement
    readonly stopBtn: HTMLButtonElement
    readonly loopInput: HTMLInputElement
    readonly animSelect: HTMLSelectElement
    readonly newAnimBtn: HTMLButtonElement
    readonly renameAnimBtn: HTMLButtonElement
    readonly durationInput: HTMLInputElement
    readonly speedInput: HTMLInputElement
    /** 时间轴缩放（px/秒）；回车生效 */
    readonly zoomInput: HTMLInputElement
    readonly addKeyBtn: HTMLButtonElement
    readonly addEventBtn: HTMLButtonElement
    readonly delKeyBtn: HTMLButtonElement
    readonly copyBtn: HTMLButtonElement
    readonly pasteBtn: HTMLButtonElement
    readonly onionBtn: HTMLButtonElement
    readonly undoBtn: HTMLButtonElement
    readonly redoBtn: HTMLButtonElement
    readonly exportBtn: HTMLButtonElement
    readonly importBtn: HTMLButtonElement
    /** 惯用手预览下拉（左撇子 = 聚焦骨架整体镜像；行为由时间轴主装配绑定） */
    readonly handednessSelect: HTMLSelectElement
    readonly handednessLabel: HTMLElement
    /** 当前面板高度（px，拖拽顶边改变） */
    readonly getHeight: () => number
}

/** 解析时间轴缩放输入；无效返回 undefined，有效则夹取到允许范围 */
export const normalizeTimelineZoom = (raw: string): number | undefined => {
    const value = Number(raw)
    if (!Number.isFinite(value) || value <= 0) return undefined
    return Math.max(TIMELINE_MIN_PX_PER_SEC, Math.min(TIMELINE_MAX_PX_PER_SEC, value))
}

/**
 * 创建时间轴控制条（含可拖拽顶边手柄）：底层由 `TimelineControls.vue` 渲染。
 */
export const createTimelineControls = async (
    container: HTMLElement,
    initialHeight: number,
    onHeightChange: (height: number) => void,
): Promise<TimelineControls> => {
    let panelHeight = initialHeight

    const host = document.createElement('div')
    host.style.display = 'contents'
    container.appendChild(host)

    mountVue(
        TimelineControlsView,
        {
            onDragStart: (e: MouseEvent) => {
                const startY = e.clientY
                const startHeight = panelHeight
                const onMove = (ev: MouseEvent): void => {
                    panelHeight = Math.max(TIMELINE_MIN_HEIGHT, Math.min(TIMELINE_MAX_HEIGHT, startHeight + (startY - ev.clientY)))
                    onHeightChange(panelHeight)
                }
                const onUp = (): void => {
                    window.removeEventListener('mousemove', onMove)
                    window.removeEventListener('mouseup', onUp)
                }
                window.addEventListener('mousemove', onMove)
                window.addEventListener('mouseup', onUp)
            },
        },
        host,
    )

    await nextTick()
    return {
        bar: host.querySelector<HTMLElement>('[data-timeline-bar]')!,
        formSelect: host.querySelector<HTMLSelectElement>(`#${BONE_FORM_SELECT_ID}`)!,
        playBtn: host.querySelector<HTMLButtonElement>('#bone-timeline-play')!,
        stopBtn: host.querySelector<HTMLButtonElement>('#bone-timeline-stop')!,
        loopInput: host.querySelector<HTMLInputElement>('[data-timeline-loop]')!,
        animSelect: host.querySelector<HTMLSelectElement>(`#${ANIM_SELECT_ID}`)!,
        newAnimBtn: host.querySelector<HTMLButtonElement>('[data-timeline-new]')!,
        renameAnimBtn: host.querySelector<HTMLButtonElement>('[data-timeline-rename]')!,
        durationInput: host.querySelector<HTMLInputElement>('[data-timeline-duration]')!,
        speedInput: host.querySelector<HTMLInputElement>('[data-timeline-speed]')!,
        zoomInput: host.querySelector<HTMLInputElement>(`#${BONE_TIMELINE_ZOOM_ID}`)!,
        addKeyBtn: host.querySelector<HTMLButtonElement>('[data-timeline-add-key]')!,
        addEventBtn: host.querySelector<HTMLButtonElement>('[data-timeline-add-event]')!,
        delKeyBtn: host.querySelector<HTMLButtonElement>('[data-timeline-del-key]')!,
        copyBtn: host.querySelector<HTMLButtonElement>('[data-timeline-copy]')!,
        pasteBtn: host.querySelector<HTMLButtonElement>('[data-timeline-paste]')!,
        onionBtn: host.querySelector<HTMLButtonElement>('[data-timeline-onion]')!,
        undoBtn: host.querySelector<HTMLButtonElement>('#bone-timeline-undo')!,
        redoBtn: host.querySelector<HTMLButtonElement>('#bone-timeline-redo')!,
        exportBtn: host.querySelector<HTMLButtonElement>('[data-timeline-export]')!,
        importBtn: host.querySelector<HTMLButtonElement>('[data-timeline-import]')!,
        handednessSelect: host.querySelector<HTMLSelectElement>(`#${HANDEDNESS_SELECT_ID}`)!,
        handednessLabel: host.querySelector<HTMLElement>('[data-timeline-handedness-label]')!,
        getHeight: () => panelHeight,
    }
}
