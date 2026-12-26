import {expect, it} from 'vitest'
import {DEFAULT_PROJECTILE_GRAVITY_SCALE} from './ranged_weapon.ts'
import {allWeaponPresets} from './catalog.ts'

it('远程武器的交战距离与弹道参数有效', () => {
    const weapons = allWeaponPresets().filter(weapon => weapon.type === 'ranged')
    expect(weapons.length).toBeGreaterThan(0)
    for (const weapon of weapons) {
        expect(weapon.idealRange, weapon.id).toBeGreaterThan(weapon.retreatRange)
        expect(weapon.idealRange, weapon.id).toBeLessThan(weapon.range)
        expect(weapon.detectionRange, weapon.id).toBeGreaterThanOrEqual(weapon.range)
        const gravity = weapon.projectileGravityScale ?? DEFAULT_PROJECTILE_GRAVITY_SCALE
        expect(Number.isFinite(gravity), weapon.id).toBe(true)
        expect(gravity, weapon.id).toBeGreaterThanOrEqual(0)
        expect(weapon.projectileSpeed, weapon.id).toBeGreaterThan(0)
    }
})
