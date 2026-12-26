import {it, expect} from 'vitest'
import {findWeaponPreset, weaponsOfForm} from '../../../../../character/weapon/catalog.ts'
import {HUMANOID_BODY_FORM_ID} from '../../index.ts'

it('人形武器可按标识查回，声明格挡能力的武器具有有效格挡槽', () => {
    for (const weapon of weaponsOfForm(HUMANOID_BODY_FORM_ID)) {
        expect(findWeaponPreset(weapon.id), weapon.id).toBe(weapon)
        if (weapon.type === 'melee' && weapon.block !== undefined) {
            expect(weapon.block.guardMax, weapon.id).toBeGreaterThan(0)
        }
    }
})
