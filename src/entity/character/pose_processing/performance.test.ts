import {beforeAll, describe, expect, it, onTestFinished} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities} from '../physics/world.ts'
import {bodyFormOf} from '../body_form/index.ts'
import {createPoseProcessing} from './system.ts'

/** 单独执行 --mode grounding-perf，隔离姿态阶段；避免把其他测试的并行负载计入。 */
describe.runIf(import.meta.env.MODE === 'grounding-perf')('独立性能采样', () => {
    beforeAll(async () => { await RAPIER.init() })
    it.each([8, 50])('%i 人混合体形姿态耗时', count => {
        const shared = createSharedWorld()
        const system = setupCharacterEntities(new Scene(), shared)
        const processing = createPoseProcessing(shared)
        const models = Array.from({length: count}, (_, i) => {
            const form = bodyFormOf(i >= 48 ? 'humanoid' : ['humanoid', 'wolf', 'horse', 'wyvern'][i % 4])
            const radius = i < 2 ? i * 3 : i < 10 ? 12 : i < 25 ? 26 : 50
            const angle = i * Math.PI * 2 / (i < 10 ? 8 : i < 25 ? 15 : 25)
            const x = Math.sin(angle) * radius
            const z = Math.cos(angle) * radius
            system.add({bodyFormId: form.id, speed: 0, scale: 1, jumpHeight: 0, faction: 0,
                maxHealth: 10, isPlayer: i === 0, tendency: {tendencyId: 'hostileExceptSelf'}}, x, 0, z)
            const entity = system.getAll()[i]
            const model = form.createModel(entity.state.config, 0)
            model.group.position.set(x, 0, z)
            return model
        })
        onTestFinished(() => {
            for (const m of models) m.dispose()
            for (const {id} of system.getEntityList()) system.remove(id)
            shared.eventQueue.free()
            shared.world.free()
        })
        const step = createFixedStepStepper(shared, [system])
        step(FIXED_TIME_STEP, 0)
        const characters = system.getAll()
        for (const entity of characters) entity.state.physics.isOnGround = true
        const run = (): number => {
            const start = performance.now()
            for (let i = 0; i < count; i++) {
                const entity = characters[i]
                processing.prepare(entity, models[i])
                processing.get(entity)?.updateBody(FIXED_TIME_STEP, undefined)
            }
            processing.finish(characters, characters[0])
            return performance.now() - start
        }
        for (let i = 0; i < 600; i++) run()
        for (let trial = 1; trial <= 3; trial++) {
            const samples = Array.from({length: 3600}, run).sort((a, b) => a - b)
            const mean = samples.reduce((a, b) => a + b) / samples.length
            const p95 = samples[Math.floor(samples.length * 0.95)]
            console.info(JSON.stringify({count, trial, mean, p95, max: samples[samples.length - 1]}))
            expect(Number.isFinite(p95)).toBe(true)
        }
    }, 120000)
})
