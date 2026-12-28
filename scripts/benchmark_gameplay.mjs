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
const cases = ['solo', 'duel', 'crowd', 'mixed', 'armored']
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
    const child = spawn(executable, ['--headless=new', '--no-first-run', '--disable-background-networking',
        '--enable-precise-memory-info', '--user-data-dir=' + join(profile, name),
        'http://127.0.0.1:' + server.address().port + '/?' + name], {windowsHide: true, stdio: 'ignore'})
    const exit = once(child, 'exit')
    const timeout = setTimeout(() => child.kill(), 180000)
    try {
        const payload = JSON.parse(await Promise.race([result, exit.then(() => {throw new Error(name + ' 浏览器退出或超时')})]))
        if (payload.error) throw new Error(payload.error)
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
