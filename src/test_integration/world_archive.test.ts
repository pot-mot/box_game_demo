import {expect, it, vi} from 'vitest'
import {IDBFactory, IDBKeyRange} from 'fake-indexeddb'
import {applyChanges, freezeRegions, planWorld, readRegion, worldPosition, type RegionRecord} from '../world'
import {regionCodec} from '../save_load/region_codec.ts'
import {createMemoryWorldStore, createStore, fingerprint} from '../save_load/world_storage'
import {indexedDriver} from '../save_load/world_storage/indexed_db.ts'
import {archiveSchema} from '../save_load/world_storage/schema.ts'
import {entityRecord, restoreGeneratedWorld} from '../modes/play/region_content.ts'
import {exportWorld, importWorld, loadCheckpoint, loadStoredRegion, migrateEntity, saveCheckpoint} from '../modes/play/world_archive.ts'

const anchor = worldPosition(0, 1, 0)
const safe = (p: typeof anchor) => p.y > 0
const progress = {clock: 6, anchor, teleports: ['camp'], player: {
    position: worldPosition(1, -1, 0), facing: 1, state: {hp: 20}, equipment: [], inventory: ['sword'],
}}
const plan = planWorld({worldId: 'castle', seed: 2, regionSize: 16, startNodeId: 'gate',
    nodes: [{nodeId: 'gate', anchor, bounds: {minX: -1, minZ: 0, maxX: 4, maxZ: 2}, sockets: []}],
    heightAt: () => 1, connections: []})
const marker: RegionRecord = {id: 'old', kind: 'death', json: '{"dead":true}'}
const freeze = (records = [marker]) => freezeRegions({plan, generatorVersion: 'removed',
    explored: new Set(['-1,0']), records: new Map([['-1,0', records]])}, regionCodec)

it('真实掉落物迁移与归属索引同步，拾取后只有背包保留物品', async () => {
    const store = createMemoryWorldStore('castle')
    const stone = {defId: 'material_stone', count: 2}
    const drop = (x: number) => entityRecord('stone', {type: 'item', position: [x, 0, 0],
        quaternion: [0, 0, 0, 1], config: stone})
    const world = await freeze([drop(-1)])
    await saveCheckpoint(store, {world, progress}, 0, 'generate')
    const left = applyChanges(world.regions[0], 1, [{op: 'delete', id: drop(-1).id}])
    const right = applyChanges(world.regions[1], 1, [{op: 'put', record: drop(1)}])
    await migrateEntity(store, left.metadata.region.key, right.metadata.region.key, drop(1), 'move', 1)
    await expect(migrateEntity(store, left.metadata.region.key, right.metadata.region.key, drop(1), 'other', 1))
        .rejects.toMatchObject({name: 'conflict'})
    const owner = 'owner/' + drop(1).id
    const moved = await store.read()
    expect(moved.values.get(owner)).toBe('"0,0"')
    expect(moved.versions.get(owner)).toBe(2)
    expect((await restoreGeneratedWorld((await loadCheckpoint(store, safe)).world)).entities).toHaveLength(1)
    const picked = applyChanges(right, 2, [{op: 'delete', id: drop(1).id}])
    const next = {world: {plan, regions: [left, picked]}, progress: {...progress, player: {...progress.player,
        inventory: [...progress.player.inventory, stone]}}}
    await saveCheckpoint(store, next, 2, 'pickup')
    await expect(saveCheckpoint(store, next, 2, 'pickup')).rejects.toMatchObject({name: 'conflict'})
    const loaded = await loadCheckpoint(store, safe)
    expect((await restoreGeneratedWorld(loaded.world)).entities).toHaveLength(0)
    expect((await store.read()).values.has(owner)).toBe(false)
    expect(loaded.progress.player.inventory).toEqual(['sword', stone])
})

