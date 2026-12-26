import {expect, it} from 'vitest'
import {armorPiecesOfSlot, findArmorPreset} from '../../../../../character/armor/catalog.ts'
import {HUMANOID_ARMOR_PIECES} from './armor.ts'

it('人形护甲按声明的槽位注册，按 id 可查回原件', () => {
    for (const piece of HUMANOID_ARMOR_PIECES) {
        expect(findArmorPreset(piece.id)).toBe(piece)
        expect(armorPiecesOfSlot(piece.slot, 'humanoid')).toContain(piece)
    }
})
