import {createTestCharacterState} from '../state/test_state.ts'
import {describe, it, expect} from 'vitest'
import type RAPIER from '@dimforge/rapier3d-compat'
import {FALL_SPEED_LIMIT, ROLL_BASE_SPEED} from './constants.ts'
import {createCharacterStateMachine} from './machine.ts'
import {isAirborneAttackState} from './states/air_attacking.ts'
import {CHARACTER_STATES, type CharacterStateMachine} from './types.ts'
import {createWeaponRuntime, type WeaponRuntime} from '../weapon/weapon_runtime.ts'
import {createCombatComponent} from '../combat/types.ts'
import {ROLL_COOLDOWN} from '../combat/roll_skill.ts'
import {createTestWeaponRuntime, TEST_WEAPON_CHARGE_HOLD} from '../../test_fixtures/test_weapon.ts'
import {FLINCH_IMMUNITY_DURATION, phaseDurationOf, resolvePhases} from '../combat/attack_phases.ts'
import {INTERACTION_DURATION} from '../interaction/types.ts'
import type {CharacterEntity} from '../types.ts'

const DT = 1 / 60

/** 状态机路径用到的 mock body 子集（真实 Rapier RigidBody 的最小替身，速度/位置按值联动） */
type MockBody = {
    linvel: () => {x: number; y: number; z: number}
    setLinvel: (v: {x: number; y: number; z: number}, wake?: boolean) => void
    translation: () => {x: number; y: number; z: number}
    resetForces: () => void
    addForce: () => void
    mass: () => number
    wakeUp: () => void
    setGravityScale: (scale: number, wake?: boolean) => void
    gravityScale: () => number
    handle: number
}

/** 构造可驱动状态机的完整 CharacterEntity mock（真实 entity body mock + stateMachine）。
 *  body 是集中窄化一次的最小替身，避免测试体散落类型转换；combat 走生产工厂，只注入武器运行时 */
const makeMock = (runtime: WeaponRuntime = createWeaponRuntime('long_sword')): CharacterEntity => {
    const state = {velocityX: 0, velocityY: 0, velocityZ: 0, posX: 0, posY: 0, posZ: 0, gravityScale: 1}

    const mockBody: MockBody = {
        linvel: (): {x: number; y: number; z: number} => ({x: state.velocityX, y: state.velocityY, z: state.velocityZ}),
        setLinvel: ({x, y, z}: {x: number; y: number; z: number}): void => {
            state.velocityX = x
            state.velocityY = y
            state.velocityZ = z
        },
        translation: (): {x: number; y: number; z: number} => ({x: state.posX, y: state.posY, z: state.posZ}),
        resetForces: (): void => {},
        addForce: (): void => {},
        mass: (): number => 1,
        wakeUp: (): void => {},
        setGravityScale: (scale: number): void => { state.gravityScale = scale },
        gravityScale: (): number => state.gravityScale,
        handle: 1,
    }

    const combat = createCombatComponent(runtime, 0, () => true, {tendencyId: 'hostileExceptSelf'}, 15)
    const characterState = createTestCharacterState({
        id: 1,
        config: {speed: 6, jumpHeight: 2, scale: 1},
        combat,
        bodyState: {attackModule: runtime.attackModule},
    })
    characterState.physics.isOnGround = true
    return {
        state: characterState,
        mesh: null!, wireframe: undefined,
        appearanceGroup: {rotation: {y: 0}} as unknown as CharacterEntity['appearanceGroup'],
        body: mockBody as unknown as CharacterEntity['body'],
        mainCollider: undefined as unknown as RAPIER.Collider,
        colliders: [],
        stateMachine: createCharacterStateMachine(),
    }
}

/** 测试武器夹具：轻击起手候选为 蓄力段（长按守卫）+ 点按兜底段，覆盖连段守卫全部分支 */
const makeTest = (): CharacterEntity => makeMock(createTestWeaponRuntime())

/** mock body 视野（速度读写断言用） */
const getMockBody = (e: CharacterEntity): MockBody => e.body as unknown as MockBody

const run = (sm: CharacterStateMachine, e: CharacterEntity, frames: number): void => {
    for (let i = 0; i < frames; i++) sm.update(DT, e)
}

