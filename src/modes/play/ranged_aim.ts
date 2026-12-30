import RAPIER from '@dimforge/rapier3d-compat'
import {Vector3, type PerspectiveCamera} from 'three'
import {DEFAULT_BULLET_PASS_THROUGH_CATEGORIES} from '../../character/weapon/ranged_weapon.ts'
import type {CharacterEntity} from '../../character/types.ts'
import {PROJECTILE_RADIUS} from '../../entity/character/projectile/constants.ts'
import {collisionCategoryMask, matchesCategoryMask} from '../../physics/collision_category.ts'
import type {SharedWorld} from '../../physics/world.ts'
import {screenCenterDirection} from './lock_on.ts'

/** 和锁定共用画面中心，跳过自身与允许穿越的场景物。实际发射仍从当前武器挂点求解。 */
export const createRangedAim = (camera: PerspectiveCamera, shared: SharedWorld) => {
    const ray = new RAPIER.Ray(new Vector3(), new Vector3())
    const direction = new Vector3()
    const point = new Vector3()
    let passThrough = 0
    const blocks = (collider: RAPIER.Collider) => !matchesCategoryMask(collider.collisionGroups(), passThrough)
    return (player: CharacterEntity, lock?: Vector3): Vector3 | undefined => {
        const combat = player.state.combat
        const weapon = combat.activeWeapon ?? combat.weapon
        if (!combat.attackActive || weapon.type !== 'ranged' || weapon.breathKind !== undefined) return
        if (lock) return point.copy(lock)
        screenCenterDirection(camera, direction)
        camera.getWorldPosition(point)
        ray.origin = point
        ray.dir = direction
        passThrough = collisionCategoryMask(weapon.passThroughCategories ?? DEFAULT_BULLET_PASS_THROUGH_CATEGORIES)
        const hit = shared.world.castRayAndGetNormal(ray, camera.far, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined, undefined, player.body, blocks)
        if (hit) return point.addScaledVector(direction, hit.timeOfImpact).addScaledVector(hit.normal, PROJECTILE_RADIUS)
        if (weapon.projectile.kind === 'thrown_weapon' && weapon.projectile.spin) {
            point.addScaledVector(direction, camera.far)
            point.y = player.mesh.position.y
            return point
        }
        return point.addScaledVector(direction, point.distanceTo(player.mesh.position) + weapon.range)
    }
}
