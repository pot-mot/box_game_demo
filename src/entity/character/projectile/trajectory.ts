import {FIXED_TIME_STEP, GRAVITY} from '../../../physics/constants.ts'
import {DEFAULT_PROJECTILE_GRAVITY_SCALE, type RangedWeaponConfig} from '../../../character/weapon/ranged_weapon.ts'

export const launchSpeed = (weapon: RangedWeaponConfig, charge?: number): number => {
    const curve = weapon.charge
    if (!curve || charge === undefined) return weapon.projectileSpeed
    const ratio = Math.max(0, Math.min(1, charge))
    return weapon.projectileSpeed * (curve.minSpeedScale + (curve.maxSpeedScale - curve.minSpeedScale) * ratio)
}

export const flightLifetime = (weapon: RangedWeaponConfig, charge?: number): number => {
    const curve = weapon.charge
    if (!curve || charge === undefined) return weapon.projectileLifetime
    const ratio = Math.max(0, Math.min(1, charge))
    return weapon.projectileLifetime * (curve.minLifetimeScale + (curve.maxLifetimeScale - curve.minLifetimeScale) * ratio)
}

/** 在给定高差下限制最远落点，再求低抛解。预留一步，避免落地前被生命周期回收。 */
export const lowArcPitch = (speed: number, gravity: number, distance: number, height: number, lifetime: number): number => {
    if (gravity === 0) return Math.atan2(height, distance)
    const vv = speed * speed
    const reach = vv - 2 * gravity * height
    if (reach <= 0) return Math.PI / 4 + Math.atan2(height, distance) / 2
    const time = Math.min(Math.sqrt(2 * (vv - gravity * height)) / gravity, lifetime - FIXED_TIME_STEP)
    const lift = height + gravity * time * time / 2
    const maxRange = Math.sqrt(Math.max(0, (speed * time) ** 2 - lift ** 2))
    if (distance >= maxRange) return Math.atan2(lift, maxRange)
    const discriminant = vv * reach - (gravity * distance) ** 2
    return Math.atan2(vv - Math.sqrt(Math.max(0, discriminant)), gravity * distance)
}

export const launchPitch = (weapon: RangedWeaponConfig, distance: number, height: number, charge?: number): number => {
    const speed = launchSpeed(weapon, charge)
    const gravity = -GRAVITY * (weapon.projectileGravityScale ?? DEFAULT_PROJECTILE_GRAVITY_SCALE)
    const lifetime = flightLifetime(weapon, charge)
    // 平射武器超出射程时保持准星方向，不能因目标过远改为向天抛射。
    if (!weapon.projectile.spin && (distance > speed * lifetime
        || speed ** 4 < gravity * (gravity * distance ** 2 + 2 * height * speed ** 2))) return Math.atan2(height, distance)
    return lowArcPitch(speed, gravity, distance, height, lifetime)
}
