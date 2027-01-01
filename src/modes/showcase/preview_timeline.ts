import type {ShowcaseDebugKind} from './actor_debug.ts'
import type {ActorStatus} from './actor.ts'

export const PREVIEW_HZ = 120
export type PreviewRate = 30 | 60 | 120
export interface PreviewSpan {
    readonly id: number
    readonly phase: Exclude<ActorStatus['phaseName'], 'idle'> | 'takeoff' | 'fall' | 'ready' | 'return' | 'holding'
    readonly hit: number
    readonly first: number
    last: number
}

export type PreviewDebug = boolean | Readonly<Record<ShowcaseDebugKind, boolean>>
export interface PreviewTrack {
    readonly spans: readonly PreviewSpan[]
    readonly rate: PreviewRate
    readonly count: number
    readonly impacts: readonly number[]
    setRate(hz: PreviewRate): void
    seek(frame: number, debug: PreviewDebug): void
    dispose(): void
}

/** 所有边界和事件以 1/120 秒为单位，阶段首尾均为包含端点的帧号。 */
export const createTimeline = (initial: PreviewRate = PREVIEW_HZ) => {
    const phases: PreviewSpan[] = []
    const hits: number[] = []
    let length = 0
    let stride = PREVIEW_HZ / initial
    const append = (phase: PreviewSpan['phase'], hit: number, ticks = 1, impact = false) => {
        if (impact) hits.push(length)
        const prev = phases.at(-1)
        if (!prev || phase !== prev.phase || hit !== prev.hit) {
            phases.push({id: phases.length, phase, hit, first: length, last: length + ticks - 1})
        } else prev.last += ticks
        length += ticks
        return phases.at(-1)!
    }
    const finish = () => {
        let spans: PreviewSpan[] = []
        let impacts: number[] = []
        const setRate = (hz: PreviewRate) => {
            stride = PREVIEW_HZ / hz
            spans = phases.map(s => ({...s, first: Math.ceil(s.first / stride), last: Math.floor(s.last / stride)}))
                .filter(s => s.first <= s.last)
            impacts = hits.map(i => Math.ceil(i / stride))
        }
        setRate(initial)
        return {
            get rate() { return PREVIEW_HZ / stride as PreviewRate },
            get count() { return Math.ceil(length / stride) },
            get spans() { return spans },
            get impacts() { return impacts },
            setRate,
            tickAt: (frame: number) => Math.min(length - 1, Math.max(0, Math.floor(frame) * stride)),
        }
    }
    return {append, finish}
}
