import {beforeAll, expect, it, vi} from 'vitest'
import {Group, PerspectiveCamera} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../physics/world.ts'
import {createFixedStepStepper} from '../../physics/fixed_step.ts'
import {queryColliderContacts} from '../../physics/contact_tracking.ts'
import {DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, FIXED_TIME_STEP} from '../../physics/constants.ts'
import {categoryCollisionGroups} from '../../physics/collision_category.ts'
import {applyRenderPose, captureObjectRenderPose} from '../../physics/render_interpolation.ts'
import {createPlayWorldOrigin} from './world_origin.ts'

beforeAll(async () => { await RAPIER.init() })

it('固定步平移平台目标、乘客、独立传感器、相机和两帧插值，子节点不重复移动', () => {
    const shared = createSharedWorld()
    const {world} = shared
    try {
        const groups = categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'interactable')
        const platform = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(1024, 5, 0))
        const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(2, 0.5, 2).setCollisionGroups(groups), platform)
        const passenger = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(1024, 6, 0))
        const ball = world.createCollider(RAPIER.ColliderDesc.ball(0.5).setCollisionGroups(groups), passenger)
        const sensor = world.createCollider(RAPIER.ColliderDesc.ball(1).setSensor(true)
            .setTranslation(1025, 6, 0).setCollisionGroups(groups))
        const root = new Group()
        const child = new Group()
        root.add(child)
        child.position.x = 2
        const camera = new PerspectiveCamera()
        camera.position.x = 1027
        root.position.x = 1023.5
        captureObjectRenderPose(root)
        root.position.x = 1024
        captureObjectRenderPose(root)
        const shiftLogic = vi.fn()
        const origin = createPlayWorldOrigin({shared, roots: () => [root, root, child, camera], shiftLogic})
        let first = true
        const step = createFixedStepStepper(shared, [], {beforeStep: () => {
            if (first) {
                first = false
                return
            }
            platform.setNextKinematicTranslation({x: 1024.125, y: 5, z: 0})
            origin.beforePhysicsStep(passenger.translation())
        }})
        const pairs = [{colliderAHandle: ball.handle, colliderBHandle: floor.handle}]
        step(FIXED_TIME_STEP, 0)
        expect(queryColliderContacts(world, ball, pairs)).toHaveLength(1)
        step(FIXED_TIME_STEP, FIXED_TIME_STEP)
        expect(queryColliderContacts(world, ball, pairs)).toHaveLength(1)
        expect(platform.translation().x).toBeCloseTo(0.125)
        expect(floor.translation().x).toBeCloseTo(0.125)
        expect(passenger.translation().x).toBeCloseTo(0, 1)
        expect(sensor.translation().x).toBe(1)
        expect(world.intersectionPair(sensor, ball)).toBe(true)
        expect(camera.position.x).toBe(3)
        expect(child.position.x).toBe(2)
        expect(shiftLogic).toHaveBeenCalledOnce()
        expect(applyRenderPose(root, 0.5)).toBe(true)
        expect(root.position.x).toBe(-0.25)
    } finally {
        shared.eventQueue.free()
        world.free()
    }
})
