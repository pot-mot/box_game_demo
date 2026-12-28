// 只连接本次基准子进程的匿名管道。取采样主线程的 GC 区间，排除后台并行回收。
export const startTrace = async child => {
    const events = []
    const pending = new Map()
    let buffer = '', seq = 0
    const done = Promise.withResolvers()
    child.stdio[4].setEncoding('utf8').on('data', chunk => {
        const messages = (buffer + chunk).split('\0')
        buffer = messages.pop()
        for (const message of messages) {
            const {id, method, params, error} = JSON.parse(message)
            if (id) {
                const reply = pending.get(id)
                if (error) reply.reject(new Error(error.message))
                else reply.resolve()
                pending.delete(id)
            } else if (method === 'Tracing.dataCollected') {
                for (const e of params.value) {
                    if (e.name.startsWith('gameFrame:') || (e.dur && /^(MinorGC|MajorGC|V8\.GC_)/.test(e.name))) events.push(e)
                }
            } else if (method === 'Tracing.tracingComplete') done.resolve()
        }
    })
    const send = (method, params = {}) => {
        const reply = Promise.withResolvers()
        pending.set(++seq, reply)
        child.stdio[3].write(JSON.stringify({id: seq, method, params}) + '\0')
        return reply.promise
    }
    await send('Tracing.start', {categories: 'blink.user_timing,v8,devtools.timeline,disabled-by-default-v8.gc'})
    return async rows => {
        await send('Tracing.end')
        await done.promise
        const marks = new Map(events.filter(e => e.name.startsWith('gameFrame:')).map(e => [e.name, e]))
        const first = marks.get('gameFrame:0')
        if (!first) throw new Error('Chrome 未采集到游戏主线程标记')
        const gc = events.filter(e => e.pid === first.pid && e.tid === first.tid && e.dur && !e.name.startsWith('gameFrame:'))
            .sort((a, b) => a.ts - b.ts)
        for (const [i, row] of rows.entries()) {
            const start = marks.get('gameFrame:' + i).ts
            const end = start + row.total * 1000
            let cursor = start
            row.gc = 0
            for (const e of gc) {
                if (e.ts >= end) break
                const until = Math.min(end, e.ts + e.dur)
                row.gc += Math.max(0, until - Math.max(cursor, e.ts)) / 1000
                cursor = Math.max(cursor, until)
            }
        }
    }
}
