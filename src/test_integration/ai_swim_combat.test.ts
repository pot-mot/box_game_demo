import {beforeAll, afterAll, describe, expect, it, vi} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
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