describe('连段守卫（test_weapon 蓄力/方向组合键）', () => {
    // 长剑有独立的段长倍率，蓄力释放应衔接当前武器实际前摇。
    const heavy = createWeaponRuntime('long_sword').attacks.segments['long_sword_one_handed_heavy_1']!
    const windup = phaseDurationOf(resolvePhases(heavy.phases)[0]!, heavy.duration, heavy.recovery)

    it('轻击键点按（hold=0）起手 = 点按兜底段（蓄力守卫未通过 → 兜底）', () => {
        const e = makeTest()
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_tap')
    })

    it('轻击键长按 >= 阈值起手 = 蓄力段（守卫变体优先）', () => {
        const e = makeTest()
        e.stateMachine.setInput(0, 0, false, true, false, 'light', TEST_WEAPON_CHARGE_HOLD)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_charge')
    })

    it('重击键起手 = 重链起手段（键组映射）', () => {
        const e = makeTest()
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_heavy_1')
    })

    it('重击蓄力：按下冻结在重击起手并累积蓄力，松开后挂蓄力冷却（短按无冷却）', () => {
        const weapon = createWeaponRuntime('long_sword')

        /* 短按：普通重击一段、无蓄力、无冷却 */
        const tapped = makeMock(weapon)
        tapped.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0)
        tapped.stateMachine.update(DT, tapped)
        expect(tapped.state.combat.activeSegment?.id).toBe('long_sword_one_handed_heavy_1')
        expect(tapped.state.combat.attackHolding).toBe(false)
        expect(tapped.state.combat.attackCharge).toBe(0)
        expect(tapped.state.combat.segmentCooldowns.has('long_sword_one_handed_heavy_1')).toBe(false)

        /* 按住：冻结在重击 windup（抬手）起始帧并累积蓄力 */
        const e = makeMock(weapon)
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_heavy_1')
        /* 第二帧进入 attacking handler：冻结（attackHolding）并开始累积 */
        e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.attackHolding).toBe(true)
        const frozenTimer = e.state.combat.attackTimer
        for (let i = 0; i < 59; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.combat.attackHolding).toBe(true)
        expect(e.state.combat.attackTimer).toBeCloseTo(frozenTimer, 5)
        expect(e.state.combat.attackCharge).toBeGreaterThan(0.8)

        /* 松开：退出保持、挂蓄力冷却；段从已蓄力的抬手进度继续，而不是回到 READY 重播 */
        const chargeAtRelease = e.state.combat.attackCharge
        e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, false)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.attackHolding).toBe(false)
        expect(e.state.combat.segmentCooldowns.get('long_sword_one_handed_heavy_1')).toBeGreaterThan(0)
        expect(e.state.combat.phaseIndex).toBe(0)
        expect(e.state.combat.attackTimer).toBeCloseTo(chargeAtRelease * windup, 6)
    })

    it('蓄力释放即结束蓄力：再次按住不再续蓄、不再冻结（chargeCommitted）', () => {
        const e = makeMock(createWeaponRuntime('long_sword'))
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        /* 按住 20 帧蓄力后松开 */
        for (let i = 0; i < 20; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
            e.stateMachine.update(DT, e)
        }
        const chargeAtRelease = e.state.combat.attackCharge
        expect(chargeAtRelease).toBeGreaterThan(0.25)
        e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, false)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.chargeCommitted).toBe(true)
        expect(e.state.combat.attackTimer).toBeCloseTo(chargeAtRelease * windup, 6)

        /* 再次按住：不再冻结、蓄力值不变（不会「一段一段增长」），时间线照常推进 */
        const timerAfterRelease = e.state.combat.attackTimer
        for (let i = 0; i < 20; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.combat.attackHolding).toBe(false)
        expect(e.state.combat.attackCharge).toBeCloseTo(chargeAtRelease, 6)
        expect(e.state.combat.attackTimer).toBeGreaterThan(timerAfterRelease)
    })

    it('近战重击蓄力时长下限 = 抬手段（2:1:2.5 中的「2」）：配置更短也完整播完前摇', () => {
        const weapon = createWeaponRuntime('long_sword', {charge: {maxChargeTime: 0.2}})
        expect(weapon.attacks.segments['long_sword_one_handed_heavy_1']!.chargeFullTime).toBeCloseTo(windup, 6)

        const e = makeMock(weapon)
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        /* 按住 12 帧（0.2s，配置的满蓄力时长）后松开：未满蓄力，剩余前摇继续播完 */
        for (let i = 0; i < 12; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.combat.attackCharge).toBeGreaterThan(0)
        expect(e.state.combat.attackCharge).toBeLessThan(1)
        e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, false)
        let strikeFrame = -1
        for (let i = 0; i < 120 && strikeFrame < 0; i++) {
            e.stateMachine.update(DT, e)
            if (e.state.combat.phaseIndex === 1) strikeFrame = i
        }
        expect(strikeFrame).toBeGreaterThanOrEqual(0)
        /* 按 → 挥斩总时长不低于前摇（下限），即没有把前摇整段跳过 */
        expect((12 + strikeFrame) * DT).toBeGreaterThanOrEqual(windup - 1e-6)
    })

    it('起手段全冷却时不进入 attacking', () => {
        const e = makeTest()
        e.state.combat.segmentCooldowns.set('test_weapon_charge', 1)
        e.state.combat.segmentCooldowns.set('test_weapon_tap', 1)
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('idle')
    })

    it('段末缓冲：同键组 + 有移动输入 → 方向变体段', () => {
        const e = makeTest()
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_tap')
        /* 按住攻击键并带方向：缓冲逐帧解析为突刺段（hasMoveInput 通过） */
        e.stateMachine.setInput(1, 0, false, true, false, 'light', 0)
        run(e.stateMachine, e, 30)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_thrust')
    })

    it('段末缓冲：同键组 + 无移动输入 → 兜底轻 2 段', () => {
        const e = makeTest()
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        run(e.stateMachine, e, 30)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_light_2')
    })

    it('蓄力段无链：播完无缓冲回 idle', () => {
        const e = makeTest()
        e.stateMachine.setInput(0, 0, false, true, false, 'light', TEST_WEAPON_CHARGE_HOLD)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_charge')
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0)
        run(e.stateMachine, e, 60)
        expect(e.stateMachine.currentState).toBe('idle')
    })

    it('蓄力段触发即挂冷却，点按兜底段不受影响', () => {
        const e = makeTest()
        e.stateMachine.setInput(0, 0, false, true, false, 'light', TEST_WEAPON_CHARGE_HOLD)
        e.stateMachine.update(DT, e)
        /* 触发即挂该段冷却（单测无主循环递减，冷却值保持满值） */
        const charge = e.state.combat.attacks.segments['test_weapon_charge']
        expect(e.state.combat.segmentCooldowns.get('test_weapon_charge')).toBe(charge.cooldown)
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0)
        run(e.stateMachine, e, 60)
        expect(e.stateMachine.currentState).toBe('idle')
        expect(e.state.combat.segmentCooldowns.get('test_weapon_charge') ?? 0).toBeGreaterThan(0)
        /* 点按仍可起手（兜底段冷却独立） */
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('test_weapon_tap')
    })
})

describe('平地移动', () => {
    it('平地（ny=1）行走不切 falling', () => {
        const e = makeMock()
        e.stateMachine.setInput(1, 0, false, false)
        run(e.stateMachine, e, 60)
        expect(e.stateMachine.currentState).toBe('walking')
    })

    it('装备移速乘数：walking 速度 = 基础移速 × 乘数', () => {
        const e = makeMock()
        e.state.combat.moveSpeedMultiplier = 0.5
        e.stateMachine.setInput(1, 0, false, false)
        run(e.stateMachine, e, 2)
        expect(e.stateMachine.currentState).toBe('walking')
        expect(getMockBody(e).linvel().x).toBeCloseTo(3, 5)
    })
})

