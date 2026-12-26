import {describe, it, expect} from 'vitest'
import {
    availableAttackModules,
    defaultAttackModule,
    isDualWieldPair,
    sameWeaponClass,
    supportsAttackModule,
    weaponAttacksOf,
    weaponAttackModules,
    weaponsOfForm,
} from '../../../../../character/weapon/catalog.ts'
import {HUMANOID_BODY_FORM_ID} from '../../index.ts'

/* 本测试针对人形武器（人形关键帧 / 持握语义）；生物武器动画由体形分包提供 */
const ALL_WEAPON_PRESETS = weaponsOfForm(HUMANOID_BODY_FORM_ID)
describe('武器持握模式数组 + 攻击链 map', () => {
    it('每把武器至少声明一种持握模式，默认模式为数组首个', () => {
        for (const weapon of ALL_WEAPON_PRESETS) {
            const modes = weaponAttackModules(weapon).map(module => module.id)
            expect(modes.length, weapon.id).toBeGreaterThan(0)
            expect(defaultAttackModule(weapon)).toBe(modes[0])
            expect(supportsAttackModule(weapon, modes[0]!)).toBe(true)
        }
    })

    it('不支持的持握模式回退默认模式（不抛错）', () => {
        const longbow = ALL_WEAPON_PRESETS.find(weapon => weapon.id === 'longbow')!
        expect(weaponAttacksOf(longbow, 'dual_wield')).toBe(weaponAttacksOf(longbow))
    })
})

describe('武器类 / 模型与双持可用性', () => {
    it('双持组合要求主/副手为同类近战武器', () => {
        const sword = ALL_WEAPON_PRESETS.find(weapon => weapon.id === 'long_sword')!
        const otherSword = ALL_WEAPON_PRESETS.find(weapon => weapon.id === 'short_sword')!
        const axe = ALL_WEAPON_PRESETS.find(weapon => weapon.id === 'dual_axe')!
        const bow = ALL_WEAPON_PRESETS.find(weapon => weapon.id === 'longbow')!
        expect(sameWeaponClass(sword, sword)).toBe(true)
        expect(sameWeaponClass(sword, otherSword)).toBe(false)
        expect(isDualWieldPair(sword, sword)).toBe(true)
        expect(isDualWieldPair(sword, axe)).toBe(false)
        expect(isDualWieldPair(sword, bow)).toBe(false)
        expect(isDualWieldPair(sword, undefined)).toBe(false)
    })

    it('availableAttackModules：双持仅在副手同类近战时可用', () => {
        const sword = ALL_WEAPON_PRESETS.find(weapon => weapon.id === 'long_sword')!
        expect(availableAttackModules(sword, undefined).some(module => module.id === 'dual_wield')).toBe(false)
        expect(availableAttackModules(sword, sword).some(module => module.id === 'dual_wield')).toBe(true)
    })
})
