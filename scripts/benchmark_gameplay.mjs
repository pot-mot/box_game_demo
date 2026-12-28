import {startTrace} from './gameplay_trace.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, rm} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir, cpus} from 'node:os'
import {join} from 'node:path'
import {build} from 'vite'

// 只在基准构建内插桩，正式游戏无计时开销。采样点漂移时明确报错。
const timings = {
    name: 'gameplay-timings',
    enforce: 'pre',
    transform(source, id) {
        if (!id.replaceAll('\\', '/').endsWith('/entity/character/physics/world.ts')) return
        for (const [key, call] of [
            ['state', 'entity.stateMachine.update(dt, entity)'],
            ['combat', 'attacks.updateAttack(entity, dt)'],
            ['combat', 'attacks.applyRollDamage(entity)'],
            ['combat', 'attacks.updateBullets(dt)'],
            ['combat', 'attacks.tickTimers(entity, dt)'],
            ['ground', 'ground.checkGround(entity, dt)'],
            ['ground', 'stepUp(entity, dt)'],
            ['ground', 'ground.separateCharacters()'],
            ['ai', 'ai.applyInput(entity, dt, aiCtx)'],
            ['pose', 'pose.updatePose(entity, dt, aiCtx)'],
            ['finish', 'registry.processing.finish(simulated, player.getPlayerCharacter())'],
        ]) {
            if (source.split(call).length !== 2) throw new Error('基准采样点变化：' + call)
            source = source.replace(call, `{const start = performance.now(); ${call}; globalThis.sample.${key} += performance.now() - start}`)
        }
        return source
    },
}
const bundle = await build({
    plugins: [timings],
    build: {write: false, rolldownOptions: {input: 'scripts/gameplay_fixture.mjs', output: {codeSplitting: false}}},
})
const script = bundle.output.find(item => item.isEntry).code
const trace = process.argv.includes('--trace')
const cases = trace || process.argv.includes('--armored') ? ['armored'] : ['solo', 'duel', 'crowd', 'mixed', 'armored']
const executable = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const profile = await mkdtemp(join(tmpdir(), 'box-gameplay-'))
const server = createServer()
const measure = async name => {
    const result = new Promise((resolve, reject) => {
        server.on('request', (req, res) => {
            if (req.url === '/result' && req.method === 'POST') {
                let body = ''
                req.setEncoding('utf8').on('data', data => { body += data }).on('end', () => {
                    res.end()
                    resolve(body)
                }).on('error', reject)
                return
            }
            res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
            res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
            const js = req.url === '/fixture.js'
            res.setHeader('Content-Type', js ? 'text/javascript' : 'text/html')
            res.end(js ? script : '<body><script type="module" src="/fixture.js"></script>')
        })
    })
    const child = spawn(executable, [...(trace ? ['--remote-debugging-pipe'] : []), '--headless=new', '--no-first-run', '--disable-background-networking',
        '--enable-precise-memory-info', '--user-data-dir=' + join(profile, name),
        'http://127.0.0.1:' + server.address().port + '/?' + name + (trace ? '&trace' : '')],
    {windowsHide: true, stdio: trace ? ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] : 'ignore'})
    const exit = once(child, 'exit')
    const timeout = setTimeout(() => child.kill(), 180000)
    try {
        const untilExit = promise => Promise.race([promise, exit.then(() => {throw new Error(name + ' 浏览器退出或超时')})])
        const stop = trace ? await untilExit(startTrace(child)) : undefined
        const payload = JSON.parse(await untilExit(result))
        if (payload.error) throw new Error(payload.error)
        if (stop) {
            await untilExit(stop(payload.rows))
            const rows = payload.rows
            const gc = rows.map(r => r.gc).sort((a, b) => a - b)
            payload.gc = {frames: gc.filter(ms => ms > 0).length, p95: gc[Math.ceil(gc.length * 0.95) - 1], max: gc.at(-1)}
            payload.slowFrames = rows.map((r, frame) => ({frame, ...r})).sort((a, b) => b.total - a.total)
                .slice(0, Math.ceil(rows.length * 0.05))
            delete payload.rows
        }
        process.stdout.write(JSON.stringify({cpu: cpus()[0].model, ...payload}) + '\n')
    } finally {
        clearTimeout(timeout)
        child.kill()
        server.removeAllListeners('request')
        await exit
    }
}
try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    for (const name of cases) await measure(name)
} finally {
    server.close()
    await rm(profile, {recursive: true, force: true, maxRetries: 5})
}
