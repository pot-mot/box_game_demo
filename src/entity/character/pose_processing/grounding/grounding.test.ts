import {beforeAll, expect, it, onTestFinished} from 'vitest'
import {Scene, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createCharacterSupportState} from '../../../../character/state/support.ts'
import {categoryCollisionGroups} from '../../../../physics/collision_category.ts'
import {DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, FIXED_TIME_STEP as DT} from '../../../../physics/constants.ts'
import {createFixedStepStepper} from '../../../../physics/fixed_step.ts'
import {createRuntimeLimbChain} from '../../../../skeleton/runtime_ik/limb_solver.ts'
import {HUMANOID_BODY_FORM} from '../../body_form/index.ts'
import {setupCharacterEntities} from '../../physics/world.ts'
import {createSharedWorld} from '../../../../physics/world.ts'
import {createGrounding} from './grounding.ts'

beforeAll(async () => { await RAPIER.init() })

it.each([0.12, 0.39])('摆动脚预测前方高度 %f，只抬高可跨越的目标', height => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 1, 0)
    const actor = system.getAll()[0]
    actor.state.support = createCharacterSupportState(1)
    const model = HUMANOID_BODY_FORM.createModel(actor.state.config, 0)
    onTestFinished(() => {
        system.remove(actor.state.identity.id)
        model.dispose()
        shared.eventQueue.free()
        shared.world.free()
    })
    const joints = ['rightLegHip', 'rightLegKnee', 'rightFoot'].map(id => model.jointGroups.get(id)!)
    const foot = joints[2]
    const chain = createRuntimeLimbChain('rightFoot', joints, foot, new Vector3())
    const ground = createGrounding(actor, model, shared, [chain])
    const step = createFixedStepStepper(shared, [])
    const surface = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    shared.world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, height / 2, 0.025)
        .setTranslation(0, height / 2, 0.08)
        .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'ground')), surface)
    step(DT, 0)
    actor.body.setLinvel({x: 0, y: 0, z: 1}, true)
    const before = foot.getWorldPosition(new Vector3())
    const weights = new Float32Array([0])
    ground.updateBody(DT, weights)
    ground.updateVisual(weights, new Float32Array([1]), 0)
    const after = foot.getWorldPosition(new Vector3())
    expect(after.x).toBeCloseTo(before.x)
    expect(after.z).toBeCloseTo(before.z)
    if (height < 0.2) expect(after.y).toBeGreaterThanOrEqual(height)
    else expect(after.y).toBeCloseTo(before.y)
})

it('地面攻击的非支撑足可抬起，落下时在战斗判定之前避开地面', () => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 1, 0)
    const actor = system.getAll()[0]
    actor.state.support = createCharacterSupportState(1)
    const model = HUMANOID_BODY_FORM.createModel(actor.state.config, 0)
    onTestFinished(() => {
        system.remove(actor.state.identity.id)
        model.dispose()
        shared.eventQueue.free()
        shared.world.free()
    })
    const names = ['rightLegHip', 'rightLegKnee', 'rightFoot']
    const joints = names.map(id => model.jointGroups.get(id)!)
    const foot = joints[2]
    const chain = createRuntimeLimbChain('strike', joints, foot, new Vector3())
    const ground = createGrounding(actor, model, shared, [chain], [
        {joints: names, sole: [0.04, 0.08], walk: 0, run: 0, stance: 0.5, bend: 1},
    ])
    createFixedStepStepper(shared, [])(DT, 0)
    const weights = new Float32Array([0])
    model.group.position.y += 0.2 - foot.getWorldPosition(new Vector3()).y
    ground.updateBody(DT, weights, true)
    expect(foot.getWorldPosition(new Vector3()).y).toBeCloseTo(0.2)
    model.group.position.y -= 0.26
    ground.updateBody(DT, weights, false)
    expect(foot.getWorldPosition(new Vector3()).y).toBeCloseTo(-0.06)
    ground.updateBody(DT, weights, true)
    expect(foot.getWorldPosition(new Vector3()).y).toBeCloseTo(0)
    expect(actor.state.support.locked[0]).toBe(0)
})
