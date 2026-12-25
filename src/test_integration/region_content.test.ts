import {expect, it, vi} from 'vitest'
import {applyChanges, compactRegion, diffRecords, extendRegions, freezeRegions, planWorld, readRegion, regionId, worldPosition,
    type RegionRecord, type WorldNode} from '../world'
import {CHUNK_VOLUME} from '../entity/building_generator/constants.ts'
import {decodeRle, encodeRle} from '../entity/building_generator/grid/rle.ts'
import {entityRecord, freezeGeneratedWorld, readRegionContent, restoreGeneratedWorld, voxelRecord} from '../modes/play/region_content.ts'
import {regionCodec} from '../save_load/region_codec.ts'

const castle: WorldNode = {
    nodeId: 'castle', anchor: worldPosition(0, 1, 0), bounds: {minX: -16, minZ: -16, maxX: 16, maxZ: 16},
    sockets: [{id: 'east', dir: '+x', position: [16, 0, 4], width: 4}],
}
const plan = planWorld({worldId: 'alpha', regionSize: 32, seed: 4, nodes: [castle],
    startNodeId: 'castle', connections: [], heightAt: () => 1})
const explored = new Set(['-1,-1'])
const marker: RegionRecord = {id: 'guard', kind: 'death', json: '{"dead":true}'}
const camp: RegionRecord = {id: 'camp', kind: 'camp', json: '{"cleared":true}'}

it('增删改、乐观版本和按块读取，压实后保留永久记录及旧恢复版本', async () => {
    const batch = await freezeRegions({plan, explored, generatorVersion: 'one',
        records: new Map([['-1,-1', [marker, camp, {id: 'door', kind: 'entity', json: '{}'}]]])}, regionCodec)
    const first = batch.regions[0]
    const decompress = vi.fn(regionCodec.decompress)
    expect(await readRegion(first, {...regionCodec, decompress}, new Set(['guard']))).toEqual([marker])
    expect(decompress).toHaveBeenCalledTimes(1)
    const second = applyChanges(first, 1, [
        {op: 'delete', id: 'door'}, {op: 'put', record: {id: 'state', kind: 'simulation', json: '{"time":1}'}},
    ])
    expect(second.base).toBe(first.base)
    const third = applyChanges(second, 2, [{op: 'put', record: {id: 'state', kind: 'simulation', json: '{"time":2}'}}])
    expect(third.delta.changes).toHaveLength(2)
    expect(diffRecords(await readRegion(first, regionCodec), await readRegion(third, regionCodec))).toEqual(third.delta.changes)
    expect(() => applyChanges(third, 2, [])).toThrow('冲突')
    const packed = await compactRegion(third, regionCodec)
    expect(packed.delta.changes).toHaveLength(0)
    expect(await readRegion(packed, regionCodec)).toEqual([camp, marker, {id: 'state', kind: 'simulation', json: '{"time":2}'}])
    expect((await readRegion(first, regionCodec)).some(r => r.id === 'door')).toBe(true)
    await expect(readRegion({...packed, delta: third.delta}, regionCodec)).rejects.toThrow('版本')
    const damaged = structuredClone([...packed.base])
    damaged[0] = damaged[1]
    await expect(readRegion({...packed, base: damaged}, regionCodec)).rejects.toThrow()
})

it('旧王城片段与新村落共同占用未探索区，原探索区和已提交边界保持不变', async () => {
    const previous = await freezeRegions({plan, generatorVersion: 'one', explored, records: new Map([['0,0', [marker]]])}, regionCodec)
    const village: WorldNode = {nodeId: 'village', anchor: worldPosition(26, 0, 4),
        bounds: {minX: 24, maxX: 30, minZ: 2, maxZ: 6}, sockets: [{id: 'west', position: [-2, 0, 0], dir: '-x', width: 4}]}
    const next = await extendRegions(previous, {
        nodes: [village], generatorVersion: 'two', heightAt: () => 42,
        connections: [{connectionId: 'gate', kind: 'road', width: 2, clearance: 3,
            from: {nodeId: 'castle', socketId: 'east'}, to: {nodeId: 'village', socketId: 'west'}}],
        explored: new Set(['0,0']), records: new Map([['0,0', [camp]]]),
    }, regionCodec)
    expect(next.regions[0]).toBe(previous.regions[0])
    const region = next.regions.find(r => regionId(r.metadata.region.key) === '0,0')!
    expect(region.metadata.region.fragments.map(f => f.nodeId)).toEqual(['castle', 'village'])
    expect(region.metadata.directory.find(d => d.id === 'guard')?.generatorVersion).toBe('one')
    expect(region.metadata.directory.find(d => d.id === 'camp')?.generatorVersion).toBe('two')
    expect(await readRegion(region, regionCodec)).toEqual(expect.arrayContaining([marker, camp]))
    for (const id of previous.regions[0].metadata.region.boundaryIds) {
        expect(next.plan.boundaries.find(b => b.id === id)).toEqual(plan.boundaries.find(b => b.id === id))
    }
    await expect(extendRegions(previous, {nodes: [], connections: [], generatorVersion: 'two', explored,
        heightAt: () => 0, records: new Map([['-1,-1', [camp]]])}, regionCodec)).rejects.toThrow('已探索')
})

