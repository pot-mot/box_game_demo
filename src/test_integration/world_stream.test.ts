import RAPIER from '@dimforge/rapier3d-compat'
import {Group, Vector3} from 'three'
import {createWorldMeshRenderer, type MeshJob} from '../entity/building_generator/render/chunk_renderer.ts'
import {createWorldColliderManager} from '../entity/building_generator/physics/colliders.ts'
import {createStreamChunk} from '../modes/play/streaming/chunk.ts'
import {expect, it, vi} from 'vitest'
import {createRegionStream, planDemand, regionId, worldPosition, createWorldCoordinates, planWorld,
    freezeRegions, type Tier} from '../world'
import {createPlayStream} from '../modes/play/streaming'
import {executeTask} from '../modes/play/streaming/tasks.ts'
import {CHUNK_VOLUME} from '../entity/building_generator/constants.ts'
import {createMemoryWorldStore} from '../save_load/world_storage'
import {regionCodec} from '../save_load/region_codec.ts'
import {saveCheckpoint} from '../modes/play/world_archive.ts'

const origin = worldPosition(128, 0, 128)
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const request = planDemand(256, [{from: origin, tier: 'active', radius: 1}])

it('飞行与弹丸扫过负区及拐角，退场滞回不影响首次进入', () => {
    const line = planDemand(256, [{from: worldPosition(-500, 0, 1), to: worldPosition(500, 0, 1),
        tier: 'active', radius: 2}])
    expect(line.map(d => regionId(d.key)).sort()).toEqual(['-1,-1', '-1,0', '-2,-1', '-2,0', '0,-1', '0,0', '1,-1', '1,0'])
    const focus = [{from: worldPosition(260, 0, 100), tier: 'active', radius: 1}] as const
    expect(planDemand(256, focus)).toHaveLength(1)
    expect(planDemand(256, focus, new Map([['0,0', 'active']]))).toHaveLength(2)
})

it('取消后重入，迟到结果只释放不挂载，写回失败保留数据再重试', async () => {
    const released: number[] = []
    const mounted: number[] = []
    let late: (() => void) | undefined
    let dirty = false, fail = true
    const stream = createRegionStream<{id: number}>({
        load: async (_, id) => {
            if (id === 1) await new Promise<void>(resolve => { late = resolve })
            return {id}
        },
        transition: (d, _, tier) => { if (tier === 'active') mounted.push(d.id) },
        dirty: () => dirty,
        flush: async () => {
            if (fail) throw new Error('配额不足')
            dirty = false
        },
        release: d => released.push(d.id),
    })
    stream.step(request)
    stream.step([])
    stream.step(request)
    late?.()
    await tick()
    stream.step(request)
    expect(mounted).toEqual([2])
    expect(released).toEqual([1])
    dirty = true
    stream.step([])
    await tick()
    expect(stream.step([]).paused).toBe(true)
    expect(stream.drained).toBe(false)
    fail = false
    stream.retry(request[0].key)
    stream.step([])
    stream.step(request)
    await tick()
    expect(mounted).toEqual([2, 2])
    stream.step([])
    expect(stream.drained).toBe(true)
    expect(released).toEqual([1, 2])
})

it('九区往返，传送需等待落点就绪，返回后卸载，挂载使用最新原点', async () => {
    const store = createMemoryWorldStore('test')
    const plan = planWorld({worldId: 'test', regionSize: 256, seed: 1, startNodeId: 'castle',
        nodes: [{nodeId: 'castle', anchor: origin, sockets: [], bounds: {minX: -256, minZ: -256, maxX: 512, maxZ: 512}}],
        connections: [], heightAt: () => 0})
    const world = await freezeRegions({plan, explored: new Set(), generatorVersion: 'a', records: new Map()}, regionCodec)
    await saveCheckpoint(store, {world, progress: {anchor: origin, clock: 0, teleports: [],
        player: {position: origin, state: {}, inventory: [], equipment: [], facing: 0}}}, 0, 'save')
    const coords = createWorldCoordinates(vi.fn())
    const tiers = new Map<string, Tier>()
    const close = vi.fn()
    const mounted: number[] = []
    const stream = createPlayStream(store, coords, {
        transition: (d, _, tier) => {
            tiers.set(regionId(d.snapshot.metadata.region.key), tier)
            if (tier === 'active') mounted.push(coords.toRuntime(origin).x)
        },
        dirty: () => false, flush: vi.fn(), release: d => tiers.delete(regionId(d.snapshot.metadata.region.key)),
    }, {run: executeTask, close})
    const target = worldPosition(384, 0, 384)
    expect(stream.canTeleport(target, () => true)).toBe(false)
    stream.update(origin, origin, [], target)
    coords.rebaseIfNeeded({space: 'runtime', x: 2048, y: 0, z: 0})
    for (const point of [origin, target, origin]) {
        for (let i = 0; i < 10; i++) {
            stream.update(point, point, [], target)
            await tick()
        }
        expect(stream.canTeleport(target, () => true)).toBe(true)
        expect(stream.canTeleport(target, () => false)).toBe(false)
        expect(stream.canTravel(point, point, 1)).toBe(true)
        expect(tiers.get('0,0')).toBe(point === origin ? 'active' : 'distant')
    }
    for (let i = 0; i < 10 && !stream.drain(); i++) await tick()
    expect(mounted[0]).toBe(-1920)
    expect(close).toHaveBeenCalledOnce()
    expect(tiers.size).toBe(0)
})

