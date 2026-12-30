import {beforeAll, expect, it} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {previewChains} from './preview_track.ts'
import {createCombatTrack} from './combat_preview.ts'
import {createPreviewController} from './preview_controller.ts'

beforeAll(async () => { await RAPIER.init() })

it('双视口连续录制、换帧率与释放 50 次，命中时间稳定，场景无残留', async () => {
    const scene = new Scene(), empty = new Scene()
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const segments = previewChains(source).find(c => c.key === 'heavy')!.combo
    let reference: readonly number[] | undefined
    for (let i = 0; i < 50; i++) {
        const playback = createPreviewController(() => {})
        const track = await createCombatTrack(scene, empty, {source, segments, distance: 0.9, charges: {}, hz: 120})
        try {
            playback.replace(track)
            expect(track.impacts).toHaveLength(2)
            reference ??= track.impacts
            expect(track.impacts).toEqual(reference)
            playback.jumpToHit(track.impacts[1])
            const damage = track.sample().damage
            playback.setRate(60)
            expect(track.sample().damage).toBe(damage)
            playback.seek(0)
            expect(track.sample().damage).toBe(0)
        } finally { playback.dispose() }
        expect(scene.children).toHaveLength(0)
        expect(empty.children).toHaveLength(0)
    }
}, 60000)
