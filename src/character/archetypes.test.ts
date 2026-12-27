import {describe, it, expect} from 'vitest'
import {ATTACK_PRESETS} from './archetypes.ts'
import {findWeaponPreset} from './weapon/catalog.ts'

describe('ATTACK_PRESETS 武器类别指向', () => {
    it('近战预设指向近战武器', () => {
        expect(findWeaponPreset(ATTACK_PRESETS.melee.weaponId)?.type).toBe('melee')
    })

    it('远程预设指向远程武器', () => {
        expect(findWeaponPreset(ATTACK_PRESETS.ranged.weaponId)?.type).toBe('ranged')
    })
})
