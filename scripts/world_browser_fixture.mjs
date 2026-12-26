import {openIndexedWorldStore, createStore} from '../src/save_load/world_storage/index.ts'
import {indexedDriver} from '../src/save_load/world_storage/indexed_db.ts'
import {planWorld, worldPosition, freezeRegions, readRegion} from '../src/world/index.ts'
import {regionCodec} from '../src/save_load/region_codec.ts'

const id = 'browser-stress'
const check = (value, message) => {
    if (!value) throw new Error(message)
}

// 每个节点预留 64 m 的节点间通道，主路跨越完整的 40 列。
const memory = async () => {
    const heap = () => performance.memory.usedJSHeapSize
    const initial = heap()
    const keys = Array.from({length: 1600}, (_, i) => ({rx: Math.floor(i / 40), rz: i % 40}))
    const nodes = Array.from({length: 40}, (_, i) => {
        const x = i * 256 + 128
        return {nodeId: String(i), anchor: worldPosition(x, 0, 128),
            bounds: {minX: x - 96, maxX: x + 96, minZ: 32, maxZ: 224},
            sockets: [{id: 'west', position: [-96, 0, 0], width: 4, dir: '-x'},
                {id: 'east', position: [96, 0, 0], width: 4, dir: '+x'}]}
    })
    const connections = nodes.slice(1).map(({nodeId}, i) => ({connectionId: 'road' + i,
        kind: 'road', width: 2, clearance: 3, from: {nodeId: String(i), socketId: 'east'}, to: {nodeId, socketId: 'west'}}))
    const plan = planWorld({worldId: id, seed: 73, regionSize: 256, startNodeId: '0', nodes, connections, emptyRegions: keys})
    const sections = plan.regions.flatMap(r => r.sections)
    check(sections.length === connections.length * 2, '跨区道路缺段')
    for (let i = 0; i < connections.length; i++) {
        const pair = sections.filter(s => s.connectionId === connections[i].connectionId).sort((a, b) => a.start.x - b.start.x)
        check(pair.length === 2 && JSON.stringify(pair[0].end) === JSON.stringify(pair[1].start), '道路接缝不一致')
    }
    const records = new Map(keys.map(({rx, rz}) => [rx + ',' + rz, [{id: 'height', kind: 'terrain',
        json: JSON.stringify({rx, rz, heights: Array.from({length: 289}, (_, i) => (rx + rz + i) % 32)})}]]))
    let peak = heap()
    const codec = {...regionCodec, compress: async bytes => {
        peak = Math.max(peak, heap())
        return regionCodec.compress(bytes)
    }}
    const frozen = await freezeRegions({plan, records, explored: new Set(records.keys()), generatorVersion: 'v1'}, codec)
    for (const region of frozen.regions) {
        const rows = await readRegion(region, regionCodec)
        check(rows.some(row => row.id === 'height'), '地形丢失')
        peak = Math.max(peak, heap())
    }
    return {initial, peak, regions: frozen.regions.length, routes: connections.length}
}

const prepare = async () => {
    const store = await openIndexedWorldStore(id)
    await store.commit({operation: 'initial', edits: ['a', 'b'].map(key => ({key, expected: 0, value: 'old'}))})
    store.close()
    return navigator.storage.estimate()
}

const crash = async () => {
    const driver = await indexedDriver(id)
    const store = createStore(id, {...driver, run: (write, run) => driver.run(write, tx => run({...tx,
        put: (table, key, value) => {
            tx.put(table, key, value)
            if (table === 'data' && key === 'a') {
                // 确保进程终止时第二个键尚未写入，超时则中止本次事务。
                globalThis.interruptWrite('ready')
                const deadline = performance.now() + 5000
                while (performance.now() < deadline) { /* 保持事务未提交 */ }
                throw new Error('未收到强杀信号')
            }
        },
    }))})
    await store.commit({operation: 'interrupted', edits: ['a', 'b'].map(key => ({key, expected: 1, value: 'new'}))})
}

const recover = async () => {
    const store = await openIndexedWorldStore(id)
    const verify = async () => {
        const view = await store.read()
        check(view.commit === 1 && !view.damaged.size && view.values.size === 2
            && ['a', 'b'].every(k => view.values.get(k) === 'old' && view.versions.get(k) === 1), '发生部分写入')
    }
    await verify()
    const parts = []
    for (let i = 0; i < 64; i++) {
        const bytes = crypto.getRandomValues(new Uint8Array(32768))
        parts.push(btoa(String.fromCharCode(...bytes)))
    }
    let error
    try {
        await store.commit({operation: 'quota', edits: [
            {key: 'a', expected: 1, value: 'new'}, {key: 'b', expected: 1, value: parts.join('')},
        ]})
    } catch (cause) { error = cause.name }
    check(error === 'quota', '配额错误分类异常 ' + error)
    await verify()
    const commit = await store.commit({operation: 'interrupted', edits: ['a', 'b'].map(key => ({key, expected: 1, value: 'new'}))})
    check(commit === 2, '重试失败')
    store.close()
    return {commit, error, storage: await navigator.storage.estimate()}
}

globalThis.fixture = {memory, prepare, crash, recover}
