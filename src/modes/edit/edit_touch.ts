import {ref} from 'vue'
import type {PerspectiveCamera, Vector3} from 'three'
import {CHARACTER_ENTITY_TYPE} from '../../entity/constants.ts'
import {mountVue} from '../../ui/mount.ts'
import {CLICK_THRESHOLD} from './constants.ts'
import {beginTouchTransform, type Selection, type Transform} from './touch_transform.ts'
import EditTouch from './EditTouch.vue'

interface TouchActions {
    pick: (x: number, y: number) => (Selection & {point: Vector3}) | undefined
    select: (target?: Selection) => void
    place: (x: number, y: number) => void
    orbit?: (enabled: boolean) => void
}

export const setupEditTouch = (canvas: HTMLElement, camera: PerspectiveCamera, actions: TouchActions, externalSignal?: AbortSignal) => {
    const events = new AbortController()
    const {signal} = events
    externalSignal?.addEventListener('abort', () => events.abort(), {once: true})
    const enabled = ref(true)
    const selected = ref(false)
    const character = ref(false)
    const tool = ref<Transform | {mode: 'place' | 'camera'}>({mode: 'move', axis: 'free'})
    const panel = ref<'list' | 'inspector'>()
    const deleting = ref(false)
    let selection: Selection | undefined
    let gesture: {
        pointer: number
        x: number
        y: number
        moved: boolean
        transform?: ReturnType<typeof beginTouchTransform>
    } | undefined

    const cancel = () => {
        if (gesture?.transform) {
            if (gesture.moved && selection && selection.source.getSelectedId() === selection.id) gesture.transform.restore()
            actions.orbit?.(true)
        }
        gesture = undefined
    }
    const syncSelection = (source?: Selection['source'], id?: number) => {
        if (source === selection?.source && id === selection?.id) return
        cancel()
        selection = source && id !== undefined ? {source, id} : undefined
        selected.value = !!selection
        character.value = source?.type === CHARACTER_ENTITY_TYPE
        tool.value = {mode: 'move', axis: 'free'}
        deleting.value = false
        panel.value = undefined
    }

    mountVue(EditTouch, {
        enabled, selected, character, tool, panel, deleting,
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
        gesture = {pointer: e.pointerId, x, y, moved: false}
        const current = tool.value
        if (panel.value || !selection || (current.mode !== 'move' && current.mode !== 'rotate')) return
        const hit = actions.pick(x, y)
        if (!hit || hit.source !== selection.source || hit.id !== selection.id) return
        gesture.transform = beginTouchTransform(selection, hit.point, camera, canvas.getBoundingClientRect(), current)
        if (gesture.transform) actions.orbit?.(false)
    }

    const move = (e: PointerEvent) => {
        if (!gesture || e.pointerId !== gesture.pointer) return
        const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y
        if (!gesture.moved && Math.hypot(dx, dy) < CLICK_THRESHOLD) return
        gesture.moved = true
        gesture.transform?.update(dx, dy)
    }

    const end = (e: PointerEvent) => {
        if (!gesture || e.pointerId !== gesture.pointer) return
        move(e)
        const {x, y, moved, transform} = gesture
        gesture = undefined
        if (transform) actions.orbit?.(true)
        if (moved) return
        if (panel.value) {
            panel.value = undefined
            return
        }
        if (tool.value.mode === 'place') {
            tool.value = {mode: 'move', axis: 'free'}
            actions.place(x, y)
        } else if (tool.value.mode !== 'camera' && !transform) {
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
        isDragging: () => !!gesture?.transform,
        setEnabled(value: boolean) {
            enabled.value = value
            if (!value) {
                cancel()
                tool.value = {mode: 'move', axis: 'free'}
                deleting.value = false
            }
        },
        destroy() {
            cancel()
            events.abort()
        },
    }
}
