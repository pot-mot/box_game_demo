import {DB_VERSION} from './constants.ts'
import {convertError, failure, TABLES, type Driver, type Transaction} from './driver.ts'

const request = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
})

const transactionPort = (tx: IDBTransaction, ranges: typeof IDBKeyRange): Transaction => ({
    get: async (name, key) => {
        const value: unknown = await request(tx.objectStore(name).get(key))
        if (value !== undefined && typeof value !== 'string') throw failure('corrupt')
        return value
    },
    keys: (name, prefix = '', after, limit) => new Promise((resolve, reject) => {
        const keys: string[] = []
        const range = ranges.lowerBound(after ?? prefix, after !== undefined)
        const req = tx.objectStore(name).openKeyCursor(range)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
            const cursor = req.result
            if (!cursor || typeof cursor.key !== 'string' || !cursor.key.startsWith(prefix)) return resolve(keys)
            keys.push(cursor.key)
            if (keys.length === limit) resolve(keys)
            else cursor.continue()
        }
    }),
    put: (name, key, value) => { tx.objectStore(name).put(value, key) },
    remove: (name, key) => { tx.objectStore(name).delete(key) },
    clear: name => { tx.objectStore(name).clear() },
})

export const indexedDriver = async (
    worldId: string, factory = indexedDB, ranges = IDBKeyRange,
): Promise<Driver> => {
    const open = factory.open('box_demo_world:' + worldId, DB_VERSION)
    open.onupgradeneeded = () => {
        for (const name of TABLES) open.result.createObjectStore(name)
    }
    const db = await request(open).catch(error => { throw convertError(error) })
    db.onversionchange = () => db.close()
    return {
        close: () => db.close(),
        run: async <T>(write: boolean, task: (tx: Transaction) => Promise<T>) => {
            // 事务内只等待同一事务中的请求，完成事件才代表整批持久化成功。
            try {
                const tx = db.transaction([...TABLES], write ? 'readwrite' : 'readonly',
                    write ? {durability: 'strict'} : undefined)
                const completion = new Promise<void>((resolve, reject) => {
                    tx.oncomplete = () => resolve()
                    tx.onabort = () => reject(tx.error ?? failure('write'))
                })
                try {
                    const [value] = await Promise.all([task(transactionPort(tx, ranges)), completion])
                    return value
                } catch (error) {
                    try { tx.abort() } catch { /* 浏览器已经终止事务。 */ }
                    throw error
                }
            } catch (error) {
                throw convertError(error)
            }
        },
    }
}
