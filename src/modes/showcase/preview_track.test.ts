import {FIXED_TIME_STEP} from '../../physics/constants.ts'
import {createShowcaseActor} from './actor.ts'
import {Scene} from 'three'
import {describe, expect, it} from 'vitest'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {previewChains} from './preview_track.ts'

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

it('骨骼时间轴回退和续播与连续播放的蓄力、切段、冷却和弹丸一致', () => {
    for (const weapon of ['war_hammer', 'longbow']) {
        const actor = createShowcaseActor({...source(weapon), scene: new Scene()})
        try {
            let charged = false
            let sampled = false
            for (let step = 0; step < 1200; step++) {
                actor.update(FIXED_TIME_STEP)
                const st = actor.status()
                if (st.mode === 'charging') charged = true
                if (weapon === 'longbow' ? !actor.projectileCount() : !charged || st.mode !== 'attacking') continue
                const count = actor.projectileCount()
                actor.update(FIXED_TIME_STEP)
                const next = actor.status()
                actor.seekAction?.(0)
                if (weapon === 'longbow') expect(actor.projectileCount()).toBe(0)
                const seg = st.slotTimers[st.hitNumber - 1]
                actor.seekAction?.(st.attackProgress * (seg.duration + seg.recovery))
                expect(actor.status()).toEqual(st)
                expect(actor.projectileCount()).toBe(count)
                actor.update(FIXED_TIME_STEP)
                expect(actor.status()).toEqual(next)
                actor.seekAction?.(seg.duration + seg.recovery)
                expect(actor.status().skillId).toBe(st.skillId)
                expect(actor.status().mode).toBe(st.mode)
                sampled = true
                break
            }
            expect(sampled).toBe(true)
        } finally {
            actor.dispose()
        }
    }
})
