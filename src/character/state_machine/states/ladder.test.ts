import {describe, expect, it} from 'vitest'
import type RAPIER from '@dimforge/rapier3d-compat'
import {createTestCharacterState} from '../../state/test_state.ts'
import {createCharacterStateMachine} from '../machine.ts'
import {createCombatComponent} from '../../combat/types.ts'
import {createWeaponRuntime} from '../../weapon/weapon_runtime.ts'
import type {CharacterEntity} from '../../types.ts'
import type {LadderClimbState} from '../../state/types.ts'
import {LADDER_DISMOUNT_DURATION, LADDER_MOUNT_DURATION, LADDER_SPEED_RATIO} from '../constants.ts'
import {sprintSpeedOf, walkSpeedOf} from '../../types.ts'

const DT = 1 / 60

const makeLadderMock = () => {
    const pos = {x: 0.9, y: 0.5, z: 0}
    const vel = {x: 0, y: 0, z: 0}
    let gravityScale = 1
    const mockBody = {
        translation: () => ({...pos}),
        setTranslation: ({x, y, z}: {x: number; y: number; z: number}) => { pos.x = x; pos.y = y; pos.z = z },
        linvel: () => ({...vel}),
        setLinvel: ({x, y, z}: {x: number; y: number; z: number}) => { vel.x = x; vel.y = y; vel.z = z },
        setGravityScale: (g: number) => { gravityScale = g },
        gravityScale: () => gravityScale,
        resetForces: () => {},
        addForce: () => {},
        mass: () => 1,
        wakeUp: () => {},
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
    characterState.physics.isOnGround = true
    const entity: CharacterEntity = {
        state: characterState,
        mesh: null!,
        wireframe: undefined,
        appearanceGroup: {rotation: {y: 0}} as unknown as CharacterEntity['appearanceGroup'],
        body: mockBody as unknown as CharacterEntity['body'],
        mainCollider: undefined as unknown as RAPIER.Collider,
        colliders: [],
        stateMachine: createCharacterStateMachine(),
    }
    return {entity, pos, getGravityScale: () => gravityScale}
}

const makeClimb = (entryEnd: 'bottom' | 'top', startY: number): LadderClimbState => ({
    x: 0.55,
    z: 0,
    bottomY: 0,
    topY: 4,
    facingYaw: -Math.PI / 2,
    exitTopX: -0.5,
    exitTopZ: 0,
    exitBottomX: 1.0,
    exitBottomZ: 0,
    sprinting: false,
    rungSpacing: 0.4,
    phase: 'mounting',
    entryEnd,
    exitEnd: entryEnd === 'top' ? 'bottom' : 'top',
    transitionStartX: entryEnd === 'top' ? -0.5 : 0.9,
    transitionStartY: startY,
    transitionStartZ: 0,
    transitionEndX: 0.55,
    transitionEndY: entryEnd === 'top' ? 3.65 : 0.12,
    transitionEndZ: 0,
    verticalSpeed: 0,
    centerOffsetY: 0.5,
})

describe('梯子攀爬三态（ladder_mount / ladder_climb / ladder_dismount）', () => {
    it('按有效走跑速度上下梯，加速按跑步费率结算，停步与耗尽时取消加速', () => {
        const {entity, pos} = makeLadderMock()
        const {state, stateMachine} = entity
        const ladder = makeClimb('bottom', 0)
        state.interaction.ladder = ladder
        state.config.speed = 1
        state.config.sprintSpeed = 3
        for (let i = 0; i < Math.ceil(LADDER_MOUNT_DURATION / DT) + 4; i++) stateMachine.update(DT, entity)
        const climb = (direction: number, sprint: boolean) => {
            const y = pos.y
            stateMachine.setInput(0, direction, false, false, false, undefined, 0, false, false, false, 0, sprint, false, 0, 0, 1)
            stateMachine.update(DT, entity)
            expect(ladder.verticalSpeed).toBeCloseTo((pos.y - y) / DT)
            return ladder.verticalSpeed
        }
        const normal = climb(1, false)
        expect(normal).toBeCloseTo(walkSpeedOf(entity) * LADDER_SPEED_RATIO)
        state.config.speed *= 2
        expect(climb(1, false)).toBeCloseTo(2 * normal)
        const full = state.stamina.current
        expect(climb(-1, true)).toBeCloseTo(-sprintSpeedOf(entity) * LADDER_SPEED_RATIO)
        const remaining = state.stamina.current
        expect(remaining).toBeCloseTo(full - state.stamina.drainPerSec.sprinting * DT)
        expect(climb(0, true)).toBeCloseTo(0)
        expect(state.stamina.current).toBeCloseTo(remaining)
        climb(1, true)
        state.stamina.current = state.stamina.drainPerSec.sprinting * DT / 2
        expect(climb(1, true)).toBeCloseTo(2 * normal)
        expect(state.stamina.current).toBe(0)
        expect(ladder.sprinting).toBe(false)
    })

    it('底部上梯 → 攀爬向上 → 顶部 L 型翻上平台并恢复重力', () => {
        const {entity, pos, getGravityScale} = makeLadderMock()
        entity.state.interaction.ladder = makeClimb('bottom', 0)

        entity.stateMachine.update(DT, entity)
        expect(entity.stateMachine.currentState).toBe('ladder_mount')
        expect(getGravityScale()).toBe(0)

        const mountSteps = Math.ceil(LADDER_MOUNT_DURATION / DT) + 2
        for (let i = 0; i < mountSteps; i++) entity.stateMachine.update(DT, entity)
        expect(entity.stateMachine.currentState).toBe('ladder_climb')
        expect(getGravityScale()).toBe(0)

        /* 相机前向 = (0, 1)（与梯子面向 -X 无关），玩家按 W（输入 = (0, 1)）仍恒定向上攀爬 */
        entity.stateMachine.setInput(0, 1, false, false, false, undefined, 0, false, false, false, 0, false, false, 0, 0, 1)
        for (let i = 0; i < 120; i++) {
            entity.stateMachine.update(DT, entity)
            if (entity.stateMachine.currentState === 'ladder_dismount') break
        }
        expect(entity.stateMachine.currentState).toBe('ladder_dismount')
        expect(entity.state.interaction.ladder?.exitEnd).toBe('top')

        /* 脱梯后松开移动键，应回到 idle */
        entity.stateMachine.setInput(0, 0, false, false)
        const dismountSteps = Math.ceil(LADDER_DISMOUNT_DURATION / DT) + 2
        for (let i = 0; i < dismountSteps; i++) entity.stateMachine.update(DT, entity)
        expect(entity.stateMachine.currentState).toBe('idle')
        expect(getGravityScale()).toBe(1)
        expect(entity.state.interaction.ladder).toBeUndefined()
        expect(pos.x).toBeCloseTo(-0.5, 2)
        expect(pos.y - 0.5).toBeCloseTo(4.08, 2)
    })

    it('顶部下梯 → 向下攀爬 → 底部脱梯回到梯前安全位置；死亡打断必恢复重力', () => {
        const {entity, pos, getGravityScale} = makeLadderMock()
        entity.state.interaction.ladder = makeClimb('top', 4)

        entity.stateMachine.update(DT, entity)
        expect(entity.stateMachine.currentState).toBe('ladder_mount')

        /* 顶部上梯前半段水平退出到梯前 x=0.55，脚底高度保持 4.0（不擦撞台面棱角） */
        for (let i = 0; i < Math.floor(LADDER_MOUNT_DURATION / DT / 2) - 1; i++) {
            entity.stateMachine.update(DT, entity)
        }
        expect(pos.y - 0.5).toBeCloseTo(4.0, 2)

        for (let i = 0; i < 20; i++) entity.stateMachine.update(DT, entity)
        expect(entity.stateMachine.currentState).toBe('ladder_climb')

        /* 向下输入（dx = +1 与 facingYaw=-π/2 的前向 (-1,0) 相反） */
        entity.stateMachine.setInput(1, 0, false, false)
        for (let i = 0; i < 120; i++) {
            entity.stateMachine.update(DT, entity)
            if (entity.stateMachine.currentState === 'ladder_dismount') break
        }
        expect(entity.stateMachine.currentState).toBe('ladder_dismount')
        expect(entity.state.interaction.ladder?.exitEnd).toBe('bottom')

        for (let i = 0; i < Math.ceil(LADDER_DISMOUNT_DURATION / DT) + 2; i++) {
            entity.stateMachine.update(DT, entity)
        }
        expect(getGravityScale()).toBe(1)
        expect(pos.x).toBeCloseTo(1.0, 2)
        expect(entity.state.interaction.ladder).toBeUndefined()

        /* 死亡打断测试 */
        entity.state.interaction.ladder = makeClimb('bottom', 0)
        entity.stateMachine.update(DT, entity)
        expect(entity.stateMachine.currentState).toBe('ladder_mount')
        expect(getGravityScale()).toBe(0)
        entity.state.combat.health = 0
        entity.stateMachine.update(DT, entity)
        expect(entity.stateMachine.currentState).toBe('dying')
        expect(getGravityScale()).toBe(1)
        expect(entity.state.interaction.ladder).toBeUndefined()
    })
})
