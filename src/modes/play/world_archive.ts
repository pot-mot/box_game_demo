import {z} from 'zod'
import {applyChanges, clipRegions, compareIds, createBoundaryRegistry, readRegion, regionId,
    type FrozenWorld, type RegionKey, type RegionSnapshot, type RegionRecord, type WorldEdit, type WorldStore, type WorldView} from '../../world'
import {regionBounds, compareRegions, freezeData} from '../../world/region/spatial.ts'
import {verifyProgression, endpoint} from '../../world/planning/routes.ts'
import {regionCodec} from '../../save_load/region_codec.ts'
import {simulationSchema} from '../../save_load/simulation.ts'
import {failure} from '../../save_load/world_storage/driver.ts'
import {fingerprint} from '../../save_load/world_storage'
import {DB_VERSION} from '../../save_load/world_storage/constants.ts'
import {archiveSchema, headerSchema, metadataSchema, progressSchema, snapshotSchema, worldSchema,
    type SafePosition, type WorldProgress} from '../../save_load/world_storage/schema.ts'
import {restoreGeneratedWorld} from './region_content.ts'

export interface WorldCheckpoint {
    readonly world: FrozenWorld
    readonly progress: WorldProgress
}

const parse = (raw?: string): unknown => JSON.parse(raw ?? '') as unknown
const changeIds = z.object({baseRevision: z.int().positive(), ids: z.array(z.string().min(1))})
const blockKey = (region: string, id: string) => region + '/' + id
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const regionIndex = (raw: unknown, rows: ReadonlyMap<string, string>) => {
    const metadata = metadataSchema.parse(raw)
    const id = regionId(metadata.region.key)
    const index = changeIds.parse(parse(rows.get('delta/' + id)))
    const blocks = metadata.directory.map(d => 'base/' + blockKey(id, d.id))
    const changes = index.ids.map(key => 'change/' + blockKey(id, key))
    const assemble = (data: ReadonlyMap<string, string>) => ({
        metadata, base: blocks.map(k => data.get(k)),
        delta: {baseRevision: index.baseRevision, changes: changes.map(k => parse(data.get(k)))},
    })
    return {assemble, keys: [...blocks, ...changes]}
}

/** 分两次按键读取，提交号变化时必须重新读取目录，不能拼接两个版本。 */
export const loadStoredRegion = async (store: WorldStore, key: RegionKey, atCommit?: number,
    decodeRegion: (snapshot: RegionSnapshot) => Promise<readonly RegionRecord[]> = snapshot => readRegion(snapshot, regionCodec)) => {
    const id = regionId(key)
    const meta = 'metadata/' + id
    const view = await store.read({keys: ['header', meta, 'delta/' + id], atCommit})
    if (view.damaged.size) throw failure('corrupt')
    const header = headerSchema.parse(parse(view.values.get('header')))
    const index = regionIndex(parse(view.values.get(meta)), view.values)
    const data = await store.read({keys: index.keys, atCommit: view.commit})
    if (data.damaged.size) throw failure('corrupt')
    const snapshot = snapshotSchema.parse(index.assemble(data.values))
    const {metadata} = snapshot
    if (header.worldId !== store.worldId || metadata.worldId !== header.worldId || metadata.seed !== header.seed
        || regionId(metadata.region.key) !== id || !equal(metadata.bounds, regionBounds(key, header.regionSize))) {
        throw failure('corrupt')
    }
    const records = await decodeRegion(snapshot)
    return {commit: view.commit, snapshot: freezeData(snapshot), records}
}

