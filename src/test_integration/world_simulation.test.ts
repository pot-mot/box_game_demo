import {expect, it} from 'vitest'
import {advanceSimulation, createSimulation, freezeRegions, planWorld, readRegion, recordDeath, setExposure,
    setSafety, spawnKey, worldPosition, type CampAnchor} from '../world'
import {SIMULATION} from '../world/constants.ts'
import {regionCodec} from '../save_load/region_codec.ts'
import {createMemoryWorldStore} from '../save_load/world_storage'
import {stormveilGuardConfig} from '../composition/diorama/recipes/stormveil/constants.ts'
import {entityRecord, restoreGeneratedWorld} from '../modes/play/region_content.ts'
import {commitRegionEvent, simulationRecord} from '../modes/play/region_simulation.ts'
import {exportWorld, importWorld, loadCheckpoint, migrateEntity, saveCheckpoint} from '../modes/play/world_archive.ts'
import {parseSaveData} from '../save_load/validation.ts'
import type {SavableCharacter, SavableItem} from '../save_load/types.ts'

const position = worldPosition(1, 0, 1)
const anchor: CampAnchor = {id: 'west', position, kind: 'patrol', members: ['archer', 'guard']}
const anchors = [anchor, {...anchor, id: 'east', position: worldPosition(10, 0, 1)}]
const key = spawnKey('castle', 'gate', 'guard')
const query = {seed: 42, world: 'castle', region: '0,0', time: 1000, exposed: false, available: () => true, now: () => 0}
const member = (a: CampAnchor, i: number): SavableCharacter => ({
    type: 'character', config: stormveilGuardConfig(), health: 50, quaternion: [0, 0, 0, 1],
    position: [a.position.x + i, 0, 1],
})

it('未探索、可见、占用和地形失效均不生成，离屏重新计时，死亡后不会复活', () => {
    const initial = createSimulation([key], anchors)
    expect(advanceSimulation(setExposure(initial, 0, false), query).processed).toBe(0)
    const cleared = recordDeath(setExposure(initial, 0, true, true), key, 1)
    expect(cleared.status).toBe('cleared')
    const away = setExposure(setSafety(cleared, true), 2, false)
    expect(away.status).toBe('safe')
    expect(advanceSimulation(away, {...query, available: () => false}).created).toEqual([])
    const visible = advanceSimulation(away, {...query, exposed: true})
    expect(visible.processed).toBe(0)
    expect(visible.state.nextEventAt).toBeUndefined()
    const again = setExposure(visible.state, query.time, false)
    expect(advanceSimulation(again, query).processed).toBe(0)
    expect(again.deadEntityIds).toEqual([key])
    expect(() => setExposure(again, 0, false)).toThrow()
})

it('长时间离屏按数量和耗时分批，恢复游标后的确定性结果与不间断补算一致', () => {
    const away = setExposure(setExposure(createSimulation([], anchors), 0, true, true), 0, false)
    const long = {...query, time: 30000}
    let now = 0
    const first = advanceSimulation(away, {...long, now: () => now += SIMULATION.milliseconds})
    expect(first.processed).toBe(1)
    expect(first.pending).toBe(true)
    expect(first.state.lastSimulatedAt).toBe(SIMULATION.interval)
    expect(advanceSimulation(away, long).processed).toBe(SIMULATION.batch)
    const finish = (start: typeof away) => {
        let result = advanceSimulation(start, long)
        while (result.pending) result = advanceSimulation(result.state, long)
        return result.state
    }
    const end = finish(structuredClone(first.state))
    expect(end).toEqual(finish(away))
    expect(end.camps).toHaveLength(SIMULATION.maxCamps)
    expect(advanceSimulation(end, long).processed).toBe(0)
    expect(end.camps[1].createdAt - end.camps[0].createdAt).toBeGreaterThanOrEqual(SIMULATION.cooldown)
})