describe('斜坡 falling 判定', () => {
    const enterSteepSlope = (e: CharacterEntity): void => {
        e.stateMachine.setInput(1, 0, false, false)
        run(e.stateMachine, e, 9)
        expect(e.stateMachine.currentState).toBe('walking')
        e.state.physics.groundNormal = {x: 0, y: 0.04, z: 0.999}
        /* airborneTime 累积 0.15s 后进入 falling */
        run(e.stateMachine, e, 9)
        expect(e.stateMachine.currentState).toBe('falling')
    }

    it('陡坡（ny=0.04）持续悬空后进入 falling', () => {
        const e = makeMock()
        enterSteepSlope(e)
        expect(e.stateMachine.currentState).toBe('falling')
    })

    it('接触法线噪声（ny 逐帧 0.6↔0.4）不抖动', () => {
        const e = makeMock()
        e.stateMachine.setInput(1, 0, false, false)
        run(e.stateMachine, e, 9)
        let prev = e.stateMachine.currentState
        let flips = 0
        for (let i = 0; i < 120; i++) {
            e.state.physics.groundNormal = i % 2 === 0 ? {x: 0, y: 0.6, z: 0.8} : {x: 0, y: 0.04, z: 0.999}
            e.stateMachine.update(DT, e)
            if (e.stateMachine.currentState !== prev) {
                flips++
                prev = e.stateMachine.currentState
            }
        }
        expect(flips).toBeLessThanOrEqual(1)
    })

    it('falling 中坡变缓（ny=0.2 > 0.08）持续 0.15s 后恢复 walking', () => {
        const e = makeMock()
        enterSteepSlope(e)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('falling')

        e.state.physics.groundNormal = {x: 0, y: 0.2, z: 0.98}
        run(e.stateMachine, e, 5)
        expect(e.stateMachine.currentState).toBe('falling')
        /* 浮点累计在 0.1s 边界可能差一帧，循环等待恢复 */
        for (let i = 0; i < 10 && e.stateMachine.currentState === 'falling'; i++) {
            e.stateMachine.update(DT, e)
        }
        expect(e.stateMachine.currentState).toBe('walking')
    })
})

describe('falling 行为', () => {
    const enterFalling = (e: CharacterEntity): void => {
        e.stateMachine.setInput(1, 0, false, false)
        run(e.stateMachine, e, 9)
        e.state.physics.groundNormal = {x: 0, y: 0.04, z: 0.999}
        run(e.stateMachine, e, 9)
        expect(e.stateMachine.currentState).toBe('falling')
        /* 进入后置于 falling 滑动投影区（ny > FALL_SLIDE_MIN_NY） */
        e.state.physics.groundNormal = {x: 0, y: 0.4, z: 0.9165}
    }

    it('有支撑时沿坡面滑动（v·n = 0）', () => {
        const e = makeMock()
        enterFalling(e)
        e.state.physics.isOnGround = true
        const b = getMockBody(e)
        b.setLinvel({x: 5, y: -3, z: 0})
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        const v = b.linvel()
        const n = e.state.physics.groundNormal
        const dot = v.x * n.x + v.y * n.y + v.z * n.z
        expect(Math.abs(dot)).toBeLessThan(0.001)
    })

    it('下落限速独立于步行速度且保留水平惯性', () => {
        const e = makeMock()
        enterFalling(e)
        e.state.physics.isOnGround = false
        const b = getMockBody(e)
        b.setLinvel({x: 15, y: -2 * FALL_SPEED_LIMIT, z: 0})
        e.stateMachine.update(DT, e)
        const v = b.linvel()
        expect(v.y).toBe(-FALL_SPEED_LIMIT)
        expect(v.x).toBeGreaterThan(e.state.config.speed)
    })

    it('贴墙接触（ny ≤ FALL_SLIDE_MIN_NY）不投影，保留下落速度', () => {
        const e = makeMock()
        enterFalling(e)
        e.state.physics.isOnGround = true
        e.state.physics.groundNormal = {x: 0, y: 0.15, z: 0.9887}
        const b = getMockBody(e)
        b.setLinvel({x: 0, y: -3, z: 0})
        e.stateMachine.update(DT, e)
        expect(b.linvel().y).toBeCloseTo(-3, 5)
    })

    it('陡坡接触（ny > FALL_SLIDE_MIN_NY）投影滑动 v·n = 0', () => {
        const e = makeMock()
        enterFalling(e)
        e.state.physics.isOnGround = true
        e.state.physics.groundNormal = {x: 0, y: 0.4, z: 0.9165}
        const b = getMockBody(e)
        b.setLinvel({x: 5, y: -3, z: 0})
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        const v = b.linvel()
        const n = e.state.physics.groundNormal
        const dot = v.x * n.x + v.y * n.y + v.z * n.z
        expect(Math.abs(dot)).toBeLessThan(0.001)
    })
})

