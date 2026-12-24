import {expect, it, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {WebGLRenderer, type Camera, type Scene} from 'three'
import {nextTick, shallowRef} from 'vue'
import {mountVue} from '../../../ui/mount.ts'
import type {ElementRowSnapshot} from '../../../ui/ElementListPanel.vue'
import AiTerrainHud from './AiTerrainHud.vue'
import type {CharacterDetailsSnapshot} from './CharacterDetails.vue'
import {AI_TERRAIN_SPAWN_CAPACITY, DEFAULT_AI_TERRAIN_GENERATION, planAiTerrainSpawns} from './ai_terrain_spawn.ts'
import {HUMANOID_BODY_FORM} from '../../../entity/character/body_form/index.ts'
import {createInputRegistry} from '../../../input/registry.ts'
import {aiTerrainModule} from './ai_terrain.ts'

vi.mock('three', async importOriginal => {
    const three = await importOriginal<typeof import('three')>()
    /* 保留真实场景、网格与相机，单测环境只替换 WebGL 调用。 */
    class Renderer extends three.EventDispatcher {
        readonly domElement = document.createElement('canvas')
        readonly shadowMap = {enabled: false, type: 0}
        readonly setPixelRatio = vi.fn()
        readonly render = vi.fn((scene: Scene, camera: Camera) => {
            scene.updateMatrixWorld()
            camera.updateMatrixWorld()
        })
    }
    return {...three, WebGLRenderer: Renderer}
})

it('各阵营独立抽取含端点的角色数，零角色阵营不占用出生点', () => {
    const generation = {
        factions: [{min: 0, max: 3}, {min: 0, max: 0}, {min: 1, max: 2}],
        randomEquipment: false,
        randomLimbs: false,
    }
    const low = planAiTerrainSpawns(generation, () => 0)
    const high = planAiTerrainSpawns(generation, () => 0.999)
    expect(low?.map(spawn => spawn.config.faction)).toEqual([2])
    expect(high?.map(spawn => spawn.config.faction)).toEqual([0, 0, 0, 2, 2])
    expect(new Set(high?.map(({x, z}) => `${x},${z}`)).size).toBe(5)
    expect(high?.every(({x}) => x !== 0)).toBe(true)
    expect(planAiTerrainSpawns({...generation, factions: []})).toEqual([])
    for (const factions of [[{min: -1, max: 0}], [{min: 2, max: 1}], [{min: 0.5, max: 1}], [{min: 0, max: AI_TERRAIN_SPAWN_CAPACITY + 1}]]) {
        expect(planAiTerrainSpawns({...generation, factions})).toBeUndefined()
    }
})

it('装备和肢体分别随机，抽出的内容均属于人形槽位', () => {
    const generation = {...DEFAULT_AI_TERRAIN_GENERATION, factions: [{min: 1, max: 1}]}
    const equipment = planAiTerrainSpawns({...generation, randomEquipment: true, randomLimbs: false}, () => 0)?.[0]?.config.equipment
    const limbs = planAiTerrainSpawns({...generation, randomEquipment: false, randomLimbs: true}, () => 0)?.[0]?.config.equipment
    expect(equipment?.limb).toEqual({})
    expect(equipment?.weapon.main_hand).toBe(HUMANOID_BODY_FORM.weapons[0].id)
    expect(equipment?.armor.head).toBe(HUMANOID_BODY_FORM.armorPieces?.find(piece => piece.slot === 'head')?.id)
    expect(limbs?.weapon.main_hand).toBe('short_sword')
    expect(limbs?.armor).toEqual({})
    expect(limbs?.limb.head).toBe(HUMANOID_BODY_FORM.limbPieces?.find(piece => piece.slot === 'head')?.id)
})

it('展示面板可折叠和选择实体，详情只读，重开时提交有效配置', async () => {
    const rows = shallowRef<readonly ElementRowSnapshot[]>([{
        key: 'character-8', id: 8, type: 'character', badgeLabel: 'F1', badgeColor: 'red', rowText: '#8', selected: false,
    }])
    const details = shallowRef<CharacterDetailsSnapshot>()
    const onReset = vi.fn()
    const onSelect = vi.fn()
    const {host, unmount} = mountVue(AiTerrainHud, {
        rows, details, onReset, onSelect, debug: {setDebugVisible: vi.fn(), setDebugFocusedOnly: vi.fn()},
    })
    try {
        expect(host.querySelector('.entity-sidebar #edit-debug-panel + #element-list-panel')).not.toBeNull()
        expect(host.querySelector('#edit-debug-panel [aria-controls="edit-debug-content"]')?.classList.contains('dc-panel-disclosure')).toBe(true)
        const toggle = host.querySelector<HTMLButtonElement>('[aria-controls="element-list-content"]')!
        const list = host.querySelector<HTMLElement>('#element-list-content')!
        toggle.click()
        await nextTick()
        expect(toggle.getAttribute('aria-expanded')).toBe('false')
        expect(list.style.display).toBe('none')
        toggle.click()
        await nextTick()
        host.querySelector<HTMLElement>('[data-id="8"]')?.click()
        expect(onSelect).toHaveBeenCalledWith('character', 8)
        expect(host.querySelector('.ep-del')).toBeNull()

        details.value = {id: 8, faction: 1, status: '待机', health: '60/60', poise: '10/10', stamina: '50/50', weapon: '短剑', armor: '', limbs: '', tactics: '战术'}
        await nextTick()
        expect(host.querySelector('.sch-character-details')?.textContent).toContain('60/60')
        expect(host.querySelector('.sch-character-details input')).toBeNull()

        const generationToggle = host.querySelector<HTMLButtonElement>('[aria-controls="ai-generation-form"]')!
        expect(generationToggle.classList.contains('dc-panel-disclosure')).toBe(true)
        expect(toggle.classList.contains('dc-panel-disclosure')).toBe(true)
        const form = host.querySelector<HTMLFormElement>('#ai-generation-form')!
        expect(form.style.display).toBe('none')
        generationToggle.click()
        await nextTick()
        expect(form.style.display).not.toBe('none')

        const count = host.querySelector<HTMLInputElement>('input[name="factions"]')!
        const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
        count.value = '-1'
        count.dispatchEvent(new Event('input'))
        await nextTick()
        expect(submit.disabled).toBe(true)
        count.value = '0'
        count.dispatchEvent(new Event('input'))
        host.querySelector<HTMLInputElement>('input[name="random-limbs"]')?.click()
        await nextTick()
        expect(submit.disabled).toBe(false)
        form.dispatchEvent(new Event('submit', {cancelable: true}))
        expect(onReset).toHaveBeenCalledExactlyOnceWith({factions: [], randomEquipment: true, randomLimbs: false})
    } finally {
        unmount()
    }
})

it('真实展示场景的列表聚焦、退出聚焦和零角色重开共用选择状态', async () => {
    await RAPIER.init()
    createInputRegistry()
    const stage = aiTerrainModule.setup({renderer: new WebGLRenderer()})
    try {
        await nextTick()
        const row = document.querySelector<HTMLElement>('[data-type="character"]')!
        expect(document.querySelectorAll('[data-type="character"]')).toHaveLength(10)
        row.click()
        stage.updater(1 / 60)
        await nextTick()
        expect(row.classList.contains('is-selected')).toBe(true)
        expect(document.querySelector('.sch-character-details')?.textContent).toContain('60/60')

        window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))
        stage.updater(1 / 60)
        await nextTick()
        expect(row.classList.contains('is-selected')).toBe(false)
        expect(document.querySelector('.sch-character-details')).toBeNull()

        row.click()
        const count = document.querySelector<HTMLInputElement>('input[name="factions"]')!
        count.value = '0'
        count.dispatchEvent(new Event('input'))
        await nextTick()
        document.querySelector('.sch-ai-form')?.dispatchEvent(new Event('submit', {cancelable: true}))
        stage.updater(1 / 60)
        await nextTick()
        expect(document.querySelectorAll('[data-type="character"]')).toHaveLength(0)
        expect(document.querySelector('[data-type="terrain"]')).not.toBeNull()
        expect(document.querySelector('.sch-character-details')).toBeNull()
    } finally {
        stage.dispose()
    }
    expect(document.querySelector('.sch-ai-sidebar')).toBeNull()
})