it('数据库中差量按键更新，不重写基础块，归档保留差量且不安全位置回落到已验证锚点', async () => {
    const driver = await indexedDriver('castle', new IDBFactory(), IDBKeyRange)
    const store = createStore('castle', driver)
    const world = await freeze()
    await saveCheckpoint(store, {world, progress}, 0, 'generate')
    const [first, second] = world.regions
    const changed = applyChanges(first, 1, [{op: 'delete', id: 'old'}])
    await saveCheckpoint(store, {progress, world: {plan, regions: [changed, second]}}, 1, 'remove')
    const view = await store.read()
    expect(view.versions.get('base/-1,0/old')).toBe(1)
    expect(view.versions.get('change/-1,0/old')).toBe(2)
    expect(view.versions.get('metadata/0,0')).toBe(1)
    const target = createMemoryWorldStore('castle')
    await importWorld(target, await exportWorld(store), 0, 'import', safe)
    expect((await loadCheckpoint(target, safe)).progress.player.position).toEqual(anchor)
    expect((await loadStoredRegion(target, first.metadata.region.key)).snapshot).toEqual(changed)
    await expect(loadCheckpoint(target, () => false)).rejects.toMatchObject({name: 'corrupt'})
    await driver.run(true, async tx => tx.put('data', 'change/-1,0/old', 'broken'))
    const recovered = await loadCheckpoint(store, safe)
    expect(recovered.recovered).toBe(true)
    expect(await readRegion(recovered.world.regions[0], regionCodec)).toEqual([marker])
    await driver.run(true, async tx => tx.remove('data', 'base/-1,0/old'))
    await expect(loadCheckpoint(store, safe)).rejects.toMatchObject({name: 'corrupt'})
    expect((await loadStoredRegion(store, second.metadata.region.key)).snapshot).toEqual(second)
    await expect(saveCheckpoint(store, {world, progress}, 3, 'overwrite')).rejects.toMatchObject({name: 'corrupt'})
    store.close()
})

it('缺块、错误边界、未知格式、重复键及导入期间的并发提交均不能覆盖旧档', async () => {
    const store = createMemoryWorldStore('castle')
    const world = await freeze()
    await saveCheckpoint(store, {world, progress}, 0, 'generate')
    const raw = await exportWorld(store)
    const archive = archiveSchema.parse(JSON.parse(raw) as unknown)
    const before = await store.read()
    const partial = {plan: {...plan, regions: plan.regions.slice(1)}, regions: world.regions.slice(1)}
    await expect(saveCheckpoint(store, {world: partial, progress}, 1, 'partial')).rejects.toThrow()
    const rewritten = await freeze([{...marker, json: '{"dead":false}'}])
    await expect(saveCheckpoint(store, {world: rewritten, progress}, 1, 'rewrite')).rejects.toMatchObject({name: 'conflict'})
    for (const prefix of ['base/', 'boundary/', 'metadata/']) {
        const payload = {format: archive.format, commit: archive.commit, worldId: archive.worldId,
            entries: archive.entries.filter(([k]) => !k.startsWith(prefix))}
        const bad = JSON.stringify({...payload, checksum: fingerprint(JSON.stringify(payload))})
        await expect(importWorld(store, bad, 1, 'bad', safe)).rejects.toThrow()
    }
    for (const bad of [{...archive, format: 2}, {...archive, entries: [...archive.entries, archive.entries[0]]}]) {
        await expect(importWorld(store, JSON.stringify(bad), 1, 'bad', safe)).rejects.toThrow()
    }
    expect(await store.read()).toEqual(before)
    const pending = importWorld(store, raw, 1, 'stale', safe)
    await store.commit({operation: 'advance', edits: [{key: 'clock', expected: 1, value: '7'}]})
    await expect(pending).rejects.toMatchObject({name: 'conflict'})
    expect((await loadCheckpoint(store, safe)).progress.clock).toBe(7)
})

it('单个实体非法时跳过并汇总，其他实体继续恢复', async () => {
    const good = entityRecord('a', {type: 'item', position: [-1, 0, 0], quaternion: [0, 0, 0, 1],
        config: {defId: 'material_stone', count: 2}})
    const bad = {kind: 'entity', id: JSON.stringify(['entity', 'b']), json: '{"type":"removed"}'} as const
    const notify = vi.fn(async () => {})
    const data = await restoreGeneratedWorld(await freeze([good, bad]), notify)
    expect(data.entities).toHaveLength(1)
    expect(notify).toHaveBeenCalledWith([expect.objectContaining({index: 1, type: 'removed'})])
})
