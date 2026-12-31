import {beforeAll, describe, expect, it} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import {DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {jumpHeightOf} from '../../../character/types.ts'
import {setupCharacterEntities} from './world.ts'

beforeAll(async () => { await RAPIER.init() })

const spawn = (y = 0, boots = false, height = 1.25) => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    const {id} = system.add({
        speed: 6, jumpHeight: height, scale: 1, isPlayer: true, faction: 0, maxHealth: 40,
        tendency: {tendencyId: 'hostileExceptSelf'},
        equipment: {limb: {}, weapon: {main_hand: 'long_sword'}, armor: boots ? {legs: 'wind_boots'} : {}},
    }, 0, y, 0)
    system.markPlayer(id)
    const actor = system.getPlayerCharacter()!
    const step = createFixedStepStepper(shared, [system])
    const tick = (jump = false, roll = false, dx = 0) => {
        system.setPlayerMove(dx, 0, jump, 0, 1, roll)
        step(FIXED_TIME_STEP, 0)
    }
    const advance = (count: number) => {
        for (let i = 0; i < count; i++) tick()
    }
    return {actor, tick, advance, system, shared}
}

describe('真实物理步下的起跳与落地', () => {
    it('起跳后旧接触不会在上升途中恢复地面支撑', () => {
        const {actor, tick, advance} = spawn()
        advance(12)
        tick(true)
        tick()
        expect(actor.body.linvel().y).toBeGreaterThan(0)
        expect(actor.state.physics.isOnGround).toBe(false)
        expect(actor.state.physics.groundKeepTimer).toBe(0)
    })

    it.each([1.25, 3])('站立起跳高度符合有效属性 %f', height => {
        const {actor, tick, advance} = spawn(0, false, height)
        advance(12)
        const start = actor.body.translation().y
        tick(true)
        let peak = start
        for (let i = 0; i < 60; i++) {
            tick()
            peak = Math.max(peak, actor.body.translation().y)
        }
        expect(peak - start).toBeCloseTo(jumpHeightOf(actor), 2)
    })

    it('空中再跳重设上升速度，次数耗尽后不能反复起跳，低于旧峰值仍按原落差结算', () => {
        const {actor, tick, advance} = spawn(8, true)
        advance(46)
        expect(actor.body.linvel().y).toBeLessThan(0)
        tick(true)
        const v = actor.body.linvel().y
        expect(v).toBeGreaterThan(0)
        advance(6)
        tick(true)
        expect(actor.body.linvel().y).toBeLessThan(v)
        advance(60)
        expect(actor.state.combat.health).toBeCloseTo(20, 0)
    })

    it.each([0, 48])('翻滚按下时机决定落地减伤，输入步 %i', frame => {
        const {actor, tick, advance} = spawn(8)
        advance(frame)
        tick(false, true)
        advance(65 - frame)
        expect(actor.state.combat.health).toBeCloseTo(frame === 0 ? 0 : 20, 0)
        expect(actor.stateMachine.currentState).toBe(frame === 0 ? 'dying' : 'rolling')
    })

    it.each(['low', 'high', 'covered'] as const)('自动跨越只允许有净空的低台阶（%s）', kind => {
        const {actor, tick, advance, shared} = spawn()
        const h = kind === 'high' ? 0.55 : 0.18
        const body = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(2, h / 2, 0))
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(1, h / 2, 2)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'building')), body)
        if (kind === 'covered') {
            const ceiling = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(2, 1.18, 0))
            shared.world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.1, 2)
                .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'building')), ceiling)
        }
        advance(12)
        for (let i = 0; i < 18; i++) tick(false, false, 1)
        expect(actor.body.translation().x > 1).toBe(kind === 'low')
        expect(actor.stateMachine.currentState).toBe('walking')
    })

    it.each([true, false])('离台宽限根据最近真实接触计时（%s）', withinWindow => {
        const {actor, tick, advance, shared} = spawn(2)
        const body = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-0.5, 1.9, 0))
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 0.1, 2)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'building')), body)
        advance(12)
        const air = actor.state.stateMachine.air
        expect(air.airborne).toBe(false)
        for (let i = 0; i < 18 && !air.airborne; i++) tick(false, false, 1)
        expect(air.airborne).toBe(true)
        if (!withinWindow) {
            for (let i = 0; i < 18 && air.coyote > 0; i++) tick(false, false, 1)
        }
        tick(true, false, 1)
        expect(actor.body.linvel().y > 0).toBe(withinWindow)
    })

    it('普通角色提前按跳跃只在真实落地后触发一次', () => {
        const {actor, tick, advance} = spawn(2)
        advance(25)
        tick(true)
        expect(actor.body.linvel().y).toBeLessThan(0)
        advance(10)
        expect(actor.stateMachine.currentState).toBe('jumping')
        expect(actor.body.linvel().y).toBeGreaterThan(0)
    })

    it.each(['slab', 'high', 'covered'] as const)('前进跳跃只跨越有净空的平台边缘（%s）', kind => {
        const {actor, tick, advance, shared} = spawn(0, false, 1.25)
        const top = kind === 'high' ? 1.8 : 1.18
        const thickness = kind === 'slab' ? 0.16 : top
        const body = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()
            .setTranslation(2.4, top - thickness / 2, 0))
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(1, thickness / 2, 2)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'building')), body)
        if (kind === 'covered') {
            const ceiling = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(2.4, top + 0.85, 0))
            shared.world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.1, 2)
                .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'building')), ceiling)
        }
        advance(12)
        for (let i = 0; i < 6; i++) tick(false, false, 1)
        tick(true, false, 1)
        for (let i = 0; i < 42; i++) tick(false, false, 1)
        const foot = actor.body.translation().y - 0.5
        if (kind === 'slab') {
            expect(actor.body.translation().x).toBeGreaterThan(1.4)
            expect(foot).toBeGreaterThanOrEqual(top - 0.05)
        } else {
            expect(foot).toBeLessThan(top - 0.2)
        }
    })

    it('起跳上升撞到头顶天花板时停止上升', () => {
        const {actor, tick, advance, shared} = spawn(0, false, 1.25)
        const ceiling = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 1.35, 0))
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.1, 1)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'building')), ceiling)
        advance(12)
        tick(true)
        let peakFoot = actor.body.translation().y - 0.5
        for (let i = 0; i < 20; i++) {
            tick()
            peakFoot = Math.max(peakFoot, actor.body.translation().y - 0.5)
        }
        expect(peakFoot).toBeLessThan(0.32)
    })

    it('默认移速紧贴 1m 高箱子向前起跳（跳高 1.06）能顺利登顶', () => {
        const shared = createSharedWorld()
        const system = setupCharacterEntities(new Scene(), shared)
        const {id} = system.add({
            speed: 1, jumpHeight: 1.06, scale: 1, isPlayer: true, faction: 0, maxHealth: 40,
            tendency: {tendencyId: 'hostileExceptSelf'},
            equipment: {limb: {}, weapon: {main_hand: 'long_sword'}, armor: {}},
        }, 0.87, 0, 0)
        system.markPlayer(id)
        const actor = system.getPlayerCharacter()!
        const step = createFixedStepStepper(shared, [system])
        const box = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(1.5, 0.5, 0))
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'box')), box)
        const tick = (jump = false, dx = 1) => {
            system.setPlayerMove(dx, 0, jump, 0, 1, false)
            step(FIXED_TIME_STEP, 0)
        }
        for (let i = 0; i < 12; i++) tick(false, 0)
        for (let i = 0; i < 15; i++) tick(false, 1)
        tick(true, 1)
        for (let i = 0; i < 45; i++) tick(false, 1)
        expect(actor.body.translation().x).toBeGreaterThan(1)
        expect(actor.body.translation().y - 0.5).toBeGreaterThanOrEqual(0.98)
    })
})
