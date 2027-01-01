import type {Scene} from 'three'
import {FIXED_TIME_STEP as DT} from '../../physics/constants.ts'
import {hasRangedPreview} from './preview_track.ts'
import {createFrameCache} from './preview_cache.ts'
import {createTimeline, PREVIEW_HZ, type PreviewDebug} from './preview_timeline.ts'
import {createDuel, type CombatPreviewOptions} from './preview_simulation.ts'

const ticksPerStep = Math.round(DT * PREVIEW_HZ)

const createRecording = (parent: Scene, options: CombatPreviewOptions, withTarget: boolean) => {
    const duel = createDuel(parent, options, withTarget)
    const cache = createFrameCache(duel.scene)
    const states: ReturnType<typeof duel.sample>[] = []
    let index = 0
    const advance = () => {
        duel.run()
        duel.render()
        cache.record()
        const state = duel.sample()
        states.push(state)
        return state
    }
    const seek = (tick: number, debug: PreviewDebug) => {
        index = Math.floor(tick / ticksPerStep)
        cache.apply(index, tick % ticksPerStep !== 0, debug)
        duel.applyReaction(states[index].reaction)
    }
    const dispose = () => {
        cache.clear()
        states.length = 0
        duel.dispose()
    }
    return {attach: duel.attach, advance, seek, dispose, sample: () => states[index], cache, progress: duel.progress}
}

/** 交互式录制按时间片让出主线程，参数改变或关闭弹窗会中止旧任务。 */
export const createCombatTrack = async (scene: Scene, empty: Scene | undefined, options: CombatPreviewOptions, signal?: AbortSignal) => {
    const yieldToUI = async () => {
        await new Promise<void>(resolve => setTimeout(resolve, 0))
        signal?.throwIfAborted()
    }
    signal?.throwIfAborted()
    if (signal) await yieldToUI()
    if (!options.segments.length) throw new Error('Empty combat preview')
    const timeline = createTimeline(options.hz)
    const duration = options.segments.reduce((sum, s) => sum + s.duration + s.recovery
        + (s.chargeFullTime ?? 0) + (options.charges[s.id]?.holdSeconds ?? 0) + 1, 0)
    const tail = hasRangedPreview(options.source) ? 2 : 0.65
    const right = createRecording(scene, options, empty !== undefined)
    let other: ReturnType<typeof createRecording> | undefined
    const dispose = () => { other?.dispose(); right.dispose() }
    try {
        if (signal) await yieldToUI()
        const left = empty && createRecording(empty, options, false)
        other = left
        if (signal) await yieldToUI()
        let deadline = performance.now() + 10
        let damage = 0
        while (right.progress.tick < (duration + tail + 1) / DT && right.progress.tail < tail / DT) {
            if (signal && performance.now() >= deadline) {
                await yieldToUI()
                deadline = performance.now() + 10
            }
            const state = right.advance()
            left?.advance()
            timeline.append(state.phase, state.hit, ticksPerStep, state.damage > damage)
            damage = state.damage
        }
        left?.cache.seal()
        right.cache.seal()
        const clock = timeline.finish()
        left?.attach()
        right.attach()
        const seek = (frame: number, debug: PreviewDebug) => {
            const tick = clock.tickAt(frame)
            left?.seek(tick, debug)
            right.seek(tick, debug)
        }
        return Object.assign(clock, {
            seek, dispose, sample: right.sample, emptySample: left?.sample ?? right.sample,
            recordedBytes: (left?.cache.bytes ?? 0) + right.cache.bytes,
        })
    } catch (error) {
        dispose()
        throw error
    }
}