it('通过预留边界扩展新区，拒绝重叠预留空间或试图在旧边界凿出新路', async () => {
    const inside = {rx: 0, rz: 0}, outside = {rx: 1, rz: 0}
    const reserved = planWorld({worldId: 'alpha', regionSize: 32, seed: 4, nodes: [castle],
        startNodeId: 'castle', connections: [], heightAt: () => 1,
        frontier: [{inside, outside, crossings: [{connectionId: 'exit', offset: 6, elevation: 2, width: 2, kind: 'bridge'}]}]})
    const previous = await freezeRegions({plan: reserved, generatorVersion: 'one', explored, records: new Map()}, regionCodec)
    const node: WorldNode = {nodeId: 'village', anchor: worldPosition(44, 1, 4),
        bounds: {minX: 40, maxX: 48, minZ: 2, maxZ: 6}, sockets: [{id: 'west', position: [-4, 0, 0], dir: '-x', width: 4}]}
    const expansion = {
        nodes: [node], generatorVersion: 'two', heightAt: () => 10, records: new Map<string, RegionRecord[]>(),
        explored: new Set(['1,0']), connections: [{connectionId: 'exit', kind: 'bridge' as const, width: 2, clearance: 3,
            from: {nodeId: 'castle', socketId: 'east'}, to: {nodeId: 'village', socketId: 'west'}}],
    }
    const next = await extendRegions(previous, expansion, regionCodec)
    const road = next.plan.regions.flatMap(r => r.sections)
    expect(road[0].end).toEqual(worldPosition(32, 2, 6))
    expect(road[1].start).toEqual(road[0].end)
    await expect(extendRegions(previous, {...expansion, nodes: [{...node, bounds: castle.bounds}]}, regionCodec)).rejects.toThrow('重叠')
    await expect(extendRegions(previous, {...expansion, connections: [{...expansion.connections[0], connectionId: 'other'}]}, regionCodec)).rejects.toThrow('冲突')
})

it('非对齐旋转建筑跨四区，局部体素变更只覆盖所在片段，普通实体共享单一定义', async () => {
    const values = new Uint8Array(CHUNK_VOLUME).fill(1)
    const item = {type: 'item', config: {defId: 'material_stone', count: 2}, position: [1, 0, 1], quaternion: [0, 0, 0, 1]} as const
    const frozen = await freezeGeneratedWorld(plan, 'v1', [
        {id: 'wall', entity: {type: 'building_generator', worlds: [{origin: [-8, 0, 8], yawQuarter: 1,
            palette: ['rock', 'wood'], props: [], chunks: [{key: [0, 0, 0], rle: encodeRle(values)}]}]}},
        {id: 'drop', entity: {...item, position: [...item.position], quaternion: [...item.quaternion]}, bounds: castle.bounds},
    ], explored)
    expect(frozen.regions.flatMap(r => r.metadata.directory).filter(d => d.kind === 'voxel')).toHaveLength(4)
    const local = await readRegionContent(frozen, '-1,-1')
    expect(local.filter(r => r.kind === 'entity')).toHaveLength(2)
    expect(local.filter(r => r.kind === 'voxel')).toHaveLength(1)
    const original = await restoreGeneratedWorld(frozen)
    expect(original.entities.filter(e => e.type === 'item')).toHaveLength(1)
    const wall = original.entities.find(e => e.type === 'building_generator')!
    expect(wall.worlds[0].chunks[0].rle).toBe(encodeRle(values))
    const replacement = new Uint8Array(CHUNK_VOLUME)
    replacement[0] = 2
    const regions = frozen.regions.map(r => {
        const id = regionId(r.metadata.region.key)
        if (id === '-1,0') return applyChanges(r, 1, [{op: 'put', record: voxelRecord('wall', 0, [0, 0, 0], replacement)}])
        if (id === '0,0') return applyChanges(r, 1, [{op: 'put', record: entityRecord('drop',
            {...item, position: [...item.position], quaternion: [...item.quaternion], config: {...item.config, count: 8}})}])
        return r
    })
    const restored = await restoreGeneratedWorld({...frozen, regions})
    const changed = restored.entities.find(e => e.type === 'building_generator')!
    const data = decodeRle(changed.worlds[0].chunks[0].rle, CHUNK_VOLUME)!
    expect(data[0]).toBe(2)
    expect(data[1]).toBe(0)
    expect(data[15]).toBe(1)
    expect(restored.entities.find(e => e.type === 'item')?.config.count).toBe(8)
})
