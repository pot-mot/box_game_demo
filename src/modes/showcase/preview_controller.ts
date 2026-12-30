import {computed, ref, shallowRef, triggerRef} from 'vue'
import type {PreviewRate, PreviewTrack} from './preview_timeline.ts'

/** 时钟只操作轨道，视口、角色和 DOM 生命周期归弹窗所有。 */
export const createPreviewController = (draw: () => void) => {
    const track = shallowRef<PreviewTrack>()
    let single: PreviewTrack | undefined
    const hz = ref<PreviewRate>(60)
    const debug = ref(false)
    const isolated = ref<number>()
    const bounds = computed(() => {
        const selected = isolated.value === undefined ? undefined : track.value?.spans[isolated.value]
        return selected ?? {first: 0, last: (track.value?.count ?? 1) - 1}
    })
    const loop = ref(true)
    const speed = ref(0.5)
    const frame = ref(0)
    const playing = ref(false)
    const span = computed(() => track.value?.spans.find(s => frame.value >= s.first && frame.value <= s.last))
    const start = computed(() => track.value?.spans.find(s => s.phase !== 'ready')?.first ?? 0)
    let raf = 0
    let remainder = 0
    let time = 0

    const render = () => {
        track.value?.seek(frame.value, debug.value)
        single?.seek(frame.value, debug.value)
        draw()
    }
    const pause = () => {
        if (raf) cancelAnimationFrame(raf)
        playing.value = false
    }
    const seek = (index: number) => {
        pause()
        frame.value = Math.min(bounds.value.last, Math.max(bounds.value.first, index))
        render()
    }
    const selectPhase = (index?: number) => {
        const resume = playing.value
        isolated.value = index
        seek(index === undefined ? frame.value : bounds.value.first)
        if (resume) toggle()
    }
    const replace = (main: PreviewTrack, comparison?: PreviewTrack) => {
        pause()
        track.value?.dispose()
        single?.dispose()
        single = comparison
        hz.value = main.rate
        track.value = main
        isolated.value = undefined
        seek(0)
    }
    const setRate = (rate: PreviewRate) => {
        if (rate === hz.value) return
        const resume = playing.value
        const next = Math.floor(frame.value * rate / hz.value)
        const id = isolated.value === undefined ? undefined : span.value?.id
        hz.value = rate
        track.value?.setRate(rate)
        single?.setRate(rate)
        triggerRef(track)
        const index = track.value?.spans.findIndex(s => s.id === id) ?? -1
        isolated.value = index >= 0 ? index : undefined
        seek(next)
        if (resume) toggle()
    }
    const seekOutsidePhase = (index: number) => {
        isolated.value = undefined
        seek(index)
    }
    const tick = (now: number) => {
        if (!track.value || !span.value) return
        remainder += Math.min(0.1, (now - time) / 1000) * speed.value * hz.value
        time = now
        const delta = Math.floor(remainder)
        remainder -= delta
        if (delta > 0) {
            const next = frame.value + delta
            const {first, last} = bounds.value
            if (loop.value && next > last) frame.value = first + (next - first) % (last - first + 1)
            else if (!loop.value && next >= last) return seek(last)
            else frame.value = next
            render()
        }
        raf = requestAnimationFrame(tick)
    }
    const toggle = () => {
        if (playing.value) return pause()
        if (!track.value) return
        if (frame.value === bounds.value.last) seek(bounds.value.first)
        playing.value = true
        time = performance.now()
        remainder = 0
        raf = requestAnimationFrame(tick)
    }
    const dispose = () => {
        pause()
        track.value?.dispose()
        single?.dispose()
        track.value = undefined
        single = undefined
    }
    return {track, hz, frame, start, span, isolated, bounds, loop, speed, playing, debug,
        render, seek, selectPhase, jumpToHit: seekOutsidePhase, replace, setRate, toggle, pause, dispose}
}
