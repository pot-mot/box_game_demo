import {describe, it, expect} from 'vitest'
import {Scene} from 'three'
import {createCreatureActor} from './creature_actor.ts'
import {CREATURE_EQUIPMENT_SHOWCASE_TABS} from './constants.ts'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import {weaponPresetOrDefault} from '../../character/weapon/catalog.ts'

describe('展示模式的生物角色', () => {
    it('可装配各体形默认武器并释放', () => {
        for (const tab of CREATURE_EQUIPMENT_SHOWCASE_TABS) {
            const form = bodyFormOf(tab.bodyFormId)
            const weaponId = Object.values(form.defaultWeaponLoadout)[0]
            if (weaponId === undefined) throw new Error(`${tab.bodyFormId} 未声明默认武器`)
            const actor = createCreatureActor({
                id: 0, scene: new Scene(), x: 0, z: 0, name: tab.bodyFormId, subtitle: '', bodyFormId: tab.bodyFormId,
                weapon: weaponPresetOrDefault(weaponId),
            })
            expect(actor.anchor.parent).not.toBeNull()
            actor.dispose()
            expect(actor.anchor.parent).toBeNull()
        }
    })
})
