import {executeTask, type Task} from './tasks.ts'

self.onmessage = async ({data}: MessageEvent<Task>) => {
    try {
        const result = await executeTask(data)
        const mesh = result.kind === 'mesh' ? result.mesh : undefined
        self.postMessage(result, {transfer: mesh ? [mesh.positions.buffer, mesh.indices.buffer,
            mesh.normals.buffer, mesh.colors.buffer, mesh.uvs.buffer] : []})
    } catch (error) {
        self.postMessage({error: error instanceof Error ? error.message : '分片任务失败'})
    }
}
