import assert from 'node:assert/strict'
import {setTimeout} from 'node:timers/promises'
import {cpus} from 'node:os'
import {IDBFactory, IDBKeyRange} from 'fake-indexeddb'
import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'

const seed = 73
const distance = 10000
const metrics = values => {
    assert.ok(values.length)
    const sorted = values.toSorted((a, b) => a - b)
    return {samples: values.length, p95: +sorted[Math.ceil(values.length * 0.95) - 1].toFixed(4),
        max: +sorted.at(-1).toFixed(4)}
}
// 参考机门槛按同一负载的 P95 留余量。正确性断言在所有机器执行。
const limits = {expansionMs: 500, terrainSetupMs: 6, terrainUpdateMs: 0.5, stepMs: 1.5,
    workerRoundTripMs: 10, transitionMs: 0.25, simulationMs: 0.1, commitMs: 1,
    incrementalBytes: 72, peakMeshBytes: 2 * 1024 * 1024}
const report = record => {
    process.stdout.write(JSON.stringify(record) + '\n')
    if (process.argv.includes('--check')) for (const [name, value] of Object.entries(record)) {
        if (name in limits) assert.ok((value.p95 ?? value) <= limits[name], name + ' 超出参考机预算 ' + limits[name])
    }
}

const expansion = async (world, codec, size) => {
    const side = Math.ceil(distance / size)
    const keys = Array.from({length: side ** 2}, (_, i) => ({rx: Math.floor(i / side), rz: i % side}))
    const first = keys.slice(0, keys.length / 2)
    const start = performance.now()
    const plan = world.planWorld({worldId: 'stress', seed, regionSize: size, startNodeId: 'home',
        nodes: [{nodeId: 'home', anchor: world.worldPosition(2, 0, 2), sockets: [],
            bounds: {minX: 1, minZ: 1, maxX: 3, maxZ: 3}}], connections: [], emptyRegions: first})
    const records = new Map(first.map(key => [world.regionId(key), [{id: 'death', kind: 'death', json: '{"dead":true}'}]]))
    const old = await world.freezeRegions({plan, generatorVersion: 'v1', records, explored: new Set(records.keys())}, codec)
    const next = await world.extendRegions(old, {generatorVersion: 'v2', nodes: [], connections: [],
        emptyRegions: keys.slice(first.length), records: new Map(), explored: new Set(),
        heightAt: (x, z) => world.biomeHeight(x, z, seed) + 10}, codec)
    const elapsed = performance.now() - start
    const edges = new Map(next.plan.boundaries.map(b => [b.id, b]))
    for (const b of plan.boundaries) assert.deepEqual(edges.get(b.id), b)
    assert.equal(next.regions.length, keys.length)
    for (const [i, region] of old.regions.entries()) assert.equal(next.regions[i], region)
    assert.deepEqual(await world.readRegion(next.regions[0], codec), records.get('0,0'))
    report({expansionMs: elapsed, regions: keys.length, preserved: first.length, locked: plan.boundaries.length})
}

const storage = async load => {
    const {createStore} = await load('/src/save_load/world_storage/index.ts')
    const {indexedDriver} = await load('/src/save_load/world_storage/indexed_db.ts')
    const {TABLES} = await load('/src/save_load/world_storage/driver.ts')
    const driver = await indexedDriver('stress', new IDBFactory(), IDBKeyRange)
    const store = createStore('stress', driver)
    const measure = () => driver.run(false, async tx => {
        let bytes = 0
        for (const table of TABLES) {
            const keys = await tx.keys(table)
            const rows = await Promise.all(keys.map(key => tx.get(table, key)))
            for (const [i, key] of keys.entries()) bytes += Buffer.byteLength(key) + Buffer.byteLength(rows[i])
        }
        return bytes
    })
    const durations = [], sizes = []
    try {
        const batch = 1000
        for (let i = 0; i < batch * 3; i++) {
            const start = performance.now()
            const value = String((i + 1) * 60)
            const edits = [{key: 'clock', expected: i, value}, {key: 'removed/' + i, expected: 0},
                {key: 'region/' + i % 100, expected: Math.max(0, i - 99), value: JSON.stringify({lastSimulatedAt: +value})}]
            await store.commit({operation: 'tick/' + i, edits})
            durations.push(performance.now() - start)
            if ((i + 1) % batch === 0) sizes.push(await measure())
        }
        const view = await store.read()
        assert.equal(view.damaged.size, 0)
        assert.equal(view.commit, durations.length)
        assert.equal(view.values.get('clock'), String(durations.length * 60))
        const pruned = await store.prune(view.commit, view.commit - batch)
        assert.equal(pruned.receipts, batch * 2)
        assert.equal(pruned.tombstones, batch * 2)
        const retained = await measure()
        assert.ok(retained < sizes[1])
        assert.deepEqual((await store.read()).values, view.values)
        report({commitMs: metrics(durations), bytesPer1000: sizes, incrementalBytes: (sizes.at(-1) - sizes[0]) / (2 * batch),
            pruned, retained})
    } finally { store.close() }
}

