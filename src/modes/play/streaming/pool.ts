import {STREAM_BUDGET} from '../../../world/constants.ts'
import type {Task, TaskResult} from './tasks.ts'

interface Job {
    task: Task
    signal: AbortSignal
    resolve: (value: TaskResult) => void
    reject: (error: unknown) => void
    cancel: () => void
}

export const createRegionPool = (spawn = () => new Worker(new URL('./region.worker.ts', import.meta.url), {type: 'module'}),
    workers: number = STREAM_BUDGET.workers) => {
    if (!Number.isSafeInteger(workers) || workers < 1) throw new RangeError('工作线程数无效')
    const queue: Job[] = []
    const active = new Map<Worker, Job>()
    const idle: Worker[] = []
    let closed = false
    const pump = () => {
        while (!closed && queue.length && active.size < workers) {
            const job = queue.shift()!
            let worker: Worker
            try {
                worker = idle.pop() ?? spawn()
            } catch (error) {
                job.signal.removeEventListener('abort', job.cancel)
                job.reject(error)
                continue
            }
            active.set(worker, job)
            const finish = (reuse: boolean) => {
                job.signal.removeEventListener('abort', job.cancel)
                active.delete(worker)
                worker.onmessage = worker.onerror = worker.onmessageerror = null
                if (reuse) idle.push(worker)
                else worker.terminate()
                pump()
            }
            const failed = (event: unknown) => {
                job.reject(event)
                finish(false)
            }
            worker.onerror = failed
            worker.onmessageerror = failed
            worker.onmessage = ({data}: MessageEvent<TaskResult | {error: string}>) => {
                if ('error' in data) job.reject(new Error(data.error))
                else if (data.generation !== job.task.generation || data.revision !== job.task.revision
                    || data.region !== job.task.region || data.kind !== job.task.kind) job.reject(new Error('任务版本不匹配'))
                else job.resolve(data)
                finish(true)
            }
            try { worker.postMessage(job.task) } catch (error) { failed(error) }
        }
    }
    return {
        run: (task: Task, signal: AbortSignal) => new Promise<TaskResult>((resolve, reject) => {
            if (closed || signal.aborted || queue.length >= STREAM_BUDGET.queued) {
                reject(new Error('任务已取消或队列已满'))
                return
            }
            const cancel = () => {
                const index = queue.indexOf(job)
                if (index >= 0) queue.splice(index, 1)
                for (const [worker, running] of active) if (running === job) {
                    active.delete(worker)
                    worker.terminate()
                    worker.onmessage = worker.onerror = worker.onmessageerror = null
                }
                signal.removeEventListener('abort', cancel)
                reject(new Error('分片任务已取消'))
                pump()
            }
            const job = {task, signal, resolve, reject, cancel}
            signal.addEventListener('abort', cancel)
            queue.push(job)
            pump()
        }),
        close: () => {
            closed = true
            for (const job of [...queue, ...active.values()]) job.cancel()
            for (const worker of idle.splice(0)) worker.terminate()
        },
    }
}
