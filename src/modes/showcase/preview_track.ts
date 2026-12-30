import {Scene} from 'three'
import {orderedSegments, type AttackSegment} from '../../character/weapon/attack_chain.ts'
import {weaponAttacksOf} from '../../character/weapon/catalog.ts'
import {createShowcaseActor, type SegmentCharge, type ShowcaseActorInit} from './actor.ts'
import {createTimeline, PREVIEW_HZ, type PreviewRate} from './preview_timeline.ts'

export type PreviewSource = Omit<ShowcaseActorInit, 'scene' | 'preview'>

export const previewChains = (source: PreviewSource) => {
    const attacks = source.attacks ?? weaponAttacksOf(source.weapon, source.attackModule)
    const segments = orderedSegments(attacks)
    return Object.values(attacks.chains).flatMap(chain => {
        const all = segments.filter(s => s.key === chain.key)
        if (!all.length) return []
        // 条件起手段允许单独检视，不把它拼到普通连招末尾。
        const combo = chain.steps.flatMap(id => all.filter(s => s.id === id))
        return [{key: chain.key, all, combo}]
    })
}

/** 先用展示角色自身的时钟划分区间，避免重新推算阶段进位和满蓄时间。 */
export const createPreviewTrack = (scene: Scene, source: PreviewSource, segments: readonly AttackSegment[], charges: Readonly<Record<string, SegmentCharge>> = {}, hz: PreviewRate = PREVIEW_HZ) => {
    const dt = 1 / PREVIEW_HZ
    const actor = createShowcaseActor({...source, x: 0, z: 0, scene, preview: {segments, charges}})
    const timeline = createTimeline(hz)
    let started = false
    const limit = PREVIEW_HZ * segments.reduce((sum, s) =>
        sum + s.duration + s.recovery + (s.chargeFullTime ?? 0) + (charges[s.id]?.holdSeconds ?? 0) + 5, 5)
    for (let frame = 0; ; frame++) {
        if (frame > limit) {
            actor.dispose()
            throw new Error('Preview did not return to idle')
        }
        actor.advanceClock(dt)
        const st = actor.status()
        if (st.mode !== 'idle') started = true
        const phase = st.phaseName === 'charging' && st.phaseProgress >= 1 - 1e-9
            ? 'holding' : st.phaseName !== 'idle' ? st.phaseName : started ? 'return' : 'ready'
        const span = timeline.append(phase, st.hitNumber)
        if (phase === 'return' && frame - span.first + 1 >= PREVIEW_HZ * 0.3) break
    }
    const clock = timeline.finish()
    let current = -1
    actor.rewind()
    const seek = (index: number, debug: boolean): void => {
        const target = clock.tickAt(index)
        // 回退从同一待机姿态重演，不能倒放事件、弹道和上一击的混合缓存。
        if (target < current) {
            actor.rewind()
            current = -1
        }
        actor.setDebugVisible?.('attack', debug)
        while (current < target) {
            actor.update(dt)
            current++
        }
        actor.debugTick?.()
    }
    return Object.assign(clock, {seek, status: actor.status, projectileCount: actor.projectileCount, dispose: actor.dispose})
}