const terrain = async (load, world) => {
    const {createTerrainLod} = await load('/src/modes/play/streaming/terrain.ts')
    const n = 257
    const positions = new Float32Array(n * n * 3)
    for (let i = 0; i < n * n; i++) {
        const x = Math.floor(i / n) - 128, z = i % n - 128
        positions.set([x, world.biomeHeight(x, z, seed), z], i * 3)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(positions.length), 3))
    geometry.setIndex(Array((n - 1) ** 2 * 6).fill(n * n - 1))
    const mesh = new Mesh(geometry)
    const camera = new Vector3()
    const setup = [], updates = []
    for (let i = 0; i < 20; i++) {
        const start = performance.now()
        const lod = createTerrainLod({mesh, config: {gridSize: n, cellSize: 1}, edges: {visible: true}},
            world.worldPosition(0, 0, 0), seed)
        setup.push(performance.now() - start)
        for (let x = 0; x <= 256; x += 8) {
            const before = performance.now()
            lod.update(camera.set(x, 0, 0))
            updates.push(performance.now() - before)
        }
        assert.equal(geometry.drawRange.count, geometry.index.count / 4)
        lod.dispose()
        assert.equal(mesh.children.length, 0)
    }
    geometry.dispose()
    mesh.material.dispose()
    report({terrainSetupMs: metrics(setup), terrainUpdateMs: metrics(updates)})
}