/** 迁移动态实体时只读取两区，其他区域及两区基础块保持原样。 */
export const migrateEntity = async (store: WorldStore, from: RegionKey, to: RegionKey, record: RegionRecord,
    operation: string, atCommit: number) => {
    const source = regionId(from), target = regionId(to)
    if (source === target || record.kind !== 'entity') throw failure('invalid')
    const owner = 'owner/' + record.id
    const [a, b] = await Promise.all([loadStoredRegion(store, from, atCommit), loadStoredRegion(store, to, atCommit)])
    if (!a.records.some(r => r.kind === 'entity' && r.id === record.id) || b.records.some(r => r.id === record.id)) {
        throw failure('conflict')
    }
    const snapshots = [
        applyChanges(a.snapshot, a.snapshot.metadata.revision, [{op: 'delete', id: record.id}]),
        applyChanges(b.snapshot, b.snapshot.metadata.revision, [{op: 'put', record}]),
    ]
    const rows = new Map([[owner, JSON.stringify(target)]])
    for (const snapshot of snapshots) {
        const {metadata, delta} = snapshotSchema.parse(snapshot)
        const id = regionId(metadata.region.key)
        const ids = delta.changes.map(c => c.op === 'put' ? c.record.id : c.id)
        rows.set('metadata/' + id, JSON.stringify(metadata))
        rows.set('delta/' + id, JSON.stringify({baseRevision: delta.baseRevision, ids}))
        rows.set('change/' + blockKey(id, record.id), JSON.stringify(delta.changes[ids.indexOf(record.id)]))
    }
    const view = await store.read({keys: [...rows.keys()], atCommit})
    if (view.damaged.size || view.values.get(owner) !== JSON.stringify(source)) throw failure('corrupt')
    const edits = [...rows].map(([key, value]) => ({key, value, expected: view.versions.get(key) ?? 0}))
    return store.commit({operation, expectedCommit: atCommit, edits})
}

/** 只核对固化数据的引用和空间约束，加载时不重跑生成器。 */
const validatePlan = ({plan, regions}: FrozenWorld) => {
    const nodes = new Map(plan.nodes.map(n => [n.nodeId, n]))
    const links = new Set(plan.connections.map(c => c.connectionId))
    const edges = new Map(plan.boundaries.map(e => [e.id, e]))
    if (nodes.size !== plan.nodes.length || links.size !== plan.connections.length) throw failure('corrupt')
    createBoundaryRegistry({...plan, heightAt: () => { throw failure('corrupt') }}, plan.boundaries)
    for (const link of plan.connections) {
        endpoint(nodes, link.from)
        endpoint(nodes, link.to)
    }
    verifyProgression(nodes, plan.connections, plan.startNodeId)
    const cells = new Map(regions.map(r => [regionId(r.metadata.region.key), r.metadata]))
    if (cells.size !== regions.length || regions.length !== plan.regions.length) throw failure('corrupt')
    const used = new Set<string>()
    for (const [i, {metadata}] of regions.entries()) {
        const region = metadata.region
        if (metadata.seed !== plan.seed || metadata.worldId !== plan.worldId || !equal(region, plan.regions[i])
            || !equal(metadata.bounds, regionBounds(region.key, plan.regionSize))
            || new Set(region.boundaryIds).size !== region.boundaryIds.length
            || region.sections.some(s => !links.has(s.connectionId))
            || region.fragments.some(f => !nodes.has(f.nodeId))) throw failure('corrupt')
        for (const id of region.boundaryIds) {
            if (!edges.get(id)?.regions.some(k => !compareRegions(k, region.key))) throw failure('corrupt')
            used.add(id)
        }
    }
    if (edges.size !== used.size) throw failure('corrupt')
    for (const node of plan.nodes) {
        const parts = clipRegions(node.bounds, plan.regionSize)
        if (!equal(parts.map(p => p.key), node.regions)) throw failure('corrupt')
        for (const {key, bounds} of parts) {
            const fragment = cells.get(regionId(key))?.region.fragments.find(f => f.nodeId === node.nodeId)
            if (!fragment || !equal(fragment.bounds, bounds)) throw failure('corrupt')
        }
    }
}

