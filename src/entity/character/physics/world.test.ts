import {beforeAll, expect, it, onTestFinished, vi} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities} from './world.ts'

beforeAll(async () => { await RAPIER.init() })

const createSystem = () => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    onTestFinished(() => {
        for (const {id} of system.getEntityList()) system.remove(id)
        shared.eventQueue.free()
        shared.world.free()
    })
    system.spawnAt(2, 3, 4)
    return system
}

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
