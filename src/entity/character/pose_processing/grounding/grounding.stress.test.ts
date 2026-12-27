import {beforeAll, expect, it, onTestFinished} from 'vitest'
import {Scene, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {FIXED_TIME_STEP as DT} from '../../../../physics/constants.ts'
import {createFixedStepStepper} from '../../../../physics/fixed_step.ts'
import {bodyFormOf} from '../../body_form/index.ts'
import {setupCharacterEntities} from '../../physics/world.ts'
import {createSharedWorld} from '../../../../physics/world.ts'

beforeAll(async () => { await RAPIER.init() })

it.each(['horse', 'wyvern', 'wolf', 'humanoid'])('%s 走跑、转向和急停期间支撑点保持有限，停下后重新锁定', form => {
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
    for (let i = 0; i < 360; i++) {
        const angle = Math.max(0, Math.min(1, (i - 160) / 30)) * Math.PI / 2
        const moving = i >= 60 && i < 300
        const x = Math.sin(angle), z = Math.cos(angle)
        system.setPlayerMove(moving ? x : 0, moving ? z : 0, false, x, z, false, 0, i >= 210 && moving)
        step(DT, i * DT)
        for (const f of feet) {
            f.node.localToWorld(point.copy(f.offset))
            expect(Number.isFinite(point.lengthSq()), f.node.name).toBe(true)
        }
    }
    expect(actor.state.support.locked.every(value => value === 1)).toBe(true)
})
