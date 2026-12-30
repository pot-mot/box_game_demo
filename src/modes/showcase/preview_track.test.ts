import {createShowcaseActor} from './actor.ts'
import {Scene} from 'three'
import {describe, expect, it} from 'vitest'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {createPreviewTrack, previewChains} from './preview_track.ts'

const source = (id: string) => ({
    id: 1, x: 0, z: 0, faction: 0, weapon: findWeaponPreset(id)!, attackModule: 'two_handed', weaponName: id,
})

describe('攻击模组展台', () => {
    it('游泳脚本排除空中段，切回常规时恢复原始脚本', () => {
        const init = source('heavy_sword')
        const actor = createShowcaseActor({...init, scene: new Scene(), bodyFormId: 'humanoid'})
        const chains = previewChains(init)
        const ids = chains.filter(c => c.key !== 'air').flatMap(c => c.all.map(s => s.id))
        const regular = actor.status()
        try {
            actor.setSwimming(true)
            expect(actor.status().totalHits).toBe(ids.length)
            expect(actor.status().swimming).toBe(true)
            expect(actor.status().skillId).toBe(ids[0])
            actor.setSwimming(false)
            expect(actor.status().swimming).toBe(false)
            expect(actor.status().totalHits).toBe(regular.totalHits)
            expect(actor.status().hitNumber).toBe(1)
        } finally { actor.dispose() }
    })
})

describe('攻击模组逐帧预览', () => {
    it('正向、回退和换段均与实际阶段区间一致，单击不会提前接入下一段', () => {
        const init = source('war_hammer')
        const heavy = previewChains(init).find(c => c.key === 'heavy')!
        const scene = new Scene()
        const track = createPreviewTrack(scene, init, heavy.combo)
        const phases = track.spans
        expect(phases[0].phase).toBe('ready')
        expect(phases.at(-1)?.phase).toBe('return')
        for (const span of [...phases, ...phases.slice().reverse()]) {
            for (const index of [span.first, span.last]) {
                track.seek(index, true)
                const st = track.status()
                expect(st.hitNumber).toBe(span.hit)
                expect(st.phaseName).toBe(['ready', 'return'].includes(span.phase) ? 'idle' : span.phase)
            }
        }
        track.dispose()
        expect(scene.children).toHaveLength(0)
        const single = createPreviewTrack(scene, init, heavy.combo.slice(0, 1), {
            [heavy.combo[0].id]: {percent: 100, holdSeconds: 0},
        })
        expect(single.spans.some(s => s.phase === 'charging')).toBe(true)
        expect(single.spans.every(s => s.hit === 1)).toBe(true)
        single.dispose()
    })

    it('完整重击按段设置部分蓄力和满蓄保持，回退后不串段', () => {
        const init = source('war_hammer')
        const heavy = previewChains(init).find(c => c.key === 'heavy')!.combo
        const track = createPreviewTrack(new Scene(), init, heavy, {
            [heavy[0].id]: {percent: 50, holdSeconds: 2},
            [heavy[1].id]: {percent: 100, holdSeconds: 0.5},
        })
        const holds = track.spans.filter(s => s.phase === 'holding')
        expect(holds).toHaveLength(1)
        expect(holds[0].hit).toBe(2)
        expect(holds[0].last - holds[0].first + 1).toBe(60)
        track.seek(holds[0].last, false)
        expect(track.status().phaseProgress).toBeCloseTo(1)
        track.seek(holds[0].last + 1, false)
        expect(track.status().phaseName).toBe('strike')
        const windup = track.spans.find(s => s.phase === 'windup' && s.hit === 1)!
        track.seek(windup.first, false)
        expect(track.status().phaseProgress).toBeCloseTo(0.5)
        track.dispose()
    })

    it('远程段倒退到释放前清空在飞弹丸，再次前进只生成一次', () => {
        const init = source('longbow')
        const track = createPreviewTrack(new Scene(), init, previewChains(init)[0].all.slice(0, 1))
        const release = track.spans.find(s => s.phase === 'release')!
        track.seek(release.first, false)
        const n = track.projectileCount()
        expect(n).toBeGreaterThan(0)
        track.seek(release.first - 1, false)
        expect(track.projectileCount()).toBe(0)
        track.seek(release.first, false)
        expect(track.projectileCount()).toBe(n)
        track.dispose()
    })
})

it('普通轨道改变帧率只改变采样点，保留同一时间的动作状态', () => {
    const init = source('war_hammer')
    const segments = previewChains(init).find(c => c.key === 'heavy')!.combo
    const track = createPreviewTrack(new Scene(), init, segments)
    try {
        track.seek(60, false)
        const expected = {...track.status()}
        track.setRate(60)
        track.seek(30, false)
        expect(track.status()).toEqual(expected)
        track.seek(2, false)
        track.setRate(120)
        track.seek(60, false)
        expect(track.status()).toEqual(expected)
    } finally { track.dispose() }
})
