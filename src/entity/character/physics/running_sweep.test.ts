import {beforeAll, describe, expect, it, onTestFinished} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {FIXED_TIME_STEP as DT, DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK} from '../../../physics/constants.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities} from './world.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'

beforeAll(async () => { await RAPIER.init() })

const config = (player: boolean): CharacterSaveConfig => ({
    speed: 3, jumpHeight: 2, scale: 1, faction: player ? 0 : 1, isPlayer: player, maxHealth: 50,
    tendency: {tendencyId: 'hostileExceptSelf'},
    equipment: {limb: {}, weapon: player ? {main_hand: 'heavy_sword'} : {}, armor: {}},
    ...(player ? {bodyState: {attackModule: 'two_handed' as const}} : {}),
})

/** 通过真实输入、角色系统和 Rapier 固定步回放，不伪造攻击阶段、关节或伤害。 */
const replay = (options: {sprint: boolean; inertia?: boolean; wall?: number; target?: boolean}) => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    onTestFinished(() => {
        for (const {id} of system.getEntityList()) system.remove(id)
        shared.eventQueue.free()
        shared.world.free()
    })
    system.setAIEnabled(false)
    system.setVisualInertiaEnabled(options.inertia ?? true)
    const {id} = system.add(config(true), 0, 0.5, 0)
    system.markPlayer(id)
    const actor = system.getPlayerCharacter()!
    const spine = actor.appearanceGroup.getObjectByName('spine')!
    const target = options.target ? system.add(config(false), 0, 0.5, 30) : undefined
    const opponent = target && system.getAll().find(e => e.state.identity.id === target.id)
    const step = createFixedStepStepper(shared, [system])
    let tick = 0
    const frame = () => { step(DT, tick++ * DT) }
    for (let i = 0; i < 30; i++) frame()
    const move = (dz: number, sprint = false) => system.setPlayerMove(0, dz, false, 0, 1, false, 0, sprint)
    move(1, options.sprint)
    for (let i = 0; i < 18; i++) frame()
    expect(actor.stateMachine.currentState).toBe(options.sprint ? 'sprinting' : 'walking')
    const start = actor.body.translation().z
    if (target) system.setTransform(target.id, {x: 0, y: 0, z: start + 1.55}, {x: 0, y: 180, z: 0})
    if (options.wall !== undefined) {
        const wall = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(3, 3, 0.1)
            .setTranslation(0, 2, start + options.wall + 0.1)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'box'))
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), wall)
    }
    move(0)
    expect(system.setPlayerAttack('light')).toBe('ok')
    const trace = []
    const visual = []
    let attackEnd = -1
    for (let i = 0; i < 150; i++) {
        frame()
        const state = actor.stateMachine.currentState
        if (i === 0) {
            expect(state).toBe('attacking')
            expect(actor.state.combat.activeSegment?.id).toBe('heavy_sword_two_handed_light_1')
        }
        const p = actor.body.translation()
        trace.push({state, x: p.x, z: p.z - start, speed: actor.body.linvel().z,
            yaw: actor.state.animation.params.facingYaw, phase: actor.state.combat.phaseIndex,
            hp: opponent?.state.combat.health})
        visual.push(spine.rotation.x)
        if (state !== 'attacking' && attackEnd < 0) {
            attackEnd = i
            move(-1)
        }
        if (attackEnd >= 0 && i > attackEnd + 2) break
    }
    expect(attackEnd).toBeGreaterThan(0)
    return {trace, visual, attackEnd, radius: actor.mainCollider.radius()}
}

describe('跑动巨剑：固定步回放', () => {
    it('相同输入只改变收势画面，不改变实际轨迹、命中帧或反向响应', () => {
        const off = replay({sprint: true, inertia: false, target: true})
        const on = replay({sprint: true, inertia: true, target: true})
        expect(on.visual.some((pitch, index) => Math.abs(pitch - off.visual[index]) > 1e-5)).toBe(true)
        expect(on.trace).toEqual(off.trace)
        expect(on.trace.some(frame => frame.hp !== undefined && frame.hp < 50)).toBe(true)
        // 首步切换到 walking；原有状态机在下一次 update 写入反向速度。
        expect(on.trace[on.attackEnd + 1].state).toBe('walking')
        expect(on.trace[on.attackEnd + 2].speed).toBeLessThan(0)
    })
    it('保留起手时的跑速，发力能加速，但刚体不能穿过挡墙', () => {
        const slow = replay({sprint: false})
        const fast = replay({sprint: true})
        const distance = (r: typeof fast) => Math.max(...r.trace.map(frame => frame.z))
        expect(distance(fast)).toBeGreaterThan(distance(slow))
        expect(fast.trace.some((f, i, frames) => i > 0 && f.phase === 1 && f.speed > frames[i - 1].speed)).toBe(true)
        const wall = fast.radius + distance(fast) / 2
        const blocked = replay({sprint: true, wall})
        const nearest = distance(blocked) + blocked.radius
        expect(nearest).toBeCloseTo(wall, 1)
        expect(distance(blocked)).toBeLessThan(distance(fast))
    })
})