const encode = async ({world, progress}: WorldCheckpoint) => {
    const {plan, regions} = world
    validatePlan(world)
    const rows = new Map<string, string>()
    const add = (key: string, data: unknown) => {
        if (rows.has(key)) throw failure('corrupt')
        rows.set(key, JSON.stringify(data))
    }
    add('header', {format: DB_VERSION, worldId: plan.worldId, regionSize: plan.regionSize,
        seed: plan.seed, startNodeId: plan.startNodeId})
    const {equipment, inventory, ...player} = progress.player
    add('player', player)
    add('equipment', equipment)
    add('inventory', inventory)
    add('clock', progress.clock)
    add('anchor', progress.anchor)
    add('teleports', progress.teleports)
    for (const node of plan.nodes) add('node/' + node.nodeId, node)
    for (const node of progress.nodes ?? []) {
        if (!rows.has('node/' + node.nodeId)) throw failure('corrupt')
        add('progress/' + node.nodeId, node)
    }
    const dead = new Set<string>()
    for (const link of plan.connections) add('connection/' + link.connectionId, link)
    for (const edge of plan.boundaries) add('boundary/' + edge.id, edge)
    for (const snapshot of regions) {
        const {metadata, base, delta} = snapshot
        const id = regionId(metadata.region.key)
        add('metadata/' + id, metadata)
        for (const [i, entry] of metadata.directory.entries()) {
            rows.set('base/' + blockKey(id, entry.id), base[i])
        }
        const ids = delta.changes.map(c => c.op === 'put' ? c.record.id : c.id)
        add('delta/' + id, {baseRevision: delta.baseRevision, ids})
        delta.changes.forEach((c, i) => add('change/' + blockKey(id, ids[i]), c))
        for (const record of await readRegion(snapshot, regionCodec)) {
            if (record.kind === 'entity') add('owner/' + record.id, id)
            if (record.id === 'simulation' && record.kind === 'simulation') {
                const state = simulationSchema.parse(parse(record.json))
                if (state.explored !== metadata.explored || state.lastSimulatedAt > progress.clock) throw failure('corrupt')
                for (const key of state.deadEntityIds) dead.add(key)
            }
        }
    }
    for (const key of dead) if (rows.has('owner/' + JSON.stringify(['entity', key]))) throw failure('corrupt')
    return rows
}

/** 全量检查点写入时仅提交变化的键。增量保存也可直接走 WorldStore 的独立批次。 */
const publish = async (store: WorldStore, view: WorldView, rows: ReadonlyMap<string, string>, operation: string) => {
    if (view.damaged.size || headerSchema.parse(parse(rows.get('header'))).worldId !== store.worldId) throw failure('corrupt')
    const edits: WorldEdit[] = []
    for (const key of new Set([...view.values.keys(), ...rows.keys()])) {
        const value = rows.get(key)
        if (view.values.get(key) !== value) edits.push({key, value, expected: view.versions.get(key) ?? 0})
    }
    if (!edits.length) return (await store.read({keys: [], atCommit: view.commit})).commit
    return store.commit({edits, operation, expectedCommit: view.commit})
}

/** 普通保存只允许扩展世界，整档替换由显式导入执行。 */
const checkRevisions = (view: WorldView, rows: ReadonlyMap<string, string>) => {
    for (const [key, raw] of view.values) {
        if (key === 'header' || key.startsWith('boundary/')) {
            if (rows.get(key) !== raw) throw failure('conflict')
        }
        if (!key.startsWith('metadata/')) continue
        const before = metadataSchema.parse(parse(raw))
        if (!rows.has(key)) throw failure('conflict')
        const after = metadataSchema.parse(parse(rows.get(key)))
        if (after.revision < before.revision || after.baseRevision < before.baseRevision
            || (before.explored && !after.explored)) throw failure('conflict')
        const id = regionId(before.region.key)
        if (after.baseRevision === before.baseRevision && (!equal(before.directory, after.directory)
            || before.directory.some(d => {
                const block = 'base/' + blockKey(id, d.id)
                return view.values.get(block) !== rows.get(block)
            }))) throw failure('conflict')
        if (after.revision === before.revision) {
            const index = 'delta/' + id
            if (rows.get(key) !== raw || rows.get(index) !== view.values.get(index)) throw failure('conflict')
            for (const name of changeIds.parse(parse(rows.get(index))).ids) {
                const change = 'change/' + blockKey(id, name)
                if (rows.get(change) !== view.values.get(change)) throw failure('conflict')
            }
        }
    }
}

