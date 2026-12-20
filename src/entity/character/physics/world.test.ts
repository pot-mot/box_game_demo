import {bodyFormOf} from '../body_form/index.ts'
import {beforeAll, expect, it, onTestFinished, vi} from 'vitest'
import {Scene, Vector3, Quaternion} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities} from './world.ts'

beforeAll(async () => { await RAPIER.init() })

const createSystem = (shared = createSharedWorld()) => {
    const system = setupCharacterEntities(new Scene(), shared)
    onTestFinished(() => {
        for (const {id} of system.getEntityList()) system.remove(id)
        shared.eventQueue.free()
        shared.world.free()
    })
    system.spawnAt(2, 3, 4)
    return system
}

it('贴墙跳到最高点后持续向墙移动，下落速度与松开方向键一致', () => {
    const fallSpeed = (dx: number): number => {
        const shared = createSharedWorld()
        const system = createSystem(shared)
        const entity = system.getAll()[0]
        system.markPlayer(entity.state.identity.id)
        const addSurface = (shape: RAPIER.ColliderDesc): void => {
            const body = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
            shape.setFriction(0.5)
                .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'ground'))
                .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)
            shared.world.createCollider(shape, body)
        }
        addSurface(RAPIER.ColliderDesc.cuboid(5, 0.5, 5).setTranslation(2, 2.5, 4))
        addSurface(RAPIER.ColliderDesc.cuboid(0.5, 5, 5).setTranslation(2.5 + entity.mainCollider.radius(), 5, 4))
        const advance = createFixedStepStepper(shared, [system])
        let time = 0
        const step = (move = 0, jump = false): void => {
            system.setPlayerMove(move, 0, jump, 1, 0)
            time += FIXED_TIME_STEP
            advance(FIXED_TIME_STEP, time)
        }
        for (let i = 0; i < 30; i++) step()
        step(0, true)
        expect(entity.body.linvel().y).toBeGreaterThan(0)
        for (let i = 0; i < 120 && entity.body.linvel().y > 0; i++) step()
        expect(entity.body.linvel().y).toBeLessThanOrEqual(0)
        for (let i = 0; i < 15; i++) step(dx)
        expect(entity.body.translation().x).toBeCloseTo(2, 1)
        return entity.body.linvel().y
    }
    const released = fallSpeed(0)
    expect(released).toBeLessThan(-1)
    expect(fallSpeed(1)).toBeCloseTo(released, 2)
})

it('编辑与固定步共用输入锁存，连续采样保留边沿且只消费一次', () => {
    const system = createSystem()
    const entity = system.getAll()[0]
    system.markPlayer(entity.state.identity.id)
    const input = vi.spyOn(entity.stateMachine, 'setInput')
    const update = vi.spyOn(entity.stateMachine, 'update')
    system.setPlayerMove(0, 0, true, 0, 1, true, 0, false, true)
    system.setPlayerMove(1, 0, false, 1, 0)
    system.setPlayerInteract(true, 5, 6)
    expect(input).not.toHaveBeenCalled()
    system.fixedUpdate(FIXED_TIME_STEP)
    system.update(FIXED_TIME_STEP)
    expect(input.mock.calls.map(([dx, , jump, , roll, , , , interact, , , , fly]) =>
        ({dx, jump, roll, interact, fly}),
    )).toEqual([
        {dx: 1, jump: true, roll: true, interact: true, fly: true},
        {dx: 1, jump: false, roll: false, interact: false, fly: false},
    ])
    expect(update).toHaveBeenCalledTimes(2)
    expect(input.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0])
})

it('删除时仍能查询选中角色，回调中新选中的角色在清理后保留', () => {
    const system = createSystem()
    system.spawnAt(8, 3, 4)
    const [first, second] = system.getAll()
    const id = second.state.identity.id
    const onDelete = vi.fn(() => {
        expect(system.getCharacterByBody(second.body)).toBe(second)
        system.select(first.state.identity.id)
    })
    const unsubscribe = system.events.on('delete', onDelete)
    try {
        system.remove(id)
        system.remove(id)
    } finally {
        unsubscribe()
    }
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(id, true)
    expect(system.getCharacterByBody(second.body)).toBeUndefined()
    expect(system.getSelectedId()).toBe(first.state.identity.id)
    expect(system.panelInfo.map(row => row.id)).toEqual([first.state.identity.id])
    expect(second.appearanceGroup.parent).toBeNull()
    expect(second.mesh.parent).toBeNull()
})