it('跨区相邻块剔除内部面，编辑后拒绝迟到的旧网格，碰撞走廊在镜头外仍然有效', async () => {
    const parent = new Group()
    const camera = new Vector3(256, 0, 0)
    const chunks = new Map([['15,0,0', new Uint8Array(CHUNK_VOLUME).fill(1)],
        ['16,0,0', new Uint8Array(CHUNK_VOLUME).fill(1)]])
    const dirty = new Set<string>()
    const renderer = createWorldMeshRenderer(parent, chunks, dirty)
    const signals: AbortSignal[] = []
    const job: MeshJob = async (world, chunk, neighbors, signal) => {
        signals.push(signal)
        expect(neighbors.size).toBe(2)
        const result = await executeTask({kind: 'mesh', region: String(world), generation: 1, revision: 1,
            chunk, chunks: neighbors})
        if (result.kind !== 'mesh') throw new Error('任务结果错误')
        return result.mesh
    }
    renderer.update(camera, job)
    dirty.add('15,0,0')
    renderer.update(camera, job)
    expect(signals[0].aborted).toBe(true)
    await tick()
    renderer.update(camera, job)
    expect(renderer.getPickMeshes().map(m => m.geometry.index?.count)).toEqual([30, 30])
    renderer.dispose()
    await RAPIER.init()
    const world = new RAPIER.World({x: 0, y: -10, z: 0})
    try {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
        const manager = createWorldColliderManager(world, body, chunks)
        const path = [{from: {x: 240, y: 2, z: 1}, to: {x: 274, y: 2, z: 1}, radius: 1}]
        expect(manager.prepare(parent, path, dirty)).toBe(false)
        expect(manager.prepare(parent, path, dirty)).toBe(true)
        manager.update(new Vector3(), dirty)
        expect(body.numColliders()).toBe(2)
        manager.prepare(parent, [], dirty)
        manager.update(new Vector3(), dirty)
        expect(body.numColliders()).toBe(0)
    } finally {
        world.free()
    }
})

it('网格任务生成独立的渲染与三角碰撞数组，保留权威体素', async () => {
    const voxels = new Uint8Array(CHUNK_VOLUME).fill(1)
    const result = await executeTask({region: '0,0', generation: 1, revision: 2, kind: 'mesh',
        chunk: [0, 0, 0], chunks: new Map([['0,0,0', voxels]])})
    if (result.kind !== 'mesh') throw new Error('结果类型错误')
    expect(result.mesh?.indices.length).toBe(36)
    expect(voxels.byteLength).toBe(CHUNK_VOLUME)
    await RAPIER.init()
    const world = new RAPIER.World({x: 0, y: -10, z: 0})
    const parent = new Group()
    try {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
        const chunk = createStreamChunk(result.mesh!, parent, world, body)
        chunk.update('active')
        expect(parent.children[0].castShadow).toBe(true)
        expect(body.numColliders()).toBe(1)
        chunk.update('visible', true)
        expect(parent.children[0].castShadow).toBe(false)
        expect(body.numColliders()).toBe(1)
        chunk.update('distant')
        expect(parent.children).toHaveLength(0)
        expect(body.numColliders()).toBe(0)
        chunk.update('active')
        chunk.dispose()
        expect(body.numColliders()).toBe(0)
    } finally {
        world.free()
    }
})