describe('原地站定开火', () => {
    it('walking 中移动清零并按攻击键，直接进入 attacking（不再先转 idle）', () => {
        const e = makeMock()
        e.stateMachine.setInput(1, 0, false, false, false, undefined, 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('walking')

        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
    })
})

describe('攻击/翻滚在陡坡结束', () => {
    it('attacking 在陡坡（ny=0.4）攻击结束进入 falling', () => {
        const e = makeMock()
        e.state.physics.isOnGround = true
        e.state.physics.groundNormal = {x: 0, y: 0.04, z: 0.999}
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        /* 松开攻击键：无缓冲，当前段播完后收招 */
        e.stateMachine.setInput(1, 0, false, false, false, undefined, 0)
        run(e.stateMachine, e, 70)
        expect(e.stateMachine.currentState).toBe('falling')
    })

    it('attacking 在平地攻击结束进入 walking', () => {
        const e = makeMock()
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        e.stateMachine.setInput(1, 0, false, false, false, undefined, 0)
        run(e.stateMachine, e, 70)
        expect(e.stateMachine.currentState).toBe('walking')
    })

    it('rolling 在陡坡（ny=0.4）翻滚结束进入 falling', () => {
        const e = makeMock()
        e.state.physics.isOnGround = true
        e.state.physics.groundNormal = {x: 0, y: 0.04, z: 0.999}
        e.stateMachine.setInput(1, 0, false, false, true)
        e.stateMachine.update(DT, e)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('rolling')
        /* 翻滚时长 0.6s → 36 帧，留余量 */
        run(e.stateMachine, e, 40)
        expect(e.stateMachine.currentState).toBe('falling')
    })

    it('平地翻滚使用独立速度并保留装备移速修正', () => {
        const e = makeMock()
        e.state.combat.moveSpeedMultiplier = 0.75
        e.stateMachine.setInput(1, 0, false, false, true)
        run(e.stateMachine, e, 3)
        expect(e.stateMachine.currentState).toBe('rolling')
        const {x, z} = e.body.linvel()
        expect(Math.hypot(x, z)).toBeCloseTo(ROLL_BASE_SPEED * e.state.combat.moveSpeedMultiplier)
    })

    it('rolling 在平地翻滚结束进入 walking，起手即挂翻滚冷却', () => {
        const e = makeMock()
        e.stateMachine.setInput(1, 0, false, false, true)
        e.stateMachine.update(DT, e)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('rolling')
        expect(e.state.combat.rollSkill.cooldownTimer).toBe(ROLL_COOLDOWN)
        run(e.stateMachine, e, 40)
        expect(e.stateMachine.currentState).toBe('walking')
    })
})

describe('斜坡防滑', () => {
    it('idle 在可站立斜坡上逐帧清零物理灌入的速度', () => {
        const e = makeMock()
        e.state.physics.isOnGround = true
        e.state.physics.groundNormal = {x: 0, y: 0.6, z: 0.8}
        e.stateMachine.setInput(0, 0, false, false)
        const b = getMockBody(e)
        for (let i = 0; i < 60; i++) {
            /* 模拟物理引擎每帧沿坡灌入的重力速度 */
            b.setLinvel({x: 0.1, y: -0.05, z: 0})
            e.stateMachine.update(DT, e)
            expect(e.stateMachine.currentState).toBe('idle')
            const v = b.linvel()
            expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(0, 6)
        }
    })

    it('attacking 在可站立斜坡上逐帧清零物理灌入的速度', () => {
        const e = makeMock()
        e.state.physics.isOnGround = true
        e.state.physics.groundNormal = {x: 0, y: 0.6, z: 0.8}
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        /* 松开攻击键避免缓冲连段，仅验证段内速度清零 */
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0)
        const b = getMockBody(e)
        for (let i = 0; i < 12; i++) {
            b.setLinvel({x: 0.1, y: -0.05, z: 0})
            e.stateMachine.update(DT, e)
            const v = b.linvel()
            expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(0, 6)
        }
    })

    it('idle 无支撑时保留阻尼衰减（不误清速度）', () => {
        const e = makeMock()
        e.state.physics.isOnGround = false
        const b = getMockBody(e)
        b.setLinvel({x: 3, y: 0, z: 0})
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('idle')
        expect(b.linvel().x).toBeCloseTo(3 * 0.85, 5)
        expect(b.linvel().y).toBe(0)
    })
})

describe('跳跃', () => {
    it('跳跃顶点（vy ≤ 0）进入 falling', () => {
        const e = makeMock()
        e.stateMachine.setInput(0, 0, true, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('jumping')
        const b = getMockBody(e)
        b.setLinvel({x: 0, y: -1, z: 0})
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('falling')
    })

    it('上升段（vy > 0）即使脱离支撑也保持 jumping，不提前 falling', () => {
        const e = makeMock()
        e.stateMachine.setInput(0, 0, true, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('jumping')
        /* 模拟脱离支撑（coyote 过期）但仍在上升段 */
        e.state.physics.isOnGround = false
        e.state.physics.groundNormal = {x: 0, y: 1, z: 0}
        const b = getMockBody(e)
        for (let i = 0; i < 30; i++) {
            const v = b.linvel()
            b.setLinvel({x: v.x, y: v.y - 9.82 * DT, z: v.z})
            e.stateMachine.update(DT, e)
            expect(b.linvel().y).toBeGreaterThan(0)
            expect(e.stateMachine.currentState).toBe('jumping')
        }
        /* 越过顶点后进入 falling */
        for (let i = 0; i < 60; i++) {
            const v = b.linvel()
            b.setLinvel({x: v.x, y: v.y - 9.82 * DT, z: v.z})
            e.stateMachine.update(DT, e)
            if (e.stateMachine.currentState !== 'jumping') break
        }
        expect(e.stateMachine.currentState).toBe('falling')
    })
})

describe('输入缓冲连段（轻/重双链）', () => {
    const enterAttacking = (e: CharacterEntity, attackKey: 'light' | 'heavy' = 'light'): void => {
        e.stateMachine.setInput(0, 0, false, true, false, attackKey, 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
    }

    /** 逐帧跑到 activeSegment 为指定段（限帧防死循环） */
    const runUntilSegment = (e: CharacterEntity, segmentId: string, maxFrames = 90): void => {
        for (let i = 0; i < maxFrames && e.state.combat.activeSegment?.id !== segmentId; i++) {
            e.stateMachine.update(DT, e)
        }
    }

    /** 以实际阶段为界，避免把输入窗口绑定到某一档攻速的固定帧。 */
    const holdUntilStrike = (e: CharacterEntity): void => {
        for (let i = 0; i < 90 && e.state.combat.phaseIndex === 0; i++) {
            e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.combat.phaseIndex).toBe(1)
    }

    it('段末才推进：段中不推进（即使缓冲存在）', () => {
        const e = makeMock()
        enterAttacking(e)
        holdUntilStrike(e)
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_light_1')
        /* 段末推进到轻 2（链中下一段），不出 attacking 状态 */
        runUntilSegment(e, 'long_sword_one_handed_light_2')
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_light_2')
        expect(e.stateMachine.currentState).toBe('attacking')
        /* 推进时计时器重置 */
        expect(e.state.combat.attackTimer).toBeLessThan(0.1)
    })

    it('缓冲缺失则当前段完整播完后收招', () => {
        const e = makeMock()
        enterAttacking(e)
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0)
        run(e.stateMachine, e, 70)
        expect(e.stateMachine.currentState).toBe('idle')
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_light_1')
    })

    it('轻链无限循环：按住轻击 轻1→轻2→轻1', () => {
        const e = makeMock()
        enterAttacking(e)
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        runUntilSegment(e, 'long_sword_one_handed_light_2')
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_light_2')
        runUntilSegment(e, 'long_sword_one_handed_light_1')
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_light_1')
        expect(e.stateMachine.currentState).toBe('attacking')
    })

    it('普通攻击无冷却：起手段/链中段冷却恒 0，链推进不受阻塞', () => {
        const e = makeMock()
        enterAttacking(e)
        /* 普通攻击 cooldown = 0：触发时不挂冷却 */
        expect(e.state.combat.segmentCooldowns.size).toBe(0)
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        runUntilSegment(e, 'long_sword_one_handed_light_2')
        runUntilSegment(e, 'long_sword_one_handed_light_1')
        /* 循环链回到轻 1：全程无冷却阻塞；轻 2（链中段）同样恒 0 */
        expect(e.state.combat.segmentCooldowns.size).toBe(0)
    })

    it('预输入只在后摇窗口接受：抬手 / 挥斩阶段的按键一律忽略', () => {
        const e = makeMock()
        enterAttacking(e)
        holdUntilStrike(e)
        expect(e.state.combat.bufferedSegment).toBeUndefined()
        /* 挥斩期间保持输入，仍不能提前写入缓冲。 */
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.bufferedSegment).toBeUndefined()
        /* 进入后摇（末阶段）后按住：才写入缓冲，段末推进到轻 2 */
        runUntilSegment(e, 'long_sword_one_handed_light_2')
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_light_2')
        expect(e.stateMachine.currentState).toBe('attacking')
    })

    it('中途按重击键：段末切到重链起手段', () => {
        const e = makeMock()
        enterAttacking(e)
        /* 轻 1 段中改按重击键 */
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0)
        runUntilSegment(e, 'long_sword_one_handed_heavy_1')
        expect(e.state.combat.activeSegment?.id).toBe('long_sword_one_handed_heavy_1')
        expect(e.stateMachine.currentState).toBe('attacking')
    })
})

