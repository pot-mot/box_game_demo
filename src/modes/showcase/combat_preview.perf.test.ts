import {beforeAll, expect, it} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {previewChains} from './preview_track.ts'
import {createCombatTrack} from './combat_preview.ts'

beforeAll(async () => { await RAPIER.init() })

const p95 = (times: number[]) => times.sort((a,b) => a-b)[Math.ceil(times.length * 0.95) - 1]
const measure = (count: number, action: (i: number) => void) => p95(Array.from({length: count}, (_, i) => {
    const start = performance.now()
    action(i)
    return performance.now() - start
}))

it('近战连段、兽形与长蓄力的双视口 CPU 回放预算', async () => {
    for (const [bodyFormId, weapon, attackModule, hold] of [
        ['humanoid', 'war_hammer', 'two_handed', 0],
        ['humanoid', 'war_hammer', 'two_handed', 0],
        ['wolf', 'wolf_claw_blade', 'claw', 0],
        ['horse', 'horse_iron_hoof', 'hoof', 0],
        ['wyvern', 'wyvern_wing_blade', 'claw', 2],
        ['humanoid', 'war_hammer', 'two_handed', 30],
    ] as const) {
        const source = {id: 0, weapon: findWeaponPreset(weapon)!, weaponName: '', faction: 1, bodyFormId, x: 0, z: 0, attackModule}
        const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
        const charges = hold ? {[segments[0].id]: {percent: 100, holdSeconds: hold}} : {}
        const scene = new Scene(), empty = new Scene()
        const start = performance.now()
        const track = await createCombatTrack(scene, empty, {source, segments, charges, distance: 0.9, hz: 120})
        const init = performance.now() - start
        try {
            const count = track.count
            const back = measure(100, i => track.seek(Math.max(0, count - 1 - i * 2), false))
            const random = measure(200, i => track.seek((i * 137) % count, i % 3 === 0))
            const rate = measure(100, i => {
                track.setRate(i % 2 ? 120 : 60)
                track.seek(Math.floor(track.count / 2), false)
            })
            console.info(JSON.stringify({weapon, hold, count, init, back, random, rate, MiB: track.recordedBytes / 1048576}))
            expect(back).toBeLessThan(5)
            expect(random).toBeLessThan(10)
            expect(rate).toBeLessThan(16)
        } finally { track.dispose() }
        expect(scene.children).toHaveLength(0)
        expect(empty.children).toHaveLength(0)
    }
}, 60000)
