import {createTestCharacterState} from '../../state/test_state.ts'
import {describe, it, expect} from 'vitest'
import type RAPIER from '@dimforge/rapier3d-compat'
import {createCharacterStateMachine} from '../machine.ts'
import {createCombatComponent} from '../../combat/types.ts'
import {createWeaponRuntime} from '../../weapon/weapon_runtime.ts'
import type {CharacterEntity} from '../../types.ts'

const DT = 1 / 60

/** 最小实体 mock（body 提供状态机读取的速度；environment.fluidFraction 控制浸没） */
const makeMock = (isOnGround = false): CharacterEntity => {
    const state = {vx: 0, vy: 0, vz: 0}
    const mockBody = {
        linvel: () => ({x: state.vx, y: state.vy, z: state.vz}),
        setLinvel: ({x, y, z}: {x: number; y: number; z: number}): void => { state.vx = x; state.vy = y; state.vz = z },
        translation: () => ({x: 0, y: 0, z: 0}),
        resetForces: (): void => {},
        addForce: (): void => {},
        mass: (): number => 1,
        wakeUp: (): void => {},
        handle: 1,
    }
    const runtime = createWeaponRuntime('long_sword')
    const combat = createCombatComponent(runtime, 0, () => true, {tendencyId: 'hostileExceptSelf'}, 15)
    const characterState = createTestCharacterState({
        id: 1,
        config: {speed: 6, jumpHeight: 2, scale: 1},
        combat,
        bodyState: {attackModule: runtime.attackModule},
    })
    characterState.physics.isOnGround = isOnGround
    return {
        state: characterState,
        mesh: null!, wireframe: undefined,
        appearanceGroup: {rotation: {y: 0}} as unknown as CharacterEntity['appearanceGroup'],
        body: mockBody as unknown as CharacterEntity['body'],
        mainCollider: undefined as unknown as RAPIER.Collider,
        colliders: [],
        stateMachine: createCharacterStateMachine(characterState.stateMachine),
    }
}

describe('加速游泳', () => {
    const swim = (e: CharacterEntity, sprint: boolean, dx = 1, lift = 0, attack = false): void => {
        e.stateMachine.setInput(dx, 0, false, attack, false, 'light', 0, false, false, false, lift, sprint)
        e.stateMachine.update(DT, e)
    }

    const start = (): CharacterEntity => {
        const e = makeMock()
        e.state.environment.fluidFraction = 0.8
        swim(e, false)
        expect(e.stateMachine.currentState).toBe('swimming')
        return e
    }

    it('长按时水平与俯仰同步加速，按跑步有效费率扣除，松开恢复普通速度', () => {
        const e = start()
        const stamina = e.state.stamina
        stamina.drainPerSec = {...stamina.drainPerSec, sprinting: 1.2}
        swim(e, false, 1, -0.5)
        const normal = e.body.linvel()
        expect(stamina.current).toBe(stamina.max)
        swim(e, true, 1, -0.5)
        expect(e.body.linvel().x).toBeCloseTo(normal.x * 1.5)
        expect(e.body.linvel().y).toBeCloseTo(normal.y * 1.5)
        expect(stamina.current).toBeCloseTo(stamina.max - 1.2 * DT)
        const remaining = stamina.current
        swim(e, false, 1, -0.5)
        expect(e.body.linvel()).toEqual(normal)
        expect(stamina.current).toBe(remaining)
        for (let i = 0; i < 60; i++) swim(e, false)
        expect(stamina.current).toBeGreaterThan(remaining)
    })

    it('保持加速可低于重入门槛，耗尽当步仍能普通游泳，恢复一成后重新加速', () => {
        const e = start()
        const stamina = e.state.stamina
        stamina.current = stamina.max * 0.1
        swim(e, true)
        swim(e, true)
        expect(e.state.stateMachine.swimBoost).toBe(true)
        stamina.current = stamina.drainPerSec.sprinting * DT / 2
        swim(e, true)
        expect(stamina.current).toBe(0)
        expect(e.stateMachine.currentState).toBe('swimming')
        expect(e.body.linvel().x).toBeCloseTo(3.6)
        stamina.current = stamina.max * 0.09
        swim(e, true)
        expect(e.body.linvel().x).toBeCloseTo(3.6)
        stamina.current = stamina.max * 0.1
        swim(e, true)
        expect(e.body.linvel().x).toBeCloseTo(5.4)
    })

    it('仅主动升降也能加速，原地按住不会额外消耗体力', () => {
        const e = start()
        swim(e, true, 0, 1)
        expect(e.body.linvel().y).toBeCloseTo(3.5 * 1.5)
        const remaining = e.state.stamina.current
        swim(e, true, 0)
        swim(e, true, 0)
        expect(e.stateMachine.currentState).toBe('floating')
        expect(e.state.stateMachine.swimBoost).toBe(false)
        expect(e.state.stamina.current).toBe(remaining)
    })

    it('转入水中攻击当步只扣攻击体力', () => {
        const e = start()
        swim(e, true)
        const remaining = e.state.stamina.current
        swim(e, true, 1, 0, true)
        expect(e.stateMachine.currentState).toBe('swim_attacking')
        expect(e.state.stateMachine.swimBoost).toBe(false)
        expect(e.state.stamina.current).toBeCloseTo(remaining - e.state.stamina.entryCost.attack)
    })
})