export const saveCheckpoint = async (
    store: WorldStore, checkpoint: WorldCheckpoint, expectedCommit: number, operation: string,
) => {
    const copy = {world: worldSchema.parse(checkpoint.world), progress: progressSchema.parse(checkpoint.progress)}
    const view = await store.read({atCommit: expectedCommit})
    if (view.damaged.size) throw failure('corrupt')
    const rows = await encode(copy)
    checkRevisions(view, rows)
    return publish(store, view, rows, operation)
}

const decode = async (rows: ReadonlyMap<string, string>, worldId: string, safe: SafePosition) => {
    const header = headerSchema.parse(parse(rows.get('header')))
    if (header.worldId !== worldId) throw failure('corrupt')
    const list = (prefix: string) => [...rows].filter(([key]) => key.startsWith(prefix))
        .sort(([a], [b]) => compareIds(a, b)).map(([, raw]) => parse(raw))
    const regions = list('metadata/').map(raw => regionIndex(raw, rows).assemble(rows))
        .sort((a, b) => compareRegions(a.metadata.region.key, b.metadata.region.key))
    const world = worldSchema.parse({regions, plan: {...header, nodes: list('node/'), connections: list('connection/'),
        boundaries: list('boundary/'), regions: regions.map(r => r.metadata.region)}})
    const player = z.record(z.string(), z.unknown()).parse(parse(rows.get('player')))
    const nodes = list('progress/')
    const progress = progressSchema.parse({clock: parse(rows.get('clock')),
        nodes: nodes.length ? nodes : undefined,
        player: {...player, equipment: parse(rows.get('equipment')), inventory: parse(rows.get('inventory'))},
        anchor: parse(rows.get('anchor')), teleports: parse(rows.get('teleports'))})
    const checked = await encode({world, progress})
    if (checked.size !== rows.size) throw failure('corrupt')
    for (const [key, value] of checked) {
        if (!rows.has(key) || (key !== 'player' && rows.get(key) !== value)) throw failure('corrupt')
    }
    if (!safe(progress.anchor)) throw failure('corrupt')
    if (!safe(progress.player.position)) progress.player.position = progress.anchor
    return freezeData({world, progress})
}

export const loadCheckpoint = async (store: WorldStore, safe: SafePosition) => {
    const view = await store.read()
    const recovered = view.damaged.size > 0
    const current = recovered ? await store.read({atCommit: await store.recover(view.commit)}) : view
    if (current.damaged.size) throw failure('corrupt')
    return {commit: current.commit, recovered, ...await decode(current.values, store.worldId, safe)}
}

export const exportWorld = async (store: WorldStore) => {
    const view = await store.read()
    if (!view.commit || view.damaged.size) throw failure('corrupt')
    const payload = {format: DB_VERSION, worldId: store.worldId, commit: view.commit, entries: [...view.values]}
    return JSON.stringify({...payload, checksum: fingerprint(JSON.stringify(payload))})
}

/** 全部暂存于内存，校验结束前没有可见写入，也没有重启后需回收的孤立块。 */
export const importWorld = async (
    store: WorldStore, raw: string, expectedCommit: number, operation: string, safe: SafePosition,
) => {
    const {checksum, ...payload} = archiveSchema.parse(parse(raw))
    const rows = new Map(payload.entries)
    if (payload.worldId !== store.worldId || rows.size !== payload.entries.length
        || fingerprint(JSON.stringify(payload)) !== checksum) throw failure('corrupt')
    const checkpoint = await decode(rows, store.worldId, safe)
    // 即使被差量覆盖，归档中的原始块也必须能够独立恢复。
    for (const snapshot of checkpoint.world.regions) {
        if (snapshot.delta.changes.length) {
            await readRegion({...snapshot, delta: {...snapshot.delta, changes: []}}, regionCodec)
        }
    }
    await restoreGeneratedWorld(checkpoint.world)
    const view = await store.read({atCommit: expectedCommit})
    const {position, facing, state} = checkpoint.progress.player
    rows.set('player', JSON.stringify({position, facing, state}))
    return publish(store, view, rows, operation)
}
