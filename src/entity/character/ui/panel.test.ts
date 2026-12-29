import {movementDefaults} from '../../../character/movement.ts'
import {describe, it, expect, beforeAll, beforeEach} from 'vitest'
import {nextTick} from 'vue'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from '../physics/world.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'

const characterConfig = (overrides: Partial<CharacterSaveConfig> = {}): CharacterSaveConfig => ({
    speed: 6,
    jumpHeight: 2,
    scale: 1,
    equipment: {limb: {}, weapon: {}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 0,
    maxHealth: 15,
    isPlayer: false,
    ...overrides,
})

/** 读取攻击模组下拉的当前选项 id（顺序与解析表一致） */
const moduleOptionIds = (select: HTMLSelectElement): string[] =>
    [...select.options].map(option => option.value)

describe('角色编辑面板：武器持握 / 攻击模组选项', () => {
    let system: CharacterEntitySystem

    beforeAll(async () => {
        await RAPIER.init()
    })

    beforeEach(() => {
        system = setupCharacterEntities(new Scene(), createSharedWorld())
    })

    it('切换体形立即预填走跑速度，应用时保留手动修改，再次应用不会重置', async () => {
        const {id} = system.add(characterConfig({speed: 2, sprintSpeed: 4.5}), 0, 0, 0)
        system.select(id)
        const container = document.createElement('div')
        system.panel.render(container)
        await nextTick()
        const select = container.querySelector<HTMLSelectElement>('#body-form-select')!
        const walk = container.querySelector<HTMLInputElement>('[data-stat=walk-speed] input')!
        const run = container.querySelector<HTMLInputElement>('[data-stat=sprint-speed] input')!
        expect([walk.valueAsNumber, run.valueAsNumber]).toEqual([2, 4.5])
        for (const form of ['wolf', 'wyvern', 'humanoid', 'horse']) {
            select.value = form
            select.dispatchEvent(new Event('change'))
            await nextTick()
            const defaults = movementDefaults(form)
            expect([walk.valueAsNumber, run.valueAsNumber]).toEqual([defaults.speed, defaults.sprintSpeed])
        }
        run.value = '7.3'
        run.dispatchEvent(new Event('input'))
        await nextTick()
        for (let i = 0; i < 2; i++) {
            container.querySelector<HTMLButtonElement>('.dc-actions .dc-btn--primary')!.click()
            await nextTick()
            expect(system.getAll()[0].state.config).toMatchObject({
                bodyFormId: 'horse', speed: movementDefaults('horse').speed, sprintSpeed: 7.3,
            })
        }
    })

    it('面板预览随主副手选择即时启用或禁用双持', async () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        system.select(id)
        const container = document.createElement('div')
        system.panel.render(container)
        await nextTick()

        const weaponSelect = container.querySelector<HTMLSelectElement>('#weapon-select')!
        const offhandSelect = container.querySelector<HTMLSelectElement>('#offhand-weapon-select')!
        const moduleSelect = container.querySelector<HTMLSelectElement>('#attack-module-select')!

        weaponSelect.value = 'long_sword'
        weaponSelect.dispatchEvent(new Event('change'))
        await nextTick()
        expect(moduleOptionIds(moduleSelect)).not.toContain('dual_wield')

        offhandSelect.value = 'long_sword'
        offhandSelect.dispatchEvent(new Event('change'))
        await nextTick()
        expect(moduleOptionIds(moduleSelect)).toContain('dual_wield')

        offhandSelect.value = 'short_sword'
        offhandSelect.dispatchEvent(new Event('change'))
        await nextTick()
        expect(moduleOptionIds(moduleSelect)).not.toContain('dual_wield')
    })
})
