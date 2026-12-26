import {nextTick} from 'vue'
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest'
import {Raycaster, Scene, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../physics/world.ts'
import {collectWorldState} from '../../save_load/serialize.ts'
import {loadWorldFromData} from '../../save_load/deserialize.ts'
import {createOwnershipStore} from '../../types/ownership_store.ts'
import type {EntityInfoSource} from '../common/types/entity_info.ts'
import {setupSlopeBlocks} from './physics/world.ts'
import {parseSaveData} from '../../save_load/validation.ts'
import {DEFAULT_SLOPE_BLOCK_CONFIG, SlopeBlockConfigSchema} from './validation.ts'

const canvasCtxStub = (): Record<string, unknown> => ({
    strokeStyle: '', fillStyle: '', lineWidth: 0,
    save: () => {}, restore: () => {}, translate: () => {}, beginPath: () => {},
    closePath: () => {}, moveTo: () => {}, lineTo: () => {}, arc: () => {},
    stroke: () => {}, fill: () => {}, fillRect: () => {},
})
const originalGetContext = HTMLCanvasElement.prototype.getContext

beforeAll(async () => {
    await RAPIER.init()
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value: () => canvasCtxStub(), configurable: true, writable: true,
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterAll(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value: originalGetContext, configurable: true, writable: true,
    })
})

describe('预制斜面块', () => {
    it.each(['x', 'z'] as const)('沿 %s 起坡时，从上方可以命中坡面的两个三角形', axis => {
        const ctx = setupSlopeBlocks(new Scene(), createSharedWorld())
        const {mesh} = ctx.add({...DEFAULT_SLOPE_BLOCK_CONFIG, size: 4, axis}, 0, 0, 0)
        mesh.updateMatrixWorld()
        for (const x of [1, 3]) {
            const ray = new Raycaster(new Vector3(x, 5, 2), new Vector3(0, -1, 0))
            const hits = ray.intersectObject(mesh, false)
            expect(hits).toHaveLength(1)
            expect(hits[0].point.y).toBeCloseTo(axis === 'x' ? x : 2)
            expect(hits[0].face?.normal.y).toBeCloseTo(Math.SQRT1_2)
        }
    })

    it.each([2, 3] as const)('1:%i 缓坡的视觉与碰撞高度一致，横向宽度独立', runRatio => {
        const ctx = setupSlopeBlocks(new Scene(), createSharedWorld())
        for (const axis of ['x', 'z'] as const) {
            const {mesh, collider} = ctx.add({...DEFAULT_SLOPE_BLOCK_CONFIG, size: 4, width: 6, axis, runRatio}, 0, 0, 0)
            const origin = new Vector3(axis === 'x' ? 3 * runRatio : 5, 5, axis === 'z' ? 3 * runRatio : 5)
            const down = new Vector3(0, -1, 0)
            const [hit] = new Raycaster(origin, down).intersectObject(mesh, false)
            expect(hit.point.y).toBeCloseTo(3)
            expect(collider.castRay(new RAPIER.Ray(origin, down), 10, true)).toBeCloseTo(2)
            expect(mesh.geometry.boundingBox?.max[axis === 'x' ? 'z' : 'x']).toBe(6)
        }
    })

    it('旧档缺少坡度或坡度非法时保留原来的等高等长坡面', () => {
        for (const runRatio of [undefined, 0, 4, '2']) {
            const config = SlopeBlockConfigSchema.parse({size: 4, runRatio})
            expect(config.runRatio ?? 1).toBe(1)
        }
    })

    it('编辑反向坡道宽度时保留高度、坡度与偏航', async () => {
        const ctx = setupSlopeBlocks(new Scene(), createSharedWorld())
        const entity = ctx.add({...DEFAULT_SLOPE_BLOCK_CONFIG, size: 4, runRatio: 2}, 0, 0, 0, {x: 0, y: 1, z: 0, w: 0})
        ctx.select(entity.id)
        const host = document.createElement('div')
        ctx.panel.render(host)
        await nextTick()
        const input = host.querySelector<HTMLInputElement>('#slope-block-width')!
        expect(input.value).toBe('4')
        input.value = '7'
        input.dispatchEvent(new Event('input'))
        host.querySelector<HTMLButtonElement>('.dc-actions .dc-btn--primary')!.click()
        expect(entity.mesh.geometry.boundingBox?.max.toArray()).toEqual([8, 4, 7])
        expect(Math.abs(entity.mesh.quaternion.y)).toBeCloseTo(1)
        ctx.panel.destroy()
    })

    it('几何为整数边长三角柱，配置更新后重建', () => {
        const ctx = setupSlopeBlocks(new Scene(), createSharedWorld())
        const entity = ctx.add(DEFAULT_SLOPE_BLOCK_CONFIG, 1, 2, 3)
        const box = entity.mesh.geometry.boundingBox
        expect(box).not.toBeNull()
        expect(box!.max.x - box!.min.x).toBeCloseTo(DEFAULT_SLOPE_BLOCK_CONFIG.size)
        expect(box!.max.y - box!.min.y).toBeCloseTo(DEFAULT_SLOPE_BLOCK_CONFIG.size)
        expect(box!.max.z - box!.min.z).toBeCloseTo(DEFAULT_SLOPE_BLOCK_CONFIG.size)

        ctx.updateConfig(entity.id, {...DEFAULT_SLOPE_BLOCK_CONFIG, size: 4, axis: 'z'})
        const next = entity.mesh.geometry.boundingBox
        expect(next!.max.x - next!.min.x).toBeCloseTo(4)
        expect(next!.max.z - next!.min.z).toBeCloseTo(4)
    })

    it('存档往返保留配置与变换', () => {
        const ctx = setupSlopeBlocks(new Scene(), createSharedWorld())
        const ownership = createOwnershipStore()
        const entity = ctx.add({size: 2, axis: 'z', material: 'brick', runRatio: 3, width: 5}, 2, 1, 4)
        ctx.setTransform(entity.id, {x: 2, y: 1, z: 4}, {x: 0, y: 90, z: 0})
        ownership.set({type: 'slope_block', runtimeId: entity.id}, {dioramaId: 'd1', nodeId: 'n1'})
        const systems = new Map<string, EntityInfoSource>([['slope_block', ctx]])
        const data = collectWorldState(systems, [], 'edit', undefined, undefined, undefined, ownership)
        expect(data.entities.some(item => item.type === 'slope_block')).toBe(true)

        const ctx2 = setupSlopeBlocks(new Scene(), createSharedWorld())
        const ownership2 = createOwnershipStore()
        const systems2 = new Map<string, EntityInfoSource>([['slope_block', ctx2]])
        loadWorldFromData(parseSaveData(data).data, systems2, [], ownership2)
        const restored = ctx2.getAll()[0]
        expect(restored.config).toEqual(entity.config)
        expect(restored.mesh.position.x).toBeCloseTo(2)
        expect(restored.mesh.position.z).toBeCloseTo(4)
        expect(ownership2.get({type: 'slope_block', runtimeId: restored.id})).toEqual({dioramaId: 'd1', nodeId: 'n1'})
    })
})
