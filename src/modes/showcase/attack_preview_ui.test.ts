import {beforeAll, expect, it, onTestFinished, vi} from 'vitest'
import {nextTick} from 'vue'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {mountVue} from '../../ui/mount.ts'
import AttackPreview from './AttackPreview.vue'

// 仅替换 WebGL 输出，保留弹窗、调度、物理世界与缓存。
const {draw} = vi.hoisted(() => ({draw: vi.fn()}))
vi.mock('./preview_stage.ts', () => ({
    createPreviewStage: () => ({live: new Scene(), empty: new Scene(), draw, resize() {}, dispose() {}}),
}))
beforeAll(async () => { await RAPIER.init() })

it('树状选择切换整段与单招，蓄力按招保存，空中攻击默认双侧实战对照', async () => {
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
    const edit = host.querySelector<HTMLSelectElement>('.charges select:not(.environment)')!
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
    expect(host.querySelector('.charges')).not.toBeNull()
    expect(host.querySelector('.charges .presets')).toBeNull()
    const takeoff = host.querySelector('.phases button b')?.textContent
    expect(takeoff).toMatch(/起跳|Jump/)
    expect(host.querySelector('.battle')).toBeNull()
    await vi.waitFor(() => expect(host.querySelector('.feedback')).not.toBeNull(), {timeout: 5000})
    expect(host.querySelector('.phases button b')?.textContent).toBe(takeoff)
    const switchMode = async (mode: string) => {
        const select = host.querySelector<HTMLSelectElement>('.environment')!
        select.value = mode
        select.dispatchEvent(new Event('change'))
        await nextTick()
        await vi.waitFor(() => expect(host.querySelector('.feedback')).not.toBeNull(), {timeout: 5000})
    }
    await switchMode('flight')
    expect(host.querySelector('.phases button b')?.textContent).not.toBe(takeoff)
    await pick(0, 0)
    expect(host.querySelector<HTMLSelectElement>('.environment')).toBeNull()
    await pick(2, 0)
    expect(host.querySelector<HTMLSelectElement>('.environment')?.value).toBe('flight')
}, 15000)

it('视角切换只重绘双视口，保留播放状态、暂停帧、阶段和反馈', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const {host, unmount} = mountVue(AttackPreview, {source, title: '战锤'})
    onTestFinished(unmount)
    await vi.waitFor(() => expect(host.querySelector('.feedback')).not.toBeNull(), {timeout: 5000})
    const select = host.querySelector<HTMLSelectElement>('.view-select')!
    const change = async (value: string) => {
        draw.mockClear()
        select.value = value
        select.dispatchEvent(new Event('change', {bubbles: true}))
        await nextTick()
        expect(draw).toHaveBeenCalledWith(value, 1, 0.9, false, undefined, 0, 0)
        expect(host.querySelector('[role=status]')).toBeNull()
    }
    const play = host.querySelector<HTMLButtonElement>('dialog nav:last-child button')!
    expect(select.value).toBe('angle')
    expect(draw).toHaveBeenCalledWith('angle', 1, 0.9, false, undefined, 0, 0)
    expect(play.textContent).toMatch(/暂停|Pause/)
    await change('front')
    expect(play.textContent).toMatch(/暂停|Pause/)
    play.click()
    await nextTick()
    host.querySelectorAll<HTMLButtonElement>('.phases button')[2].click()
    await nextTick()
    const readout = () => ['.readout', '.feedback', '.phases [aria-pressed=true]'].map(s => host.querySelector(s)?.textContent)
    const before = readout()
    expect(before[2]).toBeTruthy()
    expect(before[0]).not.toMatch(/^F1 /)
    for (const view of ['angle', 'side', 'front']) {
        await change(view)
        expect(readout()).toEqual(before)
        expect(play.textContent).toMatch(/播放|Play/)
    }
}, 10000)

it('播放期间重绘不会覆盖尚未提交的数值输入', async () => {
    const source = {id: 0, weapon: findWeaponPreset('war_hammer')!, weaponName: '', faction: 1,
        bodyFormId: 'humanoid', x: 0, z: 0, attackModule: 'two_handed'}
    const {host, unmount} = mountVue(AttackPreview, {source, title: '战锤'})
    onTestFinished(unmount)
    await vi.waitFor(() => expect(host.querySelector('.feedback')).not.toBeNull(), {timeout: 5000})
    const initialFrame = host.querySelector('.readout strong')!.textContent
    const distance = host.querySelector<HTMLInputElement>('.settings input[type="number"]')!
    distance.focus()
    distance.value = '2.5'
    distance.dispatchEvent(new Event('input', {bubbles: true}))
    await vi.waitFor(() => expect(host.querySelector('.readout strong')!.textContent).not.toBe(initialFrame), {timeout: 5000})
    expect(distance.value).toBe('2.5')
    distance.dispatchEvent(new Event('change'))
    await nextTick()
    await vi.waitFor(() => expect(host.querySelector('.readout strong')).not.toBeNull(), {timeout: 5000})
    expect(distance.value).toBe('2.5')
    host.querySelector<HTMLButtonElement>('.trigger')!.click()
    await nextTick()
    if (host.querySelectorAll('.branch')[1].getAttribute('aria-expanded') !== 'true') {
        host.querySelectorAll<HTMLButtonElement>('.branch')[1].click()
        await nextTick()
    }
    host.querySelectorAll<HTMLButtonElement>('.leaves button')[0].click()
    await nextTick()
    await vi.waitFor(() => expect(host.querySelector('.readout strong')).not.toBeNull(), {timeout: 5000})
    host.querySelectorAll<HTMLButtonElement>('.presets button')[4].click()
    await nextTick()
    await vi.waitFor(() => expect(host.querySelector('.readout strong')).not.toBeNull(), {timeout: 5000})
    const hold = host.querySelector<HTMLInputElement>('.charges input')!
    const holdFrame = host.querySelector('.readout strong')!.textContent
    hold.focus()
    hold.value = '1.2'
    hold.dispatchEvent(new Event('input', {bubbles: true}))
    await vi.waitFor(() => expect(host.querySelector('.readout strong')!.textContent).not.toBe(holdFrame), {timeout: 5000})
    expect(hold.value).toBe('1.2')
    hold.dispatchEvent(new Event('change'))
    await nextTick()
    await vi.waitFor(() => expect(host.querySelector('.readout strong')).not.toBeNull(), {timeout: 5000})
    expect(hold.value).toBe('1.2')
}, 15000)