const traversal = async (load, pool, world, size) => {
    const {createStreamChunk} = await load('/src/modes/play/streaming/chunk.ts')
    const {CHUNK_SIZE: n, CHUNK_VOLUME} = await load('/src/entity/building_generator/constants.ts')
    const {STREAM_RADII, STREAM_BUDGET, SIMULATION} = await load('/src/world/constants.ts')
    const physics = new RAPIER.World({x: 0, y: -9.81, z: 0})
    const materials = [new MeshStandardMaterial()]
    const roots = new Map()
    const coordinates = world.createWorldCoordinates(({dx, dz}) => {
        for (const [group, body] of roots) {
            group.position.x += dx
            group.position.z += dz
            body.setTranslation(group.position, true)
        }
    })
    const samples = [], loads = [], transitions = [], logic = []
    let bytes = 0, peak = 0, released = 0, writes = 0
    const high = {resident: 0, loading: 0, writing: 0, queued: 0}
    const stream = world.createRegionStream({
        load: async (key, generation, signal) => {
            const start = performance.now()
            const x = key.rx * size, z = key.rz * size
            const cells = new Uint8Array(CHUNK_VOLUME)
            for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
                const h = 1 + Math.floor(world.biomeHeight(x + a, z + b, seed)) % n
                for (let y = 0; y < h; y++) cells[(a * n + y) * n + b] = 1
            }
            const {mesh} = await pool.run({kind: 'mesh', region: world.regionId(key), generation, revision: 1,
                chunk: [0, 0, 0], chunks: new Map([['0,0,0', cells]]), shade: true}, signal)
            loads.push(performance.now() - start)
            const length = Object.values(mesh).reduce((total, v) => total + (v.byteLength ?? 0), 0)
            peak = Math.max(peak, bytes += length)
            const group = new Group()
            group.position.copy(coordinates.toRuntime(world.worldPosition(x, 0, z)))
            const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed())
            body.setTranslation(group.position, true)
            roots.set(group, body)
            return {group, body, length, dirty: false, chunk: createStreamChunk(mesh, group, physics, body, () => materials)}
        },
        transition: (data, _, tier) => {
            const start = performance.now()
            data.chunk.update(tier)
            transitions.push(performance.now() - start)
            if (tier === 'active') data.dirty = true
        },
        dirty: data => data.dirty,
        flush: async data => {
            await setTimeout(2)
            data.dirty = false
            writes++
        },
        release: data => {
            data.chunk.dispose()
            assert.equal(data.group.children.length, 0)
            physics.removeRigidBody(data.body)
            roots.delete(data.group)
            bytes -= data.length
            released++
        },
    })
    const anchors = Array.from({length: 16}, (_, i) => ({id: String(i), kind: 'patrol',
        position: world.worldPosition(i, 0, i), members: ['guard']}))
    const initial = world.setExposure(world.setExposure(world.createSimulation([], anchors), 0, true, true), 0, false)
    let state = initial
    const step = demand => {
        const before = transitions.length
        const stats = stream.step(demand)
        assert.ok(transitions.length - before <= STREAM_BUDGET.transitions)
        for (const key of Object.keys(high)) high[key] = Math.max(high[key], stats[key])
        for (const {key} of demand) if (stream.error(key)) throw stream.error(key)
    }
    const visit = async (x, z) => {
        const start = performance.now()
        const from = world.worldPosition(x, 0, z)
        coordinates.rebaseIfNeeded(coordinates.toRuntime(from))
        assert.deepEqual(coordinates.toWorld(coordinates.toRuntime(from)), from)
        const demand = world.planDemand(size, ['active', 'visible', 'distant', 'cached'].map(tier =>
            ({tier, from, radius: STREAM_RADII[tier]})), stream.tiers())
        step(demand)
        const before = performance.now()
        const result = world.advanceSimulation(state, {world: 'stress', region: '0,0', seed, time: 3000000,
            exposed: false, available: () => false, now: () => performance.now()})
        logic.push(performance.now() - before)
        assert.ok(result.processed <= SIMULATION.batch)
        state = result.pending ? result.state : initial
        samples.push(performance.now() - start)
        const active = demand.filter(d => d.tier === 'active')
        for (let i = 0; !stream.ready(active); i++) {
            assert.ok(i < 1000, '近区加载超时')
            await setTimeout(2)
            step(demand)
        }
        await setTimeout(2)
    }
    try {
        const heap = []
        for (const sign of [1, -1]) {
            for (let d = 0; d <= distance * 2; d += 16) {
                const p = sign * (distance - Math.abs(distance - d))
                await visit(p || 0, -p || 0)
            }
            global.gc()
            heap.push(process.memoryUsage().heapUsed)
        }
        for (let i = 0; !stream.drained; i++) {
            assert.ok(i < 1000, '写回或释放超时')
            step([])
            await setTimeout(2)
        }
        assert.ok(peak && writes && coordinates.originRevision > 30)
        assert.equal(released, loads.length)
        assert.equal(bytes + roots.size + physics.colliders.len() + physics.bodies.len(), 0)
        assert.ok(high.resident <= STREAM_BUDGET.resident && high.loading <= STREAM_BUDGET.loads && high.writing <= STREAM_BUDGET.writes)
        report({stepMs: metrics(samples), workerRoundTripMs: metrics(loads), transitionMs: metrics(transitions),
            simulationMs: metrics(logic), rebases: coordinates.originRevision, high, peakMeshBytes: peak,
            heapAfterTrips: heap, released, writes, bytes})
    } finally {
        physics.free()
        materials[0].dispose()
    }
}

const compareWorkers = async (load, createPool) => {
    const {CHUNK_VOLUME} = await load('/src/entity/building_generator/constants.ts')
    const {STREAM_BUDGET} = await load('/src/world/constants.ts')
    const cells = Uint8Array.from({length: CHUNK_VOLUME}, (_, i) => i % 7 ? 1 : 0)
    const chunks = new Map([['0,0,0', cells]])
    const signal = new AbortController().signal
    for (const count of [1, 2, 3]) {
        const pool = createPool(count)
        try {
            const times = []
            for (let round = 0; round < 45; round++) {
                const start = performance.now()
                await Promise.all(Array.from({length: STREAM_BUDGET.loads}, (_, i) =>
                    pool.run({kind: 'mesh', region: String(i), generation: round, revision: 1,
                        chunks, chunk: [0, 0, 0], shade: true}, signal)))
                if (round >= 5) times.push(performance.now() - start)
            }
            report({workers: count, burstMs: metrics(times)})
        } finally { pool.close() }
    }
}

export const runStress = async (server, pool, createPool) => {
    const load = path => server.ssrLoadModule(path)
    const world = await load('/src/world/index.ts')
    const {REGION_SIZE} = await load('/src/world/coordinates/constants.ts')
    const {regionCodec} = await load('/src/save_load/region_codec.ts')
    report({node: process.version, cpu: cpus()[0].model})
    await RAPIER.init()
    await compareWorkers(load, createPool)
    await expansion(world, regionCodec, REGION_SIZE)
    await terrain(load, world)
    await traversal(load, pool, world, REGION_SIZE)
    await storage(load)
}
