import {beforeAll, describe, expect, it} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from './world.ts'
import {createCameraCollisionResolver} from './camera_collision.ts'
import {categoryCollisionGroups} from './collision_category.ts'
import {
    BUILDING_COLLISION_GROUP,
    BUILDING_COLLISION_MASK,
    CAMERA_COLLISION_MIN_DISTANCE,
    CAMERA_COLLISION_PROBE_RADIUS,
    DEFAULT_COLLISION_GROUP,
    DEFAULT_COLLISION_MASK,
    FRAGMENT_COLLISION_GROUP,
    FRAGMENT_COLLISION_MASK,
    INTERACTABLE_COLLISION_GROUP,
    INTERACTABLE_COLLISION_MASK,
    ITEM_COLLISION_GROUP,
    ITEM_COLLISION_MASK,
} from './constants.ts'

describe('第三人称镜头球扫防穿模（createCameraCollisionResolver）', () => {
    beforeAll(async () => {
        await RAPIER.init()
    })

    it('无障碍时返回完整 maxDistance', () => {
        const shared = createSharedWorld()
        const resolve = createCameraCollisionResolver(shared)
        expect(resolve(0, 2, 0, 0, 0, 1, 6)).toBeCloseTo(6, 5)
    })

    it('墙体（building / box / interactable）会在探测球表面前截停镜头，且禁用交互物不再阻挡', () => {
        const shared = createSharedWorld()
        const resolve = createCameraCollisionResolver(shared)

        const wallBody = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2, 3))
        const wallCollider = shared.world.createCollider(
            RAPIER.ColliderDesc.cuboid(5, 3, 0.5)
                .setCollisionGroups(categoryCollisionGroups(BUILDING_COLLISION_GROUP, BUILDING_COLLISION_MASK, 'building')),
            wallBody,
        )
        shared.world.step()

        const expected = 2.5 - CAMERA_COLLISION_PROBE_RADIUS
        expect(resolve(0, 2, 0, 0, 0, 1, 6)).toBeCloseTo(expected, 2)

        /* 移除墙体改为禁用态交互物门：禁用碰撞体不阻挡镜头 */
        shared.world.removeCollider(wallCollider, false)
        const doorBody = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2, 3))
        const doorCollider = shared.world.createCollider(
            RAPIER.ColliderDesc.cuboid(2, 2, 0.2)
                .setCollisionGroups(categoryCollisionGroups(INTERACTABLE_COLLISION_GROUP, INTERACTABLE_COLLISION_MASK, 'interactable')),
            doorBody,
        )
        shared.world.step()
        expect(resolve(0, 2, 0, 0, 0, 1, 6)).toBeCloseTo(2.8 - CAMERA_COLLISION_PROBE_RADIUS, 2)

        doorCollider.setEnabled(false)
        shared.world.step()
        expect(resolve(0, 2, 0, 0, 0, 1, 6)).toBeCloseTo(6, 5)
    })

    it('角色胶囊、碎片与传感器（掉落物等）不阻挡镜头', () => {
        const shared = createSharedWorld()
        const resolve = createCameraCollisionResolver(shared)

        const charBody = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2, 2))
        shared.world.createCollider(
            RAPIER.ColliderDesc.capsule(0.5, 0.2)
                .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'character')),
            charBody,
        )
        const fragBody = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2, 3))
        shared.world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.4, 0.4, 0.4)
                .setCollisionGroups(categoryCollisionGroups(FRAGMENT_COLLISION_GROUP, FRAGMENT_COLLISION_MASK, 'fragment')),
            fragBody,
        )
        const itemBody = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2, 4))
        shared.world.createCollider(
            RAPIER.ColliderDesc.ball(0.4)
                .setSensor(true)
                .setCollisionGroups(categoryCollisionGroups(ITEM_COLLISION_GROUP, ITEM_COLLISION_MASK, 'item')),
            itemBody,
        )
        shared.world.step()

        expect(resolve(0, 2, 0, 0, 0, 1, 6)).toBeCloseTo(6, 5)
    })

    it('角色贴墙向外看时不因探测球略微穿入墙面而被误判为 toi=0，向墙内看则夹紧到最小距离', () => {
        const shared = createSharedWorld()
        const resolve = createCameraCollisionResolver(shared)

        /* 墙体表面在 z = -0.10（模拟人形半径 0.125 贴墙，小于探测球半径 0.20） */
        const wallBody = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 2, -0.6))
        shared.world.createCollider(
            RAPIER.ColliderDesc.cuboid(4, 3, 0.5)
                .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'box')),
            wallBody,
        )
        shared.world.step()

        /* 向外 (+Z) 看：不误夹紧 */
        expect(resolve(0, 2, 0, 0, 0, 1, 6)).toBeCloseTo(6, 5)
        /* 向墙内 (-Z) 看：夹紧到最小保留距离 */
        expect(resolve(0, 2, 0, 0, 0, -1, 6)).toBeCloseTo(CAMERA_COLLISION_MIN_DISTANCE, 5)
    })

    it('向下俯视地面时镜头停在地面上方并保留探测球余量', () => {
        const shared = createSharedWorld()
        shared.world.step()
        const resolve = createCameraCollisionResolver(shared)
        /* SharedWorld 默认自带 y=0 上表面地面 */
        const hitDist = resolve(0, 1, 0, 0, -1, 0, 6)
        expect(hitDist).toBeCloseTo(1 - CAMERA_COLLISION_PROBE_RADIUS, 2)
    })
})
