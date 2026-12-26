import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, rm} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'vite'

const executable = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const bundle = await build({build: {write: false, rolldownOptions: {input: 'scripts/world_browser_fixture.mjs'}}})
const script = bundle.output.find(item => item.isEntry).code
const server = createServer((req, res) => {
    const js = req.url === '/fixture.js'
    res.setHeader('Content-Type', js ? 'text/javascript' : 'text/html')
    res.end(js ? script : '<script src="/fixture.js"></script>')
})
const profile = await mkdtemp(join(tmpdir(), 'box-world-'))
const log = result => process.stdout.write(JSON.stringify(result) + '\n')

// 调试管道只连接本脚本创建的独立浏览器，不开放调试端口，不使用日常用户配置。
const run = async (origin, interrupt) => {
    const child = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check',
        '--disable-background-networking', '--enable-precise-memory-info', '--remote-debugging-pipe',
        '--user-data-dir=' + profile, 'about:blank'], {stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true})
    const exit = once(child, 'exit')
    const pending = new Map()
    let seq = 0, buffer = '', killed = false
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        const id = ++seq
        pending.set(id, {resolve, reject})
        child.stdio[3].write(JSON.stringify({id, method, params, sessionId}) + '\0')
    })
    child.stdio[4].setEncoding('utf8').on('data', data => {
        buffer += data
        while (buffer.includes('\0')) {
            const pos = buffer.indexOf('\0')
            const message = JSON.parse(buffer.slice(0, pos))
            buffer = buffer.slice(pos + 1)
            if (interrupt && message.method === 'Runtime.bindingCalled' && message.params.name === 'interruptWrite') {
                killed = child.kill('SIGKILL')
            }
            const handler = pending.get(message.id)
            if (!handler) continue
            pending.delete(message.id)
            if (message.error) handler.reject(new Error(message.error.message))
            else handler.resolve(message.result)
        }
    })
    const timeout = setTimeout(() => child.kill('SIGKILL'), 60000)
    const test = async () => {
        log((await send('Browser.getVersion')).product)
        const {targetId} = await send('Target.createTarget', {url: 'about:blank'})
        const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true})
        const call = (method, params) => send(method, params, sessionId)
        await call('Runtime.enable')
        await call('Runtime.addBinding', {name: 'interruptWrite'})
        await call('Page.navigate', {url: origin})
        const evaluate = async expression => {
            const result = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true})
            if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
            return result.result.value
        }
        while (!await evaluate('!!globalThis.fixture')) await new Promise(resolve => setTimeout(resolve, 50))
        if (interrupt) {
            const memory = await evaluate('fixture.memory()')
            log(memory)
            if (!(memory.peak > 0 && memory.peak <= 96 * 1024 * 1024)) throw new Error('浏览器堆峰值超出预算')
            log(await evaluate('fixture.prepare()'))
            await evaluate('fixture.crash()')
            throw new Error('强杀未触发')
        }
        await call('Storage.overrideQuotaForOrigin', {origin, quotaSize: 1024 * 1024})
        log(await evaluate('fixture.recover()'))
    }
    try {
        await Promise.race([test(), exit.then(() => {
            if (!killed) throw new Error('浏览器提前退出或超时')
        })])
    } finally {
        clearTimeout(timeout)
        if (!killed && child.exitCode === null) child.kill('SIGKILL')
        await exit
    }
}

try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    await run(origin, true)
    await run(origin, false)
} finally {
    server.close()
    await rm(profile, {recursive: true, force: true, maxRetries: 5})
}
