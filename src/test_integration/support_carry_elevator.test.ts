import {describe, it, expect, beforeAll, afterAll, vi} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../physics/world.ts'
import {clearAllForces} from '../physics/rapier_utils.ts'
import {FIXED_TIME_STEP, MAX_SUB_STEPS} from '../physics/constants.ts'
import {setupInteractables, defaultInteractableConfig} from '../entity/interactable/index.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from '../entity/character/physics/world.ts'
import type {CharacterSaveConfig} from '../save_load/types.ts'

/**
 * 跨 entity 集成测试（角色 × 交互物升降梯）。
 * 架构规则禁止 entity 包之间互相引用，故此类组合场景放在 entity 包之外。
 */

const config = (): CharacterSaveConfig => ({
    speed: 6,
    jumpHeight: 2,
    scale: 1,
    equipment: {limb: {}, weapon: {main_hand: 'long_sword'}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 0,
    maxHealth: 15,
    isPlayer: false,
})

describe('移动支撑携带 × 交互物升降梯', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>

    beforeAll(async () => {
        await RAPIER.init()
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterAll(() => {
        warnSpy.mockRestore()
    })

    it('升降梯上升：乘客随平台平稳移动（多物理子步下无顶起抖动）', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        shared.eventBus.onStepEnd(() => clearAllForces(shared.world))
        const system: CharacterEntitySystem = setupCharacterEntities(scene, shared)
        const interactables = setupInteractables(scene, shared)
        const {id: liftId} = interactables.add(defaultInteractableConfig('elevator'), 0, 0, 0)
        const lift = interactables.getById(liftId)!
        /* 默认 elevator：size [2, 0.25, 2]、travel 4、speed 1.2；乘客脚底站到平台顶面 */
        const sizeY = 0.25
        const travel = 4
        const {id} = system.add(config(), 0, sizeY, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        interactables.activate(liftId)

        /* 每帧 2 个物理子步（delta 略大于 1/60，旧实现会在此抖动） */
        const frameDt = 0.0175
        const gaps: number[] = []
        for (let i = 0; i < 60; i++) {
            /* 生产顺序：平台瞬移 + 注册速度 → 步进前携带乘客 → 物理子步 → 角色更新 */
            interactables.update(frameDt)
            system.applySupportCarry(frameDt)
            const total = Math.min(Math.max(1, Math.ceil(frameDt / FIXED_TIME_STEP)), MAX_SUB_STEPS)
            for (let s = 0; s < total; s++) { shared.world.step(shared.eventQueue); shared.eventBus.drain() }
            system.update(frameDt)
            const top = lift.base.y + lift.progress * travel + sizeY
            if (i >= 25) gaps.push((entity.body.translation().y - sizeY) - top)
        }
        const amplitude = Math.max(...gaps) - Math.min(...gaps)
        expect(lift.progress).toBeGreaterThan(0)
        /* 相对平台顶面的高低差波动极小（旧实现约 9cm 抖动） */
        expect(amplitude).toBeLessThan(0.02)
    })
})
