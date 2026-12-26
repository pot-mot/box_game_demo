import {beforeAll, afterAll, describe, expect, it, vi} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createFixedStepStepper} from '../physics/fixed_step.ts'
import {createSharedWorld} from '../physics/world.ts'
import {createPhysicsEnv} from '../physics/env.ts'
import {clearAllForces} from '../physics/rapier_utils.ts'
import {FIXED_TIME_STEP} from '../physics/constants.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {setupAreas} from '../entity/area/physics/world.ts'
import type {CharacterSaveConfig} from '../save_load/types.ts'

const originalGetContext = HTMLCanvasElement.prototype.getContext
const patchCanvas2d = (): void => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value: () => ({
            fillStyle: '', strokeStyle: '', lineWidth: 0, lineCap: '',
            fillRect: () => {}, beginPath: () => {}, fill: () => {}, stroke: () => {}, arc: () => {}, ellipse: () => {},
        }),
        configurable: true,
        writable: true,
    })
}
const restoreCanvas2d = (): void => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value: originalGetContext,
        configurable: true,
        writable: true,
    })
}

const swimmerConfig = (overrides: Partial<CharacterSaveConfig> = {}): CharacterSaveConfig => ({
    speed: 6,
    jumpHeight: 2,
    scale: 1,
    equipment: {limb: {}, weapon: {main_hand: 'unarmed'}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 1,
    maxHealth: 50,
    isPlayer: false,
    ...overrides,
})

describe('AI 水中战斗回归（游泳攻击 + 无 60Hz 抖动循环）', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>
    beforeAll(async () => {
        await RAPIER.init()
        patchCanvas2d()
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    })
    afterAll(() => {
        restoreCanvas2d()
        warnSpy.mockRestore()
    })

    it.each([3, 7])('主控在高度 %i 蹬水约跳起地面跳高的一半，原地升降直立，水平游动渐进倾斜', y => {
        const scene = new Scene()
        const shared = createSharedWorld()
        const characters = setupCharacterEntities(scene, shared)
        const env = createPhysicsEnv()
        env.registerProvider(() => characters.getAll().map(c => c.body))
        env.registerEnvironmentProvider(body => characters.getCharacterByBody(body)?.state.environment)
        const areas = setupAreas(scene, env)
        areas.add({
            shape: {kind: 'box', width: 20, height: 8, depth: 20},
            material: 'water',
            fields: {float: {density: 1, drag: 1.2}},
        }, 0, 3, 0)
        const {id} = characters.add(swimmerConfig({isPlayer: true, aiEnabled: false}), 0, y, 0)
        characters.markPlayer(id)
        const player = characters.getPlayerCharacter()!
        const step = createFixedStepStepper(shared, [areas, characters], {beforeStep: characters.clearEnvironments})
        const frame = (forward = 0, lift = 0, jump = false): void => {
            characters.setPlayerMove(0, forward, jump, 0, 1, false, lift)
            step(FIXED_TIME_STEP, 0)
        }
        try {
            for (let i = 0; i < 100 && player.stateMachine.currentState !== 'floating'; i++) frame()
            frame()
            expect(player.stateMachine.currentState).toBe('floating')
            const start = player.body.translation().y
            let peak = start
            for (let i = 0; i < 60; i++) {
                frame(0, 0, i === 0)
                peak = Math.max(peak, player.body.translation().y)
            }
            const land = characters.add(swimmerConfig({aiEnabled: false}), 15, 1, 0)
            characters.markPlayer(land.id)
            const jumper = characters.getPlayerCharacter()!
            for (let i = 0; i < 90; i++) frame()
            const ground = jumper.body.translation().y
            let top = ground
            for (let i = 0; i < 60; i++) {
                frame(0, 0, i === 0)
                top = Math.max(top, jumper.body.translation().y)
            }
            characters.markPlayer(id)
            characters.remove(land.id)
            expect((peak - start) / (top - ground)).toBeCloseTo(0.5, 1)
            if (y === 7) return
            for (let i = 0; i < 16; i++) frame(0, -1)
            const pitch = (): number => Math.abs(player.appearanceGroup.rotation.x)
            expect(pitch()).toBeCloseTo(0)
            for (let i = 0; i < 8; i++) frame(1)
            expect(pitch()).toBeGreaterThan(0.4)
            expect(pitch()).toBeLessThan(0.8)
            for (let i = 0; i < 10; i++) frame(1)
            expect(pitch()).toBeGreaterThan(1)
            for (let i = 0; i < 8; i++) frame(0, 1)
            expect(pitch()).toBeGreaterThan(0.4)
            for (let i = 0; i < 10; i++) frame(0, 1)
            expect(pitch()).toBeCloseTo(0)
        } finally {
            characters.remove(id)
            shared.eventQueue.free()
            shared.world.free()
        }
    })


    it('近战 AI 在水中接近目标后能正常进入 swim_attacking 出招且不会出现 swimming ↔ floating 高频抖动', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        shared.eventBus.onStepEnd(() => clearAllForces(shared.world))
        const characters = setupCharacterEntities(scene, shared)
        const physicsEnv = createPhysicsEnv()
        physicsEnv.registerProvider(() => characters.getAll().map(c => c.body))
        physicsEnv.registerEnvironmentProvider((body) => characters.getCharacterByBody(body)?.state.environment)
        const areas = setupAreas(scene, physicsEnv)
        /* 足够大的水体覆盖测试区域 */
        areas.add({
            shape: {kind: 'box', width: 20, height: 8, depth: 20},
            material: 'water',
            fields: {float: {density: 1.0, drag: 1.2}},
        }, 0, 3, 0)

        /* 把 AI 和敌对目标都放在水中靠近的「旧俯卧/直立 ping-pong 距离带」（约 0.58m） */
        const aiRes = characters.add(swimmerConfig({faction: 1, combatStrategy: 'aggressive'}), 0, 3, 0)
        const targetRes = characters.add(swimmerConfig({faction: 2, aiEnabled: false}), 0, 3, 0.58)
        characters.setAIEnabled(true)
        characters.activateAI()
        characters.setupAI([])

        const ai = characters.getAll().find(c => c.state.identity.id === aiRes.id)!
        const target = characters.getAll().find(c => c.state.identity.id === targetRes.id)!
        expect(target).toBeDefined()

        let swimAttackEntered = false
        let flipCount = 0
        let prevState = ai.stateMachine.currentState

        for (let i = 0; i < 150; i++) {
            characters.clearEnvironments()
            areas.preSync?.(FIXED_TIME_STEP, 0)
            shared.world.step(shared.eventQueue)
            shared.eventBus.drain()
            characters.update(FIXED_TIME_STEP)

            const cur = ai.stateMachine.currentState
            if (cur === 'swim_attacking') swimAttackEntered = true
            if ((prevState === 'swimming' && cur === 'floating') || (prevState === 'floating' && cur === 'swimming')) {
                flipCount++
            }
            prevState = cur
        }

        expect(swimAttackEntered).toBe(true)
        /* 150 帧内若出现 60Hz ping-pong 会翻转 40~100+ 次；修复后应保持极低 */
        expect(flipCount).toBeLessThan(12)
    })
})