describe('游泳 / 漂浮状态转换', () => {
    it('浸没且无输入 → floating', () => {
        const e = makeMock()
        e.state.environment.fluidFraction = 0.6
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('floating')
    })

    it('浸没且有移动输入 → swimming', () => {
        const e = makeMock()
        e.state.environment.fluidFraction = 0.6
        e.stateMachine.setInput(1, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('swimming')
    })

    it('swimming 无输入 → floating；有输入 → swimming', () => {
        const e = makeMock()
        e.state.environment.fluidFraction = 0.6
        e.stateMachine.setInput(1, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('swimming')
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('floating')
        e.stateMachine.setInput(0, 1, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('swimming')
    })

    it('退出水体且着地 → idle / walking', () => {
        const e = makeMock(true)
        e.state.environment.fluidFraction = 0.6
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('floating')
        e.state.environment.fluidFraction = 0
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('idle')
    })

    it('退出水体且悬空 → falling', () => {
        const e = makeMock(false)
        e.state.environment.fluidFraction = 0.6
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('floating')
        e.state.environment.fluidFraction = 0
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('falling')
    })

    it('swimming / floating 触发攻击进入 swim_attacking，结束后回到水中态', () => {
        const e = makeMock(false)
        e.state.environment.fluidFraction = 0.6
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('floating')

        e.stateMachine.setInput(0, 0, false, true, false, 'light')
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('swim_attacking')
        expect(e.state.combat.attackActive).toBe(true)

        e.stateMachine.setInput(1, 0, false, false)
        for (let i = 0; i < 120; i++) {
            e.stateMachine.update(DT, e)
            if (e.stateMachine.currentState !== 'swim_attacking') break
        }
        expect(e.stateMachine.currentState).toBe('swimming')
        expect(e.state.combat.attackActive).toBe(false)

        /* 从 swimming 再次出招并静止结束 → 回到 floating */
        e.stateMachine.setInput(0, 0, false, true, false, 'light')
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('swim_attacking')
        e.stateMachine.setInput(0, 0, false, false)
        for (let i = 0; i < 120; i++) {
            e.stateMachine.update(DT, e)
            if (e.stateMachine.currentState !== 'swim_attacking') break
        }
        expect(e.stateMachine.currentState).toBe('floating')
    })

    it('swim_attacking 离开水域结束后回到陆地态', () => {
        const e = makeMock(true)
        e.state.environment.fluidFraction = 0.6
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        e.stateMachine.setInput(0, 0, false, true, false, 'light')
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('swim_attacking')

        e.state.environment.fluidFraction = 0
        e.stateMachine.setInput(0, 0, false, false)
        for (let i = 0; i < 120; i++) {
            e.stateMachine.update(DT, e)
            if (e.stateMachine.currentState !== 'swim_attacking') break
        }
        expect(e.stateMachine.currentState).toBe('idle')
    })
})
