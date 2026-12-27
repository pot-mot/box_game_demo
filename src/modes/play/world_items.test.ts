import RAPIER from '@dimforge/rapier3d-compat'
import {Box3, PerspectiveCamera, Quaternion, Scene, Vector3} from 'three'
import {FIXED_TIME_STEP} from '../../physics/constants.ts'
import {FLOAT_AMPLITUDE, FLOAT_HEIGHT, FLOAT_SPEED, SPIN_SPEED} from '../../entity/item/constants.ts'
import {expect, it, vi} from 'vitest'
import type {InteractionTarget} from '../../character/interaction/types.ts'
import {createItemModel} from './inventory_ui/silhouette.ts'
import {setupItemEntities} from '../../entity/item/index.ts'
import {createSharedWorld} from '../../physics/world.ts'
import {addItem, createInventory, removeAt} from '../../inventory/index.ts'
import {bindItemPickup, dropInventoryItem} from './world_items.ts'
import {DROP_DISTANCE} from './constants.ts'

it('长剑使用实际网格，自转跨越多圈和插值帧时不翻转、不穿地', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const items = setupItemEntities(new Scene(), shared, createItemModel)
    try {
        items.drop('weapon_long_sword', 1, 0, 0, 0)
        const item = items.getAll()[0]
        expect(items.getMeshes().length).toBeGreaterThan(1)
        const bounds = new Box3().setFromObject(item.mesh, true)
        expect(bounds.min.y).toBeGreaterThan(FLOAT_AMPLITUDE)
        expect(items.getSave()[0].position[1]).toBeCloseTo(0)
        const axis = new Vector3(0, 1, 0)
        const expected = new Quaternion()
        for (let step = 1; step <= 600; step++) {
            items.preSync(FIXED_TIME_STEP, 0)
            items.captureRenderState?.()
            items.syncPositions(0.5)
            const time = Math.max(1, step - 0.5) * FIXED_TIME_STEP
            expected.setFromAxisAngle(axis, time * SPIN_SPEED)
            expect(item.mesh.quaternion.angleTo(expected)).toBeLessThan(0.00001)
            expect(item.mesh.position.y).toBeCloseTo(FLOAT_HEIGHT + item.lift + Math.sin(time * FLOAT_SPEED) * FLOAT_AMPLITUDE, 4)
        }
    } finally {
        for (const item of [...items.getAll()]) items.remove(item.id)
        items.panel.destroy()
        shared.eventQueue.free()
        shared.world.free()
    }
})

it('丢弃整堆创建实体，背包满时可重试，成功拾取只销毁一次', async () => {
    await RAPIER.init()
    const scene = new Scene()
    const shared = createSharedWorld()
    const items = setupItemEntities(scene, shared, createItemModel)
    const bag = createInventory(1, 1)
    const refresh = vi.fn()
    bindItemPickup(items, () => bag, refresh)
    try {
        const id = addItem(bag, 'material_stone', 4).instanceId!
        const camera = new PerspectiveCamera()
        expect(dropInventoryItem(bag, id, undefined, camera, items)).toBe(false)
        expect(dropInventoryItem(bag, id, new Vector3(), camera, items)).toBe(true)
        expect(bag.stacks).toHaveLength(0)
        const item = items.getAll()[0]
        expect(item.mesh.parent).toBe(scene)
        expect(item.mesh.scale.toArray()).toEqual([1, 1, 1])
        const bounds = new Box3().setFromObject(item.mesh, true)
        const half = bounds.getSize(new Vector3()).multiplyScalar(0.5)
        const sensor = item.body.collider(0)
        expect(sensor.isSensor()).toBe(true)
        const extents = sensor.halfExtents()
        if (!extents) throw new Error('拾取传感器应为长方体')
        const center = sensor.translation()
        for (const axis of ['x', 'y', 'z'] as const satisfies readonly (keyof Vector3)[]) {
            expect(extents[axis]).toBeCloseTo(half[axis])
            expect(center[axis]).toBeCloseTo(item.mesh.position[axis])
        }
        expect(item.mesh.position.z).toBeCloseTo(-DROP_DISTANCE)
        const targets: InteractionTarget[] = []
        items.collectInteractionTargets(0, 0, 0, targets)
        expect(targets[0].prompt).toContain('4')
        const key = targets[0].key
        const blocker = addItem(bag, 'key_rusted', 1).instanceId!
        items.activateInteraction(key)
        expect(items.getAll()).toHaveLength(1)
        items.collectInteractionTargets(0, 0, 0, targets)
        expect(targets[1].prompt).not.toBe(targets[0].prompt)
        removeAt(bag, blocker)
        expect(items.activateInteraction(key)).toBe(true)
        expect(items.activateInteraction(key)).toBe(false)
        expect(refresh).toHaveBeenCalledOnce()
        expect(bag.stacks[0]).toMatchObject({defId: 'material_stone', count: 4})
        expect(item.mesh.parent).toBeNull()
        expect(items.getAll()).toHaveLength(0)
    } finally {
        items.panel.destroy()
        shared.eventQueue.free()
        shared.world.free()
    }
})
