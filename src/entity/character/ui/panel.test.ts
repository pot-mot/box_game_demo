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
