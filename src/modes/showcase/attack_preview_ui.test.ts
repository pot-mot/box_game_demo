import {beforeAll, expect, it, onTestFinished, vi} from 'vitest'
import {nextTick} from 'vue'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {mountVue} from '../../ui/mount.ts'
import AttackPreview from './AttackPreview.vue'

// 仅替换 WebGL 输出，保留弹窗、调度、物理世界与缓存。
vi.mock('./preview_stage.ts', () => ({
    createPreviewStage: () => ({scene: new Scene(), single: new Scene(), draw() {}, resize() {}, dispose() {}}),
}))
beforeAll(async () => { await RAPIER.init() })

it('树状选择切换整段与单招，蓄力按招保存，空中攻击可切换实战', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const {host, unmount} = mountVue(AttackPreview, {source, title: '战锤'})
    onTestFinished(unmount)
    const click = async (selector: string, i = 0) => {
        const button = host.querySelectorAll<HTMLElement>(selector)[i]
        button.focus()
        button.click()
        await nextTick()
    }
    const pick = async (branch: number, leaf: number) => {
        await click('.trigger')
        if (host.querySelectorAll('.branch')[branch].getAttribute('aria-expanded') !== 'true') await click('.branch', branch)
        await click('.leaves button', leaf)
        expect(host.querySelector('.tree-menu')).toBeNull()
    }
    await nextTick()
    await pick(1, 0)
    expect(host.querySelectorAll('.presets button')).toHaveLength(5)
    await click('.presets button', 4)
    const hold = host.querySelector<HTMLInputElement>('.charges input')!
    hold.value = '0.25'
    hold.dispatchEvent(new Event('change'))
    await nextTick()
    const edit = host.querySelector<HTMLSelectElement>('.charges select')!
    edit.selectedIndex = 1
    edit.dispatchEvent(new Event('change'))
    await nextTick()
    expect(host.querySelector('.charges input')).toBeNull()
    await click('.presets button', 2)
    await pick(1, 1)
    expect(host.querySelector<HTMLInputElement>('.charges input')?.value).toBe('0.25')
    await pick(1, 2)
    expect(host.querySelector('.presets .selected')?.textContent).toBe('50%')
    await pick(2, 0)
    await vi.waitFor(() => expect(host.querySelector('.scrub')).not.toBeNull(), {timeout: 5000})
    expect(host.querySelector('.charges')).toBeNull()
    const takeoff = host.querySelector('.phases button b')?.textContent
    expect(takeoff).toMatch(/起跳|Jump/)
    await click('.battle')
    await vi.waitFor(() => expect(host.querySelector('.feedback')).not.toBeNull(), {timeout: 5000})
    expect(host.querySelector('.phases button b')?.textContent).toBe(takeoff)
}, 15000)