describe('受击硬直与保护窗口', () => {
    const enterAttacking = (e: CharacterEntity): void => {
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
    }

    it('巨剑保留冲刺速度，在横斩发力时沿实际面朝方向补步一次', () => {
        const e = makeMock(createWeaponRuntime('heavy_sword'))
        const body = getMockBody(e)
        body.setLinvel({x: 8, y: 0, z: 0})
        e.state.animation.params.facingYaw = Math.PI / 2
        enterAttacking(e)
        e.stateMachine.setInput(0, 0, false, false)
        e.stateMachine.update(DT, e)
        expect(body.linvel().x).toBeGreaterThan(7)
        let previous = body.linvel().x
        let pushes = 0
        for (let i = 0; i < 40; i++) {
            e.stateMachine.update(DT, e)
            if (body.linvel().x > previous + 1) pushes++
            previous = body.linvel().x
        }
        expect(pushes).toBe(1)
        expect(body.linvel().z).toBeCloseTo(0)
    })

    it('单手剑后退挥砍，只有前摇及后摇末段能翻滚取消', () => {
        const windows = [
            ['windup', 0.5, true],
            ['strike', 0.5, false],
            ['recovery', 0.2, false],
            ['recovery', 0.8, true],
        ] as const
        for (const [name, fraction, allowed] of windows) {
            const e = makeMock()
            enterAttacking(e)
            e.stateMachine.setInput(0, -1, false, false)
            const combat = e.state.combat
            const segment = combat.activeSegment!
            const phases = resolvePhases(segment.phases)
            const inWindow = () => {
                const phase = phases[combat.phaseIndex]
                return phase?.name === name &&
                    combat.phaseTimer >= fraction * phaseDurationOf(phase, segment.duration, segment.recovery)
            }
            for (let i = 0; i < 180; i++) {
                e.stateMachine.update(DT, e)
                if (inWindow()) break
            }
            expect(inWindow()).toBe(true)
            expect(getMockBody(e).linvel().z).toBeLessThan(-1)
            e.stateMachine.setInput(0, -1, false, false, true)
            e.stateMachine.update(DT, e)
            expect(e.stateMachine.currentState).toBe(allowed ? 'rolling' : 'attacking')
        }
    })

    it('单手剑起手按响应率向阶段目标速度推进', () => {
        const e = makeMock()
        enterAttacking(e)
        /* 按住攻击同时推移动方向（镜像 AI attack 状态的 setInput(adx, adz, true)）；
         * 轻击阶段倍率 0.3，单手剑步法系数 2，响应率 12。 */
        e.stateMachine.setInput(1, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        const b = getMockBody(e)
        expect(b.linvel().x).toBeCloseTo(6 * 0.3 * 2 * (1 - Math.exp(-12 * DT)), 5)
        expect(e.stateMachine.currentState).toBe('attacking')
    })

    it('重击蓄力保持期间移速改用 chargeMoveSpeedMultiplier（0.5，而非 strike 的 0.3）', () => {
        const e = makeMock(createWeaponRuntime('long_sword'))
        /* 按住重击键进入 attacking，第二帧进入保持（attackHolding = true）并推移动方向 */
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        e.stateMachine.setInput(1, 0, false, false, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.attackHolding).toBe(true)
        const b = getMockBody(e)
        expect(b.linvel().x).toBeCloseTo(6 * 0.5 * 2 * (1 - Math.exp(-12 * DT)), 5)
    })

    it('按住蓄力期间不回复体力，松开后恢复延迟递减与回复', () => {
        const e = makeMock(createWeaponRuntime('long_sword'))
        e.state.stamina.current = 50
        e.state.stamina.regenDelayTimer = 0
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.attackHolding).toBe(true)
        const heldStamina = e.state.stamina.current
        const heldDelay = e.state.stamina.regenDelayTimer
        for (let i = 0; i < 60; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.stamina.current).toBe(heldStamina)
        expect(e.state.stamina.regenDelayTimer).toBe(heldDelay)
        e.state.stamina.regenDelayTimer = 0
        e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, false)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.attackHolding).toBe(false)
        e.stateMachine.update(DT, e)
        expect(e.state.stamina.current).toBeGreaterThan(heldStamina)
    })

    it('不蓄力的重击按普通出手倍率推进', () => {
        const e = makeMock(createWeaponRuntime('long_sword'))
        /* 第一帧进入 attacking（dx=0），第二帧推移动方向：不蓄力使用普通出手倍率 */
        e.stateMachine.setInput(0, 0, false, true, false, 'heavy', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        e.stateMachine.setInput(1, 0, false, false, false, 'heavy', 0)
        e.stateMachine.update(DT, e)
        expect(e.state.combat.attackHolding).toBe(false)
        const b = getMockBody(e)
        expect(b.linvel().x).toBeCloseTo(6 * 0.3 * 2 * (1 - Math.exp(-12 * DT)), 5)
    })

    it('攻击中被击中（pendingFlinch）立即进入 flinching 并中断攻击', () => {
        const e = makeMock()
        enterAttacking(e)
        /* 持续按住攻击：若无硬直中断会走缓冲连段，验证硬直优先级更高 */
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.state.combat.pendingFlinch = true
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('flinching')
        expect(e.state.combat.attackActive).toBe(false)
        expect(e.state.combat.bufferedSegment).toBeUndefined()
        expect(e.state.combat.pendingFlinch).toBe(false)
    })

    it('硬直播完退回 idle，退出时挂 FLINCH_IMMUNITY_DURATION 保护窗口', () => {
        const e = makeMock()
        enterAttacking(e)
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0)
        e.state.combat.pendingFlinch = true
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('flinching')
        /* FLINCH_DURATION = 0.1s，逐帧跑到退出（限帧防死循环） */
        for (let i = 0; i < 30 && e.stateMachine.currentState === 'flinching'; i++) {
            e.stateMachine.update(DT, e)
        }
        expect(e.stateMachine.currentState).toBe('idle')
        /* 退出时挂免硬直窗口（状态机不递减，由 world 主循环递减），防无限连段锁死 */
        expect(e.state.combat.flinchImmunityTimer).toBeCloseTo(FLINCH_IMMUNITY_DURATION)
    })
})