it('仅聚焦显示随选中、取消和新建角色即时更新，同时保留选择线框', () => {
    const system = createSystem()
    system.spawnAt(8, 3, 4)
    const [first, second] = system.getAll()
    system.select(undefined)
    system.setDebugVisible('collision', true)
    expect([first.mesh.visible, second.mesh.visible]).toEqual([true, true])

    system.setDebugFocusedOnly(true)
    expect([first.mesh.visible, second.mesh.visible]).toEqual([false, false])
    system.select(first.state.identity.id)
    expect([first.mesh.visible, second.mesh.visible]).toEqual([true, false])
    system.select(second.state.identity.id)
    expect([first.mesh.visible, second.mesh.visible]).toEqual([false, true])

    system.add({
        speed: 0, jumpHeight: 0, scale: 1, maxHealth: 10, faction: 0, isPlayer: false,
        tendency: {tendencyId: 'hostileExceptSelf'},
    }, 12, 3, 4)
    const third = system.getAll()[2]
    expect(third.mesh.visible).toBe(false)
    system.setDebugVisible('collision', false)
    expect(second.mesh.visible).toBe(true)
    expect(second.wireframe).toBeDefined()
    system.select(undefined)
    expect(second.mesh.visible).toBe(false)
    system.setDebugVisible('collision', true)
    system.setDebugFocusedOnly(false)
    expect(system.getAll().map(character => character.mesh.visible)).toEqual([true, true, true])
})

it('选中时缩放再换体形，重建碰撞和线框并保留脚底位置与刚体索引', () => {
    const system = createSystem()
    const entity = system.getAll()[0]
    const id = entity.state.identity.id
    const body = entity.body
    const original = entity.appearanceGroup
    const wire = entity.wireframe
    const collider = entity.mainCollider
    system.updateCharacterConfig(id, {scale: 1.5})
    expect(entity.wireframe).not.toBe(wire)
    expect(entity.mainCollider).not.toBe(collider)
    const scaled = entity.mainCollider
    expect(system.setBodyForm(id, 'wolf')).toBe(true)
    system.syncPositions(0)
    expect(entity.mainCollider).not.toBe(scaled)
    expect(entity.mainCollider).toBe(entity.colliders[0])
    expect(entity.wireframe?.parent).toBe(entity.mesh)
    expect(system.getCharacterByBody(body)).toBe(entity)
    expect(original.parent).toBeNull()
    expect(entity.appearanceGroup.position.y).toBeCloseTo(3)
    expect(entity.mesh.position.y).toBeCloseTo(3)
})

it.each(['humanoid', 'wolf', 'horse', 'wyvern'])('%s 支撑链随换形重建，固定步锁定、传送清除', form => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const entity = system.getAll()[0]
    const id = entity.state.identity.id
    if (form !== 'humanoid') expect(system.setBodyForm(id, form)).toBe(true)
    system.markPlayer(id)
    system.setTransform(id, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    const step = createFixedStepStepper(shared, [system])
    for (let i = 0; i < 90; i++) step(FIXED_TIME_STEP, i * FIXED_TIME_STEP)
    expect(entity.state.physics.isOnGround).toBe(true)
    expect(entity.state.support.locked.length).toBe(form === 'humanoid' ? 2 : 4)
    expect(entity.state.support.locked.some(value => value === 1)).toBe(true)
    expect(Number.isFinite(entity.state.support.bodyHeight)).toBe(true)
    for (const def of bodyFormOf(form).skeleton.support ?? []) {
        const name = def.joints[def.joints.length - 1]
        const foot = entity.appearanceGroup.getObjectByName(name)!
        const actual = foot.localToWorld(new Vector3(...(def.contact ?? [0, 0, 0])))
        expect(Math.abs(actual.y), name).toBeLessThan(0.01)
    }
    system.setTransform(id, {x: 8, y: 1, z: 4}, {x: 0, y: 0, z: 0})
    expect(entity.state.support.locked.length).toBe(0)
})

