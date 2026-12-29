import {movementDefaults} from '../../../../character/movement.ts'
import {beforeAll, expect, it, onTestFinished} from 'vitest'
import {Scene, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {FIXED_TIME_STEP as DT} from '../../../../physics/constants.ts'
import {createFixedStepStepper} from '../../../../physics/fixed_step.ts'
import {bodyFormOf} from '../../body_form/index.ts'
import {setupCharacterEntities} from '../../physics/world.ts'
import {createSharedWorld} from '../../../../physics/world.ts'

beforeAll(async () => { await RAPIER.init() })

it.each(['horse', 'wyvern', 'wolf', 'humanoid'])('%s 平地直行走跑时落脚稳定，摆动期连续抬脚', form => {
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
    }))
    const point = new Vector3()
    const step = createFixedStepStepper(shared, [system])
    expect(feet.length).toBeGreaterThan(0)

    const trunk = actor.appearanceGroup.getObjectByName('body')
    const previous = feet.map(() => new Vector3())
    // 真实固定步驱动角色，渲染到当前帧后检查接触中心。
    let tick = 0
    for (const sprint of [false, true]) {
        const gait = bodyFormOf(form).skeleton.gait!
        const cycle = sprint ? gait.sprinting : gait.walking
        const sampleSteps = Math.ceil(4 * cycle.stride / (cycle.speed * DT))
        let lastHeight = 0
        let peakVerticalSpeed = 0
        const metrics = feet.map(foot => ({
            samples: 0, lift: 0, planted: false, strides: 0, peak: 0, angle: 0,
            rotation: foot.node.parent!.parent!.quaternion.clone(),
        }))
        for (let i = 0; i < 60 + sampleSteps; i++) {
            system.setPlayerMove(0, 1, false, 0, 1, false, 0, sprint)
            step(DT, tick++ * DT)
            system.syncPositions(1)
            if (i < 60) continue
            if (form !== 'humanoid') {
                const height = trunk!.getWorldPosition(point).y
                if (i > 60) peakVerticalSpeed = Math.max(peakVerticalSpeed, Math.abs(height - lastHeight) / DT)
                lastHeight = height
            }
            feet.forEach((foot, index) => {
                foot.node.localToWorld(point.copy(foot.offset))
                const m = metrics[index]
                const planted = actor.state.support.weights[index] === 1
                if (planted && m.planted) {
                    const speed = point.distanceTo(previous[index]) / DT

                    m.peak = Math.max(m.peak, speed)
                    m.samples++
                }
                if (planted && !m.planted) m.strides++
                m.planted = planted
                if (i > 60) m.angle = Math.max(m.angle, foot.node.parent!.parent!.quaternion.angleTo(m.rotation))
                m.rotation.copy(foot.node.parent!.parent!.quaternion)
                m.lift = Math.max(m.lift, point.y)
                previous[index].copy(point)
            })
        }
        expect(actor.stateMachine.currentState).toBe(sprint ? 'sprinting' : 'walking')
        const defaults = movementDefaults(form)
        expect(actor.body.linvel().z).toBeCloseTo(sprint ? defaults.sprintSpeed : defaults.speed, 3)
        // 摆腿达到伸展极限时不应突然压低躯干，翼肘也不能切换到另一侧。
        expect(peakVerticalSpeed).toBeLessThan(1)
        for (const m of metrics) {
            expect(m.samples).toBeGreaterThan(10)
            expect(m.strides).toBeGreaterThanOrEqual(3)
            expect(m.lift).toBeGreaterThan(0.06)
            expect(m.peak).toBeLessThan(0.05)
            // 马膝原先在球节伸直时单帧翻折超过一弧度。
            if (form === 'horse' || form === 'wyvern') expect(m.angle).toBeLessThan(0.8)
        }
    }
})
