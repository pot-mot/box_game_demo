import {bodyFormOf} from '../body_form/index.ts'
import {beforeAll, expect, it, onTestFinished} from 'vitest'
import {Scene, Vector3, Quaternion} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities} from './world.ts'

beforeAll(async () => { await RAPIER.init() })

const createSystem = (shared = createSharedWorld()) => {
    const system = setupCharacterEntities(new Scene(), shared)
    onTestFinished(() => {
        for (const {id} of system.getEntityList()) system.remove(id)
        shared.eventQueue.free()
        shared.world.free()
    })
    system.spawnAt(2, 3, 4)
    return system
}

it('行走时支撑脚在可达锁定窗口内不随角色平移', () => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const entity = system.getAll()[0]
    const id = entity.state.identity.id
    system.markPlayer(id)
    system.setTransform(id, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    const step = createFixedStepStepper(shared, [system])
    const foot = entity.appearanceGroup.getObjectByName('rightFoot')!
    const point = new Vector3()
    let locked = 0, swinging = 0, maxError = 0
    for (let i = 0; i < 420; i++) {
        system.setPlayerMove(0, 1, false, 0, 1)
        step(FIXED_TIME_STEP, i * FIXED_TIME_STEP)
        system.syncPositions(1)
        if (i < 60) continue
        const state = entity.state.support
        if (state.weights[0] === 0) swinging++
        if (!state.locked[0] || state.weights[0] < 1) continue
        foot.getWorldPosition(point)
        locked++
        maxError = Math.max(maxError, Math.hypot(point.x - state.anchorX[0], point.z - state.anchorZ[0]))
    }
    expect(locked).toBeGreaterThan(0)
    expect(swinging).toBeGreaterThan(0)
    expect(maxError).toBeLessThan(0.02)
})

it.each(['humanoid', 'wolf', 'horse', 'wyvern'])('%s 缩放、偏航和载入旋转不会让补形脱离游戏姿态', form => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const {id} = system.add({
        bodyFormId: form, speed: 0, jumpHeight: 0, scale: 1, maxHealth: 10,
        faction: 0, isPlayer: false, tendency: {tendencyId: 'hostileExceptSelf'},
    }, 10, 5, 0, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.38))
    const actor = system.getAll()[1]
    const layout = bodyFormOf(form).skeleton.colliderLayout
    const step = createFixedStepStepper(shared, [system])
    for (const scale of [0.5, 1, 2]) {
        system.updateCharacterConfig(id, {scale})
        for (const degrees of [0, 90, 180, 270]) {
            system.setFacing(id, degrees)
            step(FIXED_TIME_STEP, 0)
            system.syncPositions(1)
            for (let i = 0; i < layout.length; i++) {
                const spec = layout[i]
                const node = actor.appearanceGroup.getObjectByName(spec.nodeId)!
                const collider = actor.colliders[i]
                const p = collider.translation()
                const error = node.getWorldPosition(new Vector3()).distanceTo(new Vector3(p.x, p.y, p.z))
                expect(error, spec.nodeId).toBeLessThan(0.001)
                const q = collider.rotation()
                expect(node.getWorldQuaternion(new Quaternion()).angleTo(new Quaternion(q.x, q.y, q.z, q.w).normalize()),
                    spec.nodeId).toBeLessThan(Math.PI / 360)
                if (spec.kind === 'capsule') expect(collider.radius()).toBeCloseTo(spec.radius * scale)
            }
        }
    }
})
