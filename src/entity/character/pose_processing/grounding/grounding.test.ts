import {beforeAll, expect, it, onTestFinished} from 'vitest'
import {Scene, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createCharacterSupportState} from '../../../../character/state/support.ts'
import {categoryCollisionGroups} from '../../../../physics/collision_category.ts'
import {DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, FIXED_TIME_STEP as DT} from '../../../../physics/constants.ts'
import {createFixedStepStepper} from '../../../../physics/fixed_step.ts'
import {createRuntimeLimbChain} from '../../../../skeleton/runtime_ik/limb_solver.ts'
import {bodyFormOf, HUMANOID_BODY_FORM} from '../../body_form/index.ts'
import {setupCharacterEntities} from '../../physics/world.ts'
import {createSharedWorld} from '../../../../physics/world.ts'
import {createGrounding} from './grounding.ts'

beforeAll(async () => { await RAPIER.init() })

it.each(['horse', 'wyvern', 'wolf', 'humanoid'])('%s 走跑、转向和急停时视觉支撑不拖住原动作', form => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 1, 0)
    const actor = system.getAll()[0]
    const id = actor.state.identity.id
    onTestFinished(() => {
        system.remove(id)
        shared.eventQueue.free()
        shared.world.free()
    })
    if (form !== 'humanoid') system.setBodyForm(id, form)
    system.markPlayer(id)
    const feet = (bodyFormOf(form).skeleton.support ?? []).map(def => ({
        node: actor.appearanceGroup.getObjectByName(def.joints[def.joints.length - 1])!,
        offset: new Vector3(...(def.contact ?? [0, 0, 0])),
        base: new Vector3(), previous: new Vector3(), distance: 0, jump: 0,
    }))
    const point = new Vector3()
    // 在插值覆盖游戏姿态之前读取同一物理步的基准，排除角色自身位移。
    const step = createFixedStepStepper(shared, [{...system, syncPositions: () => {
        for (const f of feet) actor.appearanceGroup.worldToLocal(f.node.localToWorld(f.base.copy(f.offset)))
        system.syncPositions(1)
    }}])
    for (let i = 0; i < 360; i++) {
        const angle = Math.max(0, Math.min(1, (i - 160) / 30)) * Math.PI / 2
        const moving = i >= 60 && i < 300
        const x = Math.sin(angle), z = Math.cos(angle)
        system.setPlayerMove(moving ? x : 0, moving ? z : 0, false, x, z, false, 0, i >= 210 && moving)
        step(DT, i * DT)
        for (const f of feet) {
            actor.appearanceGroup.worldToLocal(f.node.localToWorld(point.copy(f.offset))).sub(f.base)
            point.y = 0
            f.distance = Math.max(f.distance, point.length())
            f.jump = Math.max(f.jump, point.distanceTo(f.previous))
            f.previous.copy(point)
        }
    }
    expect(feet.length).toBe(form === 'humanoid' ? 2 : 4)
    const limit = form === 'humanoid' ? 0.14 : 0.085
    for (const f of feet) {
        expect(f.distance, f.node.name).toBeGreaterThan(0.01)
        expect(f.distance, f.node.name).toBeLessThan(limit)
        expect(f.jump, f.node.name).toBeLessThan(limit)
    }
    expect(actor.state.support.locked.every(value => value === 1)).toBe(true)
})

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

