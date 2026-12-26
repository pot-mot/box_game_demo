import type {StorageFailure} from '../../world'

export const TABLES = ['data', 'versions', 'control', 'operations', 'undo', 'quarantine'] as const
type Table = typeof TABLES[number]

export interface Transaction {
    get: (table: Table, key: string) => Promise<string | undefined>
    keys: (table: Table, prefix?: string, after?: string, limit?: number) => Promise<string[]>
    put: (table: Table, key: string, value: string) => void
    remove: (table: Table, key: string) => void
    clear: (table: Table) => void
}

export interface Driver {
    run: <T>(write: boolean, task: (tx: Transaction) => Promise<T>) => Promise<T>
    close: () => void
}

export const failure = (name: StorageFailure, cause?: unknown) =>
    Object.assign(new Error('世界存储操作失败', {cause}), {name})

export const convertError = (cause: unknown) => {
    if (cause instanceof Error && cause.name === 'QuotaExceededError') return failure('quota', cause)
    if (cause instanceof Error && cause.name !== 'AbortError' && !(cause instanceof DOMException)) return cause
    return failure('write', cause)
}

export const memoryDriver = (): Driver => {
    let tables = new Map(TABLES.map(name => [name, new Map<string, string>()]))
    let tail = Promise.resolve()
    let closed = false
    return {
        close: () => { closed = true },
        run: (write, task) => {
            if (closed) return Promise.reject(failure('write'))
            const result = tail.then(async () => {
                const current = write ? new Map([...tables].map(([name, rows]) => [name, new Map(rows)])) : tables
                const value = await task({
                    get: async (name, key) => current.get(name)!.get(key),
                    keys: async (name, prefix = '', after = '', limit) => [...current.get(name)!.keys()]
                        .filter(key => key.startsWith(prefix) && key > after).sort().slice(0, limit),
                    put: (name, key, data) => current.get(name)!.set(key, data),
                    remove: (name, key) => current.get(name)!.delete(key),
                    clear: name => current.get(name)!.clear(),
                })
                tables = current
                return value
            })
            tail = result.then(() => {}, () => {})
            return result
        },
    }
}
