import {ref, watch} from 'vue'
import type {Vector3} from 'three'
import type {EntityInfoSource} from '../../entity/common/types/entity_info.ts'
import {mountVue} from '../../ui/mount.ts'
import {CLICK_THRESHOLD} from './constants.ts'
import EditTouch from './EditTouch.vue'

export interface Selection {
    readonly source: EntityInfoSource
    readonly id: number
}

interface TouchActions {
    pick: (x: number, y: number) => (Selection & {point: Vector3}) | undefined
    select: (target?: Selection) => void
    place: (x: number, y: number) => void
    startGizmo?: (x: number, y: number) => boolean
    updateGizmo?: (x: number, y: number) => void
    endGizmo?: () => void
    orbit?: (enabled: boolean) => void
}

export const setupEditTouch = (canvas: HTMLElement, actions: TouchActions, externalSignal?: AbortSignal) => {
    const events = new AbortController()
    const {signal} = events
    externalSignal?.addEventListener('abort', () => events.abort(), {once: true})
    const enabled = ref(true)
    const selected = ref(false)
    const placing = ref(false)
    const panel = ref<'list' | 'inspector'>()
    const deleting = ref(false)
    // 打开抽屉时禁用相机控制以清空自由飞行触控输入，关闭后仅在编辑启用时恢复。
    const stopPanelWatch = watch(panel, (open) => {
        if (open) actions.orbit?.(false)
        else if (enabled.value) actions.orbit?.(true)
    })
    let selection: Selection | undefined
    let gesture: {
        pointer: number
        x: number
        y: number
        moved: boolean
        gizmo: boolean
    } | undefined

    const cancel = () => {
        if (gesture?.gizmo) actions.endGizmo?.()
        gesture = undefined
    }
    const syncSelection = (source?: Selection['source'], id?: number) => {
        if (source === selection?.source && id === selection?.id) return
        cancel()
        selection = source && id !== undefined ? {source, id} : undefined
        selected.value = !!selection
        placing.value = false
        deleting.value = false
        panel.value = undefined
    }

    const panelHandle = mountVue(EditTouch, {
        enabled, selected, placing, panel, deleting,
        onDelete: () => {
            if (!selection || !enabled.value) return
            const {source, id} = selection
            cancel()
            if (source.getSelectedId() === id) source.remove(id)
            deleting.value = false
        },
        onClear: () => { cancel(); actions.select() },
    })

    const start = (e: PointerEvent) => {
        if (e.pointerType !== 'touch' || !enabled.value) return
        if (!e.isPrimary) {
            cancel()
            return
        }
        if (e.target !== canvas) return
        e.preventDefault()
        canvas.focus()
        deleting.value = false
        const {clientX: x, clientY: y} = e
        const gizmo = !panel.value && !placing.value && !!selection && actions.startGizmo?.(x, y) === true
        gesture = {pointer: e.pointerId, x, y, moved: false, gizmo}
    }

    const move = (e: PointerEvent) => {
        if (!gesture || e.pointerId !== gesture.pointer) return
        if (gesture.gizmo) {
            gesture.moved = true
            actions.updateGizmo?.(e.clientX, e.clientY)
            return
        }
        const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y
        if (!gesture.moved && Math.hypot(dx, dy) < CLICK_THRESHOLD) return
        gesture.moved = true
    }

    const end = (e: PointerEvent) => {
        if (!gesture || e.pointerId !== gesture.pointer) return
        move(e)
        const {x, y, moved, gizmo} = gesture
        gesture = undefined
        if (gizmo) {
            actions.endGizmo?.()
            return
        }
        if (moved) return
        if (panel.value) {
            panel.value = undefined
            return
        }
        if (placing.value) {
            placing.value = false
            actions.place(x, y)
        } else {
            actions.select(actions.pick(x, y))
        }
    }

    window.addEventListener('pointerdown', start, {capture: true, passive: false, signal})
    window.addEventListener('pointermove', move, {signal})
    window.addEventListener('pointerup', end, {signal})
    window.addEventListener('pointercancel', cancel, {signal})
    window.addEventListener('blur', cancel, {signal})
    window.addEventListener('resize', cancel, {signal})
    document.addEventListener('visibilitychange', cancel, {signal})

    return {
        syncSelection,
        setEnabled(value: boolean) {
            enabled.value = value
            if (!value) {
                cancel()
                placing.value = false
                deleting.value = false
            }
        },
        destroy() {
            stopPanelWatch()
            cancel()
            panelHandle.unmount()
            events.abort()
        },
    }
}
