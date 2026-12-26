import {advanceSimulation, applyChanges, recordDeath, regionId, setExposure, setSafety,
    type CampAnchor, type RegionChange, type RegionKey, type RegionRecord, type RegionSimulationState,
    type WorldStore} from '../../world'
import {simulationSchema} from '../../save_load/simulation.ts'
import {nodeProgressSchema, snapshotSchema} from '../../save_load/world_storage/schema.ts'
import {failure} from '../../save_load/world_storage/driver.ts'
import type {SavableCharacter, SavableItem} from '../../save_load/types.ts'
import {entityRecord} from './region_content.ts'
import {loadStoredRegion} from './world_archive.ts'

export const simulationRecord = (state: RegionSimulationState): RegionRecord =>
    ({id: 'simulation', kind: 'simulation', json: JSON.stringify(simulationSchema.parse(state))})

type Event =
    | {kind: 'exposure'; exposed: boolean; explored: boolean}
    | {kind: 'safety'; safe: boolean}
    | {kind: 'death'; current: RegionKey; id: string; drops: readonly SavableItem[]; bossNodeId?: string}
    | {kind: 'prefetch'; exposed: boolean; available: (anchor: CampAnchor) => boolean
        member: (anchor: CampAnchor, index: number) => SavableCharacter; now: () => number}

/** 基于同一提交读取出生区和当前位置。提交成功后才把新游标和生成记录交给调用方。 */
export const commitRegionEvent = async (store: WorldStore, birth: RegionKey, event: Event,
    time: number, atCommit: number, operation: string) => {
    const home = regionId(birth)
    const current = event.kind === 'death' ? regionId(event.current) : home
    const source = await loadStoredRegion(store, birth, atCommit)
    const local = event.kind === 'death' && current !== home ? await loadStoredRegion(store, event.current, atCommit) : source
    const existing = source.records.find(r => r.id === 'simulation' && r.kind === 'simulation')
    if (!existing) throw failure('invalid')
    const before = simulationSchema.parse(JSON.parse(existing.json) as unknown)
    if (before.explored !== source.snapshot.metadata.explored) throw failure('corrupt')
    let state: RegionSimulationState = before
    let pending = false
    const rows = new Map<string, string | undefined>()
    const changes: RegionChange[] = []
    const remote: RegionChange[] = local === source ? changes : []
    const add = (id: string, entity: SavableItem | SavableCharacter) => {
        const record = entityRecord(id, entity)
        remote.push({op: 'put', record})
        rows.set('owner/' + record.id, JSON.stringify(current))
    }
    switch (event.kind) {
        case 'death': {
            if (before.deadEntityIds.includes(event.id)) return {state, pending, commit: atCommit}
            if (!before.threats.includes(event.id) && !before.camps.some(c => c.memberIds.includes(event.id))) {
                throw failure('invalid')
            }
            const id = JSON.stringify(['entity', event.id])
            if (!local.records.some(r => r.kind === 'entity' && r.id === id)) throw failure('conflict')
            state = recordDeath(before, event.id, time)
            changes.push({op: 'put', record: {kind: 'death', id: JSON.stringify(['death', event.id]),
                json: JSON.stringify({id: event.id, time, current})}})
            remote.push({op: 'delete', id})
            rows.set('owner/' + id, undefined)
            if (event.bossNodeId) {
                const node = 'node/' + event.bossNodeId
                const progress = 'progress/' + event.bossNodeId
                const view = await store.read({keys: [node, progress], atCommit})
                if (!view.values.has(node) || view.damaged.size) throw failure('corrupt')
                const raw = view.values.get(progress)
                const prior = raw ? nodeProgressSchema.parse(JSON.parse(raw) as unknown)
                    : {nodeId: event.bossNodeId, bosses: [], tasks: [], unlocks: []}
                rows.set(progress, JSON.stringify({...prior, bosses: [...new Set([...prior.bosses, event.id])]}))
            }
            event.drops.forEach((drop, index) => add(JSON.stringify(['drop', event.id, index]), drop))
            break
        }
        case 'exposure':
            state = setExposure(before, time, event.exposed, event.explored)
            break
        case 'safety':
            state = setSafety(before, event.safe)
            break
        case 'prefetch': {
            const batch = advanceSimulation(before, {...event, time, world: store.worldId, region: home,
                seed: source.snapshot.metadata.seed})
            state = batch.state
            pending = batch.pending
            for (const camp of batch.created) camp.memberIds.forEach((id, index) =>
                add(id, {...event.member(camp.anchor, index), spawnId: id}))
            break
        }
    }
    changes.push({op: 'put', record: simulationRecord(state)})
    const stage = (input: typeof source, edits: RegionChange[], explored: boolean) => {
        const {snapshot} = input
        const next = applyChanges(snapshot, snapshot.metadata.revision, edits, explored)
        const {metadata, delta} = snapshotSchema.parse(next)
        const id = regionId(metadata.region.key)
        const ids = delta.changes.map(c => c.op === 'put' ? c.record.id : c.id)
        rows.set('metadata/' + id, JSON.stringify(metadata))
        rows.set('delta/' + id, JSON.stringify({baseRevision: delta.baseRevision, ids}))
        const touched = new Set(edits.map(c => c.op === 'put' ? c.record.id : c.id))
        delta.changes.forEach((change, i) => {
            if (touched.has(ids[i])) rows.set('change/' + id + '/' + ids[i], JSON.stringify(change))
        })
    }
    stage(source, changes, state.explored)
    if (local !== source) stage(local, remote, local.snapshot.metadata.explored)
    rows.set('clock', JSON.stringify(time))
    const view = await store.read({keys: [...rows.keys()], atCommit})
    if (view.damaged.size) throw failure('corrupt')
    const clock = Number(view.values.get('clock'))
    if (!Number.isFinite(clock) || !Number.isFinite(time) || time < clock) throw failure('conflict')
    for (const [key, value] of rows) {
        if (!key.startsWith('owner/')) continue
        const prior = view.values.get(key)
        if (value === undefined ? prior !== JSON.stringify(current) : prior !== undefined) throw failure('conflict')
    }
    const edits = [...rows].map(([key, value]) => ({key, value, expected: view.versions.get(key) ?? 0}))
    const commit = await store.commit({operation, edits, expectedCommit: atCommit})
    return {state, pending, commit}
}
