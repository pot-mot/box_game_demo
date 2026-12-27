import {describe, it, expect, beforeAll, afterAll, beforeEach, vi} from 'vitest'
import {Scene, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from './world.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'
import type {CharacterEntity} from '../../../character/types.ts'

const meleeSaveConfig = (): CharacterSaveConfig => ({
    speed: 6,
    jumpHeight: 2,
    scale: 1,
    equipment: {limb: {}, weapon: {main_hand: 'long_sword'}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 0,
    maxHealth: 15,
    isPlayer: false,
})

const DT = 1 / 60

const forwardOf = (entity: CharacterEntity): Vector3 =>
    new Vector3(0, 0, 1).applyQuaternion(entity.appearanceGroup.quaternion)

describe('起身前翻身（躺地转到正面朝下）', () => {
    let system: CharacterEntitySystem
    let warnSpy: ReturnType<typeof vi.spyOn>

    beforeAll(async () => {
        await RAPIER.init()
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterAll(() => {
        warnSpy.mockRestore()
    })

    beforeEach(() => {
        system = setupCharacterEntities(new Scene(), createSharedWorld())
    })

    it('后倒（仰面）→ 起身后保持新的面朝方向', () => {
        const {id} = system.add(meleeSaveConfig(), 0, 0, 0)
        const entity = system.getAll().find(candidate => candidate.state.identity.id === id)!
        /* 默认向后倒：面朝 +Z，倒向 -Z（仰面），起身前需水平转 180° */
        entity.state.combat.pendingKnockdown = true
        for (let i = 0; i < 120 && entity.stateMachine.currentState !== 'getting_up'; i++) system.update(DT)
        expect(entity.stateMachine.currentState).toBe('getting_up')
        /* 爬起结束：站直且保持翻身后的面朝（+Z → -Z） */
        for (let i = 0; i < 300 && entity.stateMachine.currentState === 'getting_up'; i++) system.update(DT)
        expect(entity.stateMachine.currentState).not.toBe('getting_up')
        expect(entity.state.timers.knockdownFallAngle).toBe(0)
        expect(forwardOf(entity).z).toBeLessThan(0)
    })
})