it.each(['wolf', 'horse'])('%s 前后支撑随偏航旋转，腹下保留横穿通道', form => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const entity = system.getAll()[0]
    const id = entity.state.identity.id
    system.setBodyForm(id, form)
    const step = createFixedStepStepper(shared, [system])
    for (const degrees of [0, 90, 180, 270]) {
        system.setFacing(id, degrees)
        step(FIXED_TIME_STEP, 0)
        const [front, rear] = entity.colliders
        const a = front.translation(), b = rear.translation()
        const angle = degrees * Math.PI / 180
        expect(Math.cos(Math.atan2(a.x - b.x, a.z - b.z) - angle)).toBeGreaterThan(0.9999)
        const mid = {x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2}
        expect(entity.colliders.some(c => c.containsPoint(mid))).toBe(false)
    }
})

it('固定坡面上脚掌与支撑法线一致，跳跃后解锁', () => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const entity = system.getAll()[0]
    const id = entity.state.identity.id
    const slope = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.16)
    const normal = new Vector3(0, 1, 0).applyQuaternion(slope)
    const surface = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    shared.world.createCollider(RAPIER.ColliderDesc.cuboid(5, 0.1, 5)
        .setTranslation(2, 2.8, 4).setRotation(slope)
        .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'ground'))
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), surface)
    system.markPlayer(id)
    const advance = createFixedStepStepper(shared, [system])
    for (let i = 0; i < 120; i++) advance(FIXED_TIME_STEP, i * FIXED_TIME_STEP)
    expect(Array.from(entity.state.support.locked)).toEqual([1, 1])
    for (const name of ['leftFoot', 'rightFoot']) {
        const foot = entity.appearanceGroup.getObjectByName(name)!
        const up = new Vector3(0, 1, 0).applyQuaternion(foot.getWorldQuaternion(new Quaternion()))
        expect(up.angleTo(normal)).toBeLessThan(0.01)
        const point = foot.getWorldPosition(new Vector3()).sub(new Vector3(2, 2.8, 4))
        expect(Math.abs(point.dot(normal) - 0.1)).toBeLessThan(0.01)
    }
    system.setPlayerMove(0, 0, true, 0, 1)
    advance(FIXED_TIME_STEP, 3)
    expect(Array.from(entity.state.support.locked)).toEqual([0, 0])
})

it('支撑局部锚点随平台平移，移除平台后不保留旧锚点', () => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const entity = system.getAll()[0]
    system.markPlayer(entity.state.identity.id)
    const platform = shared.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(2, 2.9, 4))
    shared.world.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.1, 3)
        .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'box'))
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), platform)
    const advance = createFixedStepStepper(shared, [system])
    for (let i = 0; i < 45; i++) advance(FIXED_TIME_STEP, 0)
    const state = entity.state.support
    expect(state.surface[0]).toBe(platform.handle)
    const anchor = state.anchorX[0]
    platform.setNextKinematicTranslation({x: 2.02, y: 2.9, z: 4})
    advance(FIXED_TIME_STEP, 0)
    advance(FIXED_TIME_STEP, 0)
    expect(state.anchorX[0]).toBe(anchor)
    const foot = entity.appearanceGroup.getObjectByName('rightFoot')!
    expect(foot.getWorldPosition(new Vector3()).x).toBeCloseTo(2.02 + anchor, 2)
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.15)
    platform.setNextKinematicRotation(rotation)
    advance(FIXED_TIME_STEP, 0)
    advance(FIXED_TIME_STEP, 0)
    const expected = new Vector3(anchor, state.anchorY[0], state.anchorZ[0]).applyQuaternion(rotation)
    expected.add(new Vector3(2.02, 2.9, 4))
    expect(foot.getWorldPosition(new Vector3()).distanceTo(expected)).toBeLessThan(0.01)
    shared.world.removeRigidBody(platform)
    advance(FIXED_TIME_STEP, 0)
    expect(state.locked[0]).toBe(0)
})

