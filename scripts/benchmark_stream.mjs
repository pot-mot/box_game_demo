import {build, createServer} from 'vite'
import {Worker} from 'node:worker_threads'
import {setTimeout} from 'node:timers/promises'

const server = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom'})
const bundle = await build({build: {write: false, rolldownOptions: {
    input: 'src/modes/play/streaming/pool.ts', preserveEntrySignatures: 'strict',
}}})
const script = bundle.output.find(o => o.fileName.includes('region.worker-')).source
// 直接运行生产构建的浏览器任务脚本，仅替换消息通道。
const spawn = () => {
    const worker = new Worker(`
        const {parentPort} = require('node:worker_threads')
        globalThis.self = globalThis
        self.postMessage = (message, options) => parentPort.postMessage(message, options?.transfer);
        ${script}
        parentPort.on('message', data => self.onmessage({data}))
    `, {eval: true})
    const port = {postMessage: data => worker.postMessage(data), terminate: () => worker.terminate()}
    worker.on('message', data => port.onmessage?.({data}))
    worker.on('error', error => port.onerror?.(error))
    return port
}
const {createRegionPool} = await server.ssrLoadModule('/src/modes/play/streaming/pool.ts')
const pool = createRegionPool(spawn)
const baseline = async () => {
    const {createRegionStream, planDemand, worldPosition} = await server.ssrLoadModule('/src/world/index.ts')
    const {CHUNK_VOLUME} = await server.ssrLoadModule('/src/entity/building_generator/constants.ts')
    const chunks = new Map([['0,0,0', new Uint8Array(CHUNK_VOLUME).fill(1)]])
    let bytes = 0, peak = 0, queue = 0, resident = 0
    const stream = createRegionStream({
        load: async ({rx, rz}, generation, signal) => {
            const {mesh} = await pool.run({kind: 'mesh', generation, revision: 1, region: [rx, rz].join(','),
                chunk: [0, 0, 0], chunks}, signal)
            const size = Object.values(mesh).reduce((total, v) => total + (v.byteLength ?? 0), 0)
            bytes += size
            peak = Math.max(peak, bytes)
            return {mesh, size}
        },
        dirty: () => false,
        transition: (data, _, tier) => { data.tier = tier },
        release: data => { bytes -= data.size },
    })
    const samples = []
    for (let frame = 0; frame < 600; frame++) {
        const start = performance.now()
        const x = Math.abs(frame % 120 - 60) / 30 - 1
        const from = worldPosition(128 + Math.round(x) * 256, 0, 128)
        const demand = planDemand(256, [{from, tier: 'visible', radius: 256}, {from, tier: 'active', radius: 32}])
        const stats = stream.step(demand)
        samples.push(performance.now() - start)
        queue = Math.max(queue, stats.queued)
        resident = Math.max(resident, stats.resident)
        for (const {key} of demand) if (stream.error(key)) throw stream.error(key)
        await setTimeout(2)
    }
    while (!stream.drained) {
        stream.step([])
        await setTimeout(2)
    }
    samples.sort((a, b) => a - b)
    if (!peak || bytes) throw new Error('网格未驻留或未完整回收')
    process.stdout.write(JSON.stringify({frames: samples.length, p95ms: samples[Math.floor(samples.length * 0.95)],
        maxMs: samples.at(-1), resident, queue, peakMeshBytes: peak, remainingMeshBytes: bytes}) + '\n')
}
try {
    if (process.argv.includes('--stress')) {
        const {runStress} = await import('./benchmark_world.mjs')
        await runStress(server, pool, count => createRegionPool(spawn, count))
    } else await baseline()
} finally {
    pool.close()
    await server.close()
}