describe('远程蓄力（按住冻结 + 累积 + 松开推进）', () => {
    /** 逐帧驱动按住状态：attack 脉冲仅首帧由调用方给出，attackHeld 持续传入 */
    const hold = (e: CharacterEntity, frames: number, held = true): void => {
        for (let i = 0; i < frames; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, 'light', 0, held)
            e.stateMachine.update(DT, e)
        }
    }

    it('按住攻击键：冻结在 chargeable 阶段起始帧并累积蓄力', () => {
        const e = makeMock(createWeaponRuntime('longbow'))
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('attacking')
        expect(e.state.combat.activeSegment?.id).toBe('longbow_shot')

        /* 推进到 aim 阶段（draw 0.12s）后应冻结 */
        hold(e, 12)
        expect(e.state.combat.attackHolding).toBe(true)
        const frozenTimer = e.state.combat.attackTimer
        const frozenPhase = e.state.combat.phaseIndex

        /* 继续按住 30 帧：时间线不变，蓄力持续增长 */
        hold(e, 30)
        expect(e.state.combat.attackHolding).toBe(true)
        expect(e.state.combat.attackTimer).toBeCloseTo(frozenTimer, 5)
        expect(e.state.combat.phaseIndex).toBe(frozenPhase)
        expect(e.state.combat.attackCharge).toBeGreaterThan(0.5)
    })

    it('松开攻击键：退出保持并恢复推进；蓄力保留', () => {
        const e = makeMock(createWeaponRuntime('longbow'))
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0, true)
        e.stateMachine.update(DT, e)
        hold(e, 40)
        const charge = e.state.combat.attackCharge
        expect(charge).toBeGreaterThan(0.5)

        hold(e, 40, false)
        expect(e.state.combat.attackHolding).toBe(false)
        expect(e.state.combat.attackCharge).toBeCloseTo(charge, 5)
        expect(e.state.combat.phaseIndex).toBeGreaterThanOrEqual(1)
    })

    it('AI（attackHeld 恒 false）：不冻结、不蓄力', () => {
        const e = makeMock(createWeaponRuntime('longbow'))
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0, false)
        e.stateMachine.update(DT, e)
        hold(e, 20, false)
        expect(e.state.combat.attackHolding).toBe(false)
        expect(e.state.combat.attackCharge).toBe(0)
    })
})

describe('交互状态（interacting）', () => {
    it('交互脉冲 + 目标活跃时进入 interacting，动作时长后回到 idle', () => {
        const e = makeMock()
        e.state.interaction.active = true
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0, false, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('interacting')
        /* 逐帧推进直到超过 INTERACTION_DURATION（限帧防死循环） */
        for (let i = 0; i < Math.ceil(INTERACTION_DURATION / DT) + 4 && e.stateMachine.currentState === 'interacting'; i++) {
            e.stateMachine.update(DT, e)
        }
        expect(e.stateMachine.currentState).toBe('idle')
    })

    it('无交互目标时交互键不进入 interacting', () => {
        const e = makeMock()
        e.state.interaction.active = false
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0, false, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('idle')
    })
})