it('行走时支撑脚在可达锁定窗口内不随角色平移', () => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const entity = system.getAll()[0]
    const id = entity.state.identity.id
    system.markPlayer(id)
    system.setTransform(id, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
    const step = createFixedStepStepper(shared, [system])
    const foot = entity.appearanceGroup.getObjectByName('rightFoot')!
    const point = new Vector3()
    let locked = 0, swinging = 0, maxError = 0
    for (let i = 0; i < 420; i++) {
        system.setPlayerMove(0, 1, false, 0, 1)
        step(FIXED_TIME_STEP, i * FIXED_TIME_STEP)
        system.syncPositions(1)
        if (i < 60) continue
        const state = entity.state.support
        if (state.weights[0] === 0) swinging++
        if (!state.locked[0] || state.weights[0] < 1) continue
        foot.getWorldPosition(point)
        locked++
        maxError = Math.max(maxError, Math.hypot(point.x - state.anchorX[0], point.z - state.anchorZ[0]))
    }
    expect(locked).toBeGreaterThan(60)
    expect(swinging).toBeGreaterThan(60)
    expect(maxError).toBeLessThan(0.02)
})

it('远近两档在同一斜面产生相同的战斗姿态及受击几何', () => {
    const replay = (distance: number) => {
        const shared = createSharedWorld()
        const system = createSystem(shared)
        const entity = system.getAll()[0]
        const id = entity.state.identity.id
        system.setBodyForm(id, 'horse')
        system.spawnAt(distance, 1, 0)
        system.markPlayer(system.getAll()[1].state.identity.id)
        const slope = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.14)
        const surface = shared.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.1, 3)
            .setTranslation(2, 2.8, 4).setRotation(slope)
            .setCollisionGroups(categoryCollisionGroups(DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, 'ground'))
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), surface)
        const step = createFixedStepStepper(shared, [system])
        for (let i = 0; i < 90; i++) step(FIXED_TIME_STEP, 0)
        expect(Math.abs(entity.state.support.bodyPitch)).toBeGreaterThan(0.05)
        expect(entity.state.support.locked.some(Boolean)).toBe(distance < 10)
        return {
            pitch: entity.state.support.bodyPitch,
            height: entity.state.support.bodyHeight,
            colliders: entity.colliders.map(c => c.translation()),
            hurt: entity.state.hurtBlocks?.map(block => block.center),
        }
    }
    expect(replay(2)).toEqual(replay(80))
})

it.each(['humanoid', 'wolf', 'horse', 'wyvern'])('%s 缩放、偏航和载入旋转不会让补形脱离游戏姿态', form => {
    const shared = createSharedWorld()
    const system = createSystem(shared)
    const {id} = system.add({
        bodyFormId: form, speed: 0, jumpHeight: 0, scale: 1, maxHealth: 10,
        faction: 0, isPlayer: false, tendency: {tendencyId: 'hostileExceptSelf'},
    }, 10, 5, 0, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.38))
    const actor = system.getAll()[1]
    const layout = bodyFormOf(form).skeleton.colliderLayout
    const step = createFixedStepStepper(shared, [system])
    for (const scale of [0.5, 1, 2]) {
        system.updateCharacterConfig(id, {scale})
        for (const degrees of [0, 90, 180, 270]) {
            system.setFacing(id, degrees)
            step(FIXED_TIME_STEP, 0)
            system.syncPositions(1)
            for (let i = 0; i < layout.length; i++) {
                const spec = layout[i]
                const node = actor.appearanceGroup.getObjectByName(spec.nodeId)!
                const collider = actor.colliders[i]
                const p = collider.translation()
                const error = node.getWorldPosition(new Vector3()).distanceTo(new Vector3(p.x, p.y, p.z))
                expect(error, spec.nodeId).toBeLessThan(0.001)
                const q = collider.rotation()
                expect(node.getWorldQuaternion(new Quaternion()).angleTo(new Quaternion(q.x, q.y, q.z, q.w).normalize()),
                    spec.nodeId).toBeLessThan(Math.PI / 360)
                if (spec.kind === 'capsule') expect(collider.radius()).toBeCloseTo(spec.radius * scale)
            }
        }
    }
})