it('越区击杀原子移除、掉落和死亡，部分清剿、再占领与归档往返不重复', async () => {
    const store = createMemoryWorldStore('castle')
    const home = {rx: 0, rz: 0}, other = {rx: 1, rz: 0}
    const plan = planWorld({worldId: 'castle', regionSize: 16, seed: 42, startNodeId: 'gate', nodes: [{
        nodeId: 'gate', anchor: position, bounds: {minX: 0, minZ: 0, maxX: 32, maxZ: 10}, sockets: [],
    }], connections: [], heightAt: () => 0})
    const state = setExposure(createSimulation([key], anchors), 0, true, true)
    const world = await freezeRegions({plan, generatorVersion: 'one', explored: new Set(['0,0']),
        records: new Map([['0,0', [simulationRecord(state), entityRecord(key, member(anchor, 0))]]])}, regionCodec)
    const progress = {clock: 0, anchor: position, teleports: [], nodes: [{nodeId: 'gate', bosses: ['boss'], tasks: [], unlocks: []}],
        player: {position, facing: 0, state: {}, equipment: [], inventory: []}}
    await saveCheckpoint(store, {world, progress}, 0, 'initial')
    await migrateEntity(store, home, other, entityRecord(key, {...member(anchor, 0), position: [17, 0, 1]}), 'cross', 1)
    const item: SavableItem = {type: 'item', position: [17, 0, 1], quaternion: [0, 0, 0, 1],
        config: {defId: 'material_stone', count: 2}}
    const death = {kind: 'death', current: other, id: key, drops: [item]} as const
    await expect(commitRegionEvent(store, home, death, 1, 1, 'kill')).rejects.toMatchObject({name: 'conflict'})
    const killed = await commitRegionEvent(store, home, {...death, bossNodeId: 'gate'}, 1, 2, 'kill')
    expect(killed.state.status).toBe('cleared')
    expect((await commitRegionEvent(store, home, death, 1, 3, 'repeat')).commit).toBe(3)
    const saved = await loadCheckpoint(store, () => true)
    expect((await readRegion(saved.world.regions[0], regionCodec)).some(r => r.kind === 'death')).toBe(true)
    expect((await restoreGeneratedWorld(saved.world)).entities).toEqual([item])
    await commitRegionEvent(store, home, {kind: 'exposure', explored: true, exposed: false}, 2, 3, 'exit')
    const prefetch = {kind: 'prefetch', member, exposed: false, now: () => 0, available: () => true} as const
    const first = await commitRegionEvent(store, home, prefetch, 601, 4, 'arrival')
    expect(first.state.status).toBe('contested')
    const [a, b] = first.state.camps[0].memberIds
    const partial = await commitRegionEvent(store, home, {...death, current: home, id: a, drops: []}, 602, 5, 'first')
    expect(partial.state.camps[0].cleared).toBe(false)
    const done = await commitRegionEvent(store, home, {...death, current: home, id: b, drops: []}, 603, 6, 'last')
    expect(done.state.camps[0].cleared).toBe(true)
    expect(done.state.status).toBe('cleared')
    const next = await commitRegionEvent(store, home, prefetch, 1203, 7, 'reoccupy')
    expect(next.state.camps[1].anchor.id).not.toBe(first.state.camps[0].anchor.id)
    const target = createMemoryWorldStore('castle')
    const raw = await exportWorld(store)
    await importWorld(target, raw, 0, 'restore', () => true)
    const reload = await loadCheckpoint(target, () => true)
    expect(reload.progress.nodes).toEqual([{...progress.nodes[0], bosses: ['boss', key]}])
    expect(reload.world).toEqual((await loadCheckpoint(store, () => true)).world)
    const entities = (await restoreGeneratedWorld(reload.world)).entities
    expect(entities.filter(e => e.type === 'character')).toHaveLength(2)
    expect(entities.filter(e => e.type === 'item')).toHaveLength(1)
})

it('旧档与非法演化字段安全降级，角色独立保留', () => {
    const saved = parseSaveData({version: 23, modeInfo: {play: {simulation: {clock: -1}}},
        entities: [{...member(anchor, 0), spawnId: 42}]})
    expect(saved.data.modeInfo?.play?.simulation).toBeUndefined()
    expect(saved.data.entities).toHaveLength(1)
    expect(saved.skipped).toEqual([])
})