describe('空中攻击（air_attacking）', () => {
    /** 进入跳跃（idle → jumping，enter 会给出向上初速），随后离地模拟上升段 */
    const jumpOff = (e: CharacterEntity): void => {
        e.stateMachine.setInput(0, 0, true, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('jumping')
        e.state.physics.isOnGround = false
    }
    const pressAttack = (e: CharacterEntity, key: 'light' | 'heavy' = 'light'): void => {
        e.stateMachine.setInput(0, 0, false, true, false, key, 0)
        e.stateMachine.update(DT, e)
    }

    it.each(['light', 'heavy'] as const)('跳跃中按 %s 走武器空中攻击链', key => {
        const e = makeMock(createWeaponRuntime('long_sword'))
        jumpOff(e)
        pressAttack(e, key)
        expect(e.stateMachine.currentState).toBe('air_attacking')
        expect(e.state.combat.activeSegment?.id).toBe(e.state.combat.attacks.chains.air.steps[0])
        expect(e.state.combat.attackActive).toBe(true)
    })

    it('空中段播完仍悬空 → falling；落地 → idle', () => {
        const e = makeMock(createWeaponRuntime('long_sword'))
        jumpOff(e)
        pressAttack(e)
        e.stateMachine.setInput(0, 0, false, false)
        for (let i = 0; i < 70 && e.stateMachine.currentState === 'air_attacking'; i++) {
            e.stateMachine.update(DT, e)
        }
        expect(e.stateMachine.currentState).toBe('falling')
        /* 落地并等待 groundedTime 越过防抖阈值后回到 idle */
        e.state.physics.isOnGround = true
        e.state.physics.groundNormal = {x: 0, y: 1, z: 0}
        for (let i = 0; i < 40 && e.stateMachine.currentState !== 'idle'; i++) {
            e.stateMachine.setInput(0, 0, false, false)
            e.stateMachine.update(DT, e)
        }
        expect(e.stateMachine.currentState).toBe('idle')
    })

    it('空中连段：巨剑双手 air_1 进入后摇区间再按攻击 → air_2', () => {
        const e = makeMock(createWeaponRuntime('heavy_sword', {}, 'two_handed'))
        jumpOff(e)
        pressAttack(e)
        expect(e.state.combat.activeSegment?.id).toBe('heavy_sword_two_handed_air_1')
        /* 动作阶段（抬手/挥斩）不接预输入：推进到后摇（末阶段）后再按攻击键 */
        for (let i = 0; i < 70 && e.state.combat.phaseIndex < 2; i++) {
            e.stateMachine.setInput(0, 0, false, false)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.combat.phaseIndex).toBe(2)
        pressAttack(e)
        expect(e.state.combat.bufferedSegment?.id).toBe('heavy_sword_two_handed_air_2')
        for (let i = 0; i < 70 && e.state.combat.activeSegment?.id !== 'heavy_sword_two_handed_air_2'; i++) {
            e.stateMachine.setInput(0, 0, false, false)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.combat.activeSegment?.id).toBe('heavy_sword_two_handed_air_2')
    })

    it('战锤跳跃攻击砸地：段内冲击（impulses@0.5s）施加向下冲量，起手不下坠', () => {
        const e = makeMock(createWeaponRuntime('war_hammer'))
        jumpOff(e)
        pressAttack(e)
        expect(e.stateMachine.currentState).toBe('air_attacking')
        expect(e.state.combat.activeSegment?.key).toBe('air')
        const impulse = e.state.combat.activeSegment?.impulses?.[0]
        expect(impulse?.at).toBeGreaterThan(0)
        const jumpVy = getMockBody(e).linvel().y
        /* 起手瞬间不施加（段内 0.5s 才到打击帧） */
        expect(e.state.combat.impulsesFired).toBe(0)
        expect(jumpVy).toBeGreaterThan(0)

        let frames = 0
        while (e.state.combat.impulsesFired === 0 && frames < 90) {
            e.stateMachine.update(DT, e)
            frames += 1
        }
        /* 施加帧 ≈ 段内 0.5s（30 帧） */
        expect(e.state.combat.impulsesFired).toBe(1)
        expect(frames).toBeGreaterThanOrEqual(Math.floor((impulse?.at ?? 0) / DT) - 1)
        expect(frames).toBeLessThanOrEqual(Math.ceil((impulse?.at ?? 0) / DT) + 1)
        /* 速度增量 = -impulse.speed（叠加在起跳惯性上） */
        expect(getMockBody(e).linvel().y).toBeCloseTo(jumpVy - (impulse?.speed ?? 0), 5)
        /* 每段只施加一次 */
        run(e.stateMachine, e, 5)
        expect(e.state.combat.impulsesFired).toBe(1)
        expect(getMockBody(e).linvel().y).toBeCloseTo(jumpVy - (impulse?.speed ?? 0), 5)
    })

    it('段内冲击：无 impulses 的段不产生冲量；requireAirborne 在已落地时跳过', () => {
        const sword = makeMock(createWeaponRuntime('long_sword'))
        jumpOff(sword)
        pressAttack(sword)
        run(sword.stateMachine, sword, 60)
        expect(sword.state.combat.activeSegment?.impulses).toBeUndefined()
        expect(sword.state.combat.impulsesFired).toBe(0)

        /* 落地后再到打击帧：跳过向下冲量（不向地面注入速度） */
        const landed = makeMock(createWeaponRuntime('war_hammer'))
        jumpOff(landed)
        pressAttack(landed)
        landed.state.physics.isOnGround = true
        landed.state.physics.groundNormal = {x: 0, y: 1, z: 0}
        getMockBody(landed).setLinvel({x: 0, y: 0, z: 0})
        run(landed.stateMachine, landed, 35)
        expect(landed.state.combat.impulsesFired).toBe(1)
        expect(getMockBody(landed).linvel().y).toBe(0)
    })

    it('空中攻击不可蓄力：按住攻击键不冻结、不累积蓄力', () => {
        const e = makeMock(createWeaponRuntime('long_sword'))
        jumpOff(e)
        pressAttack(e)
        expect(e.stateMachine.currentState).toBe('air_attacking')
        for (let i = 0; i < 10; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, 'heavy', 0, true)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.combat.attackHolding).toBe(false)
        expect(e.state.combat.attackCharge).toBe(0)
    })

    it('远程武器无空中链：跳跃中按攻击键不起手（保持 jumping）', () => {
        const e = makeMock(createWeaponRuntime('longbow'))
        jumpOff(e)
        pressAttack(e)
        expect(e.stateMachine.currentState).toBe('jumping')
        expect(e.state.combat.attackActive).toBe(false)
    })

    it('攻击键映射依据：仅跳跃/下落/空中攻击态视为空中（防止地面误走 air 链）', () => {
        /* world.ts 用 isAirborneAttackState 决定是否把攻击键映射为 air 键；
         * 若把 idle/walking 误列进来，地面攻击会播到空中段（无空中动量/砸地）。 */
        expect(isAirborneAttackState('jumping')).toBe(true)
        expect(isAirborneAttackState('falling')).toBe(true)
        expect(isAirborneAttackState('air_attacking')).toBe(true)
        for (const state of CHARACTER_STATES) {
            if (state === 'jumping' || state === 'falling' || state === 'air_attacking') continue
            expect(isAirborneAttackState(state)).toBe(false)
        }
    })
})

