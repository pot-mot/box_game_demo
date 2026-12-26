/** 一个端口实例只服务一个世界。未写入过的键版本为零，删除保留版本。 */
export interface WorldEdit {
    readonly key: string
    readonly expected: number
    readonly value?: string
}

export interface WorldBatch {
    readonly operation: string
    readonly edits: readonly WorldEdit[]
    readonly expectedCommit?: number
}

export interface WorldView {
    readonly commit: number
    readonly versions: ReadonlyMap<string, number>
    readonly values: ReadonlyMap<string, string>
    readonly damaged: ReadonlySet<string>
}

export interface WorldQuery {
    readonly keys?: readonly string[]
    readonly page?: {readonly prefix: string; readonly after?: string; readonly limit: number}
    readonly atCommit?: number
}

export interface WorldStore {
    readonly worldId: string
    readonly read: (query?: WorldQuery) => Promise<WorldView>
    readonly commit: (batch: WorldBatch) => Promise<number>
    readonly recover: (expectedCommit: number) => Promise<number>
    /** 仅在旧请求已结清后执行。推进提交号，之后新写入必须携带快照提交号。 */
    readonly prune: (expectedCommit: number, through: number) => Promise<{
        readonly commit: number; readonly receipts: number; readonly tombstones: number
    }>
    readonly close: () => void
}

export type StorageFailure = 'conflict' | 'quota' | 'corrupt' | 'write' | 'invalid'

/** 固定步同步捕获序列化结果。落盘期间同键再变脏时保留新值。 */
export const createWriteBuffer = () => {
    const dirty = new Map<string, {readonly value?: string}>()
    let pending: WorldBatch | undefined
    let captured = new Map(dirty)
    let writing = false
    let failed = false
    return {
        set: (key: string, value?: string) => { dirty.set(key, Object.freeze({value})) },
        get canUnload() { return !dirty.size && !writing },
        get paused() { return failed },
        snapshot: () => new Map(dirty),
        flush: async (store: WorldStore, view: WorldView, operation: string) => {
            if (writing || !dirty.size) throw new Error('没有可提交的独立批次')
            if (pending && pending.operation !== operation) throw new Error('须先重试原操作')
            if (!pending) {
                captured = new Map(dirty)
                pending = {operation, expectedCommit: view.commit, edits: [...captured].map(([key, {value}]) =>
                    ({key, value, expected: view.versions.get(key) ?? 0}))}
            }
            writing = true
            try {
                const result = await store.commit(pending)
                for (const [key, entry] of captured) if (dirty.get(key) === entry) dirty.delete(key)
                pending = undefined
                captured.clear()
                failed = false
                return result
            } catch (error) {
                failed = true
                if (error instanceof Error && error.name === 'conflict') pending = undefined
                throw error
            } finally {
                writing = false
            }
        },
    }
}
