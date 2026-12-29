import {bodyFormOf} from '../../../entity/character/body_form/index.ts'
import {expect, it, vi} from 'vitest'
import {nextTick, ref} from 'vue'
import {mountVue} from '../../../ui/mount.ts'
import GroundingHud from './GroundingHud.vue'

it('展示面板切换体形、坡度与单肢体支撑曲线，退出后释放宿主', async () => {
    const preview = vi.fn(), resetStage = vi.fn(), setWalk = vi.fn()
    const hud = mountVue(GroundingHud, {
        debug: {setDebugVisible: vi.fn(), setDebugFocusedOnly: vi.fn()},
        preview, resetStage, setWalk, setLines: vi.fn(), locked: ref(2),
    })
    try {
        const form = hud.host.querySelector('select')!
        form.value = 'horse'
        form.dispatchEvent(new Event('change'))
        await nextTick()
        expect(resetStage).toHaveBeenLastCalledWith('horse', 8)
        const [slope, stance] = hud.host.querySelectorAll<HTMLInputElement>('input[type=range]')
        slope.value = '14'
        slope.dispatchEvent(new Event('input'))
        await nextTick()
        expect(resetStage).toHaveBeenLastCalledWith('horse', 14)
        const curve = hud.host.querySelector('polyline')!
        const original = curve.getAttribute('points')
        stance.value = '0.7'
        stance.dispatchEvent(new Event('input'))
        await nextTick()
        expect(preview).toHaveBeenLastCalledWith(0, 0.7, bodyFormOf('horse').skeleton.support![0].walk)
        expect(curve.getAttribute('points')).not.toBe(original)
        hud.host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
        await nextTick()
        expect(setWalk).toHaveBeenCalledWith(true)
    } finally {
        hud.unmount()
    }
    expect(hud.host.isConnected).toBe(false)
})