describe('体力 / 跑步 / 飞行', () => {
    it('按住跑步键的首帧优先翻滚，翻滚结束后持续按住才进入 sprinting', () => {
        const e = makeMock()
        e.stateMachine.setInput(1, 0, false, false, true, undefined, 0, false, false, false, 0, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('rolling')
        /* 翻滚期间仍按住跑步键：翻滚结束回 walking，下一物理步转 sprinting */
        for (let i = 0; i < 40; i++) {
            e.stateMachine.setInput(1, 0, false, false, false, undefined, 0, false, false, false, 0, true)
            e.stateMachine.update(DT, e)
        }
        expect(['walking', 'sprinting']).toContain(e.stateMachine.currentState)
    })

    it('探索跑步无体力门槛，持续按住时仅战斗期间扣费', () => {
        const e = makeMock()
        const run = () => {
            e.stateMachine.setInput(1, 0, false, false, false, undefined, 0, false, false, false, 0, true)
            e.stateMachine.update(DT, e)
        }
        const stamina = e.state.stamina
        stamina.current = 0
        stamina.regenDelayTimer = 1
        run()
        run()
        expect(e.stateMachine.currentState).toBe('sprinting')
        expect(stamina.current).toBe(0)
        stamina.current = stamina.max
        e.state.combat.engagementRemaining = 1
        run()
        expect(stamina.current).toBeCloseTo(stamina.max - DT * stamina.drainPerSec.sprinting)
        const remaining = stamina.current
        e.state.combat.engagementRemaining = 0
        run()
        expect(stamina.current).toBe(remaining)
    })

    it('战斗跑步按时间消耗体力', () => {
        const e = makeMock()
        e.state.combat.engagementRemaining = 1
        e.stateMachine.setInput(1, 0, false, false, false, undefined, 0, false, false, false, 0, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('sprinting')
        const before = e.state.stamina.current
        for (let i = 0; i < 20; i++) {
            e.stateMachine.setInput(1, 0, false, false, false, undefined, 0, false, false, false, 0, true)
            e.stateMachine.update(DT, e)
        }
        expect(e.state.stamina.current).toBeLessThan(before)
    })

    it('跑步中松开 Shift 触发的翻滚边沿优先于退回行走', () => {
        const e = makeMock()
        e.stateMachine.setInput(1, 0, false, false, false, undefined, 0, false, false, false, 0, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('sprinting')
        /* 松开 Shift：同一帧带翻滚边沿、sprint=false（player_control 的短按释放路径） */
        e.stateMachine.setInput(1, 0, false, false, true, undefined, 0, false, false, false, 0, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('rolling')
    })

    it('奔跑体力耗尽后自动退回行走', () => {
        const e = makeMock()
        e.state.combat.engagementRemaining = 1
        e.stateMachine.setInput(1, 0, false, false, false, undefined, 0, false, false, false, 0, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('sprinting')
        e.state.stamina.current = 0
        e.stateMachine.setInput(1, 0, false, false, false, undefined, 0, false, false, false, 0, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('walking')
    })

    it('允许飞行时无需起飞即可免除坠落伤害，落地后关闭不会补扣', () => {
        const e = makeMock()
        const sm = createCharacterStateMachine(e.state.stateMachine)
        const air = e.state.stateMachine.air
        const health = e.state.combat.health
        e.state.config.flightEnabled = true
        air.landingDrop = 30
        sm.update(DT, e)
        expect(e.state.combat.health).toBe(health)
        expect(air.landingDrop).toBe(0)
        e.state.config.flightEnabled = false
        sm.update(DT, e)
        expect(e.state.combat.health).toBe(health)
        air.landingDrop = 30
        sm.update(DT, e)
        expect(e.state.combat.health).toBeLessThan(health)
    })

    it('双击飞行的切换边沿进入 flying，Z / X 意图控制升降', () => {
        const e = makeMock()
        e.state.config.flightEnabled = true
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0, false, false, false, 0, false, true, 1)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('flying')
        /* 飞行期间关闭重力，避免悬停时每步下沉；退出后恢复 */
        expect(getMockBody(e).gravityScale()).toBe(0)
        /* 模拟真正离地后越过起飞阶段，再验证升降意图（起飞阶段固定向上） */
        e.state.physics.isOnGround = false
        /* 越过起飞阶段后再验证升降意图（起飞阶段固定向上） */
        for (let i = 0; i < 25; i++) {
            e.stateMachine.setInput(0, 0, false, false, false, undefined, 0, false, false, false, 0, false, false, 1)
            e.stateMachine.update(DT, e)
        }
        expect(getMockBody(e).linvel().y).toBeGreaterThan(0)
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0, false, false, false, 0, false, false, -1)
        e.stateMachine.update(DT, e)
        expect(getMockBody(e).linvel().y).toBeLessThan(0)
        /* 双击切换退出飞行（未落地 → falling），重力恢复 */
        e.stateMachine.setInput(0, 0, false, false, false, undefined, 0, false, false, false, 0, false, true, 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('falling')
        expect(getMockBody(e).gravityScale()).toBe(1)
    })

    it('加速飞行保留起飞进度，移动加速、悬停恢复普通费率，耗尽后恢复重力', () => {
        const e = makeMock()
        e.state.config.flightEnabled = true
        const stamina = e.state.stamina
        stamina.drainPerSec = {...stamina.drainPerSec, flying: 0.6}
        const fly = (sprint: boolean, dx = 0, lift = 0, toggle = false): void => {
            e.stateMachine.setInput(dx, 0, false, false, false, undefined, 0, false, false, false, 0, sprint, toggle, lift)
            e.stateMachine.update(DT, e)
        }
        fly(false, 0, 0, true)
        e.state.physics.isOnGround = false
        for (let i = 0; i < 25; i++) fly(false, 1)
        const normal = getMockBody(e).linvel().x
        const before = stamina.current
        fly(true, 1)
        expect(e.stateMachine.currentState).toBe('fast_flying')
        expect(stamina.current).toBeCloseTo(before - 1.2 * DT)
        expect(getMockBody(e).linvel().y).toBe(0)
        expect(getMockBody(e).gravityScale()).toBe(0)
        expect(getMockBody(e).linvel().x).toBeGreaterThan(normal)
        fly(true, 0, -1)
        expect(getMockBody(e).linvel().y).toBeCloseTo(-6)
        fly(false, 0, -1)
        expect(getMockBody(e).linvel().y).toBeCloseTo(-4)
        expect(e.stateMachine.currentState).toBe('flying')
        fly(true, 0, 1)
        const remaining = stamina.current
        fly(true)
        expect(e.stateMachine.currentState).toBe('flying')
        expect(getMockBody(e).linvel().y).toBe(0)
        expect(stamina.current).toBeCloseTo(remaining - 0.6 * DT)
        fly(true, 1)
        stamina.current = DT
        fly(true, 1)
        expect(stamina.current).toBe(0)
        expect(e.stateMachine.currentState).toBe('falling')
        expect(getMockBody(e).gravityScale()).toBe(1)
    })

    it('体力耗尽且处于恢复延迟时无法进入翻滚 / 跳跃 / 攻击', () => {
        const e = makeMock()
        e.state.stamina.current = 0
        e.state.stamina.regenDelayTimer = DT * 4
        e.stateMachine.setInput(0, 0, true, false)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('idle')
        e.stateMachine.setInput(0, 0, false, false, true)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('idle')
        e.stateMachine.setInput(0, 0, false, true, false, 'light', 0)
        e.stateMachine.update(DT, e)
        expect(e.stateMachine.currentState).toBe('idle')
    })
})
