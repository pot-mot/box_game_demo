import {z} from 'zod'
import type {WorldStore, WorldView} from '../../world'
import {convertError, failure, memoryDriver, type Driver, type Transaction} from './driver.ts'
import {indexedDriver} from './indexed_db.ts'
import {HASH_FACTOR, HASH_SEED} from './constants.ts'

/** 用于发现意外损坏。键参与校验，交换两个分片也能检出。 */
export const fingerprint = (text: string) => {
    let hash = HASH_SEED
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), HASH_FACTOR)
    return hash >>> 0
}

const stamp = z.tuple([z.int().positive(), z.int().nonnegative(), z.boolean()])
const previous = z.tuple([z.string(), z.string().nullable()])
const receipt = z.tuple([z.int().positive(), z.int().nonnegative()])
const parse = <T>(schema: z.ZodType<T>, raw?: string) => {
    try { return schema.parse(JSON.parse(raw ?? '') as unknown) }
    catch { throw failure('corrupt') }
}

const head = async (tx: Transaction, expected?: number) => {
    const commit = parse(z.int().nonnegative(), await tx.get('control', 'commit') ?? '0')
    if (expected !== undefined && commit !== expected) throw failure('conflict')
    return commit
}

const signature = (key: string, version: number, value?: string) =>
    fingerprint(JSON.stringify([key, version, value]))

const row = async (tx: Transaction, key: string) => {
    const [index, value] = await Promise.all([tx.get('versions', key), tx.get('data', key)])
    if (index === undefined && value === undefined) return {version: 0, value, damaged: false}
    try {
        const [version, hash, present] = parse(stamp, index)
        if (present === (value !== undefined) && hash === signature(key, version, value)) {
            return {version, value, damaged: false}
        }
    } catch { /* 保留原始记录，其他键仍可读取。 */ }
    return {version: -1, value, damaged: true}
}

const put = (tx: Transaction, key: string, version: number, value?: string) => {
    if (value === undefined) tx.remove('data', key)
    else tx.put('data', key, value)
    tx.put('versions', key, JSON.stringify([version, signature(key, version, value), value !== undefined]))
}

export const createStore = (worldId: string, driver: Driver): WorldStore => {
    if (!worldId) throw failure('invalid')
    return {
        worldId, close: driver.close,
        read: (query = {}) => {
            const {page, keys, atCommit} = structuredClone(query)
            return driver.run(false, async (tx): Promise<WorldView> => {
                if (page && (keys || !Number.isSafeInteger(page.limit) || page.limit <= 0
                    || (page.after !== undefined && !page.after.startsWith(page.prefix)))) throw failure('invalid')
                const commit = await head(tx, atCommit)
                const selected = keys ?? (page
                    ? await tx.keys('versions', page.prefix, page.after, page.limit)
                    : [...new Set((await Promise.all([tx.keys('versions'), tx.keys('data')])).flat())].sort())
                const versions = new Map<string, number>()
                const values = new Map<string, string>()
                const damaged = new Set<string>()
                const rows = await Promise.all(selected.map(key => row(tx, key)))
                rows.forEach(({version, value, damaged: bad}, i) => {
                    const key = selected[i]
                    versions.set(key, version)
                    if (bad) damaged.add(key)
                    else if (value !== undefined) values.set(key, value)
                })
                return {commit, versions, values, damaged}
            })
        },
        commit: async batch => {
            const {operation, edits, expectedCommit} = structuredClone(batch)
            if (!operation || !edits.length || new Set(edits.map(e => e.key)).size !== edits.length
                || edits.some(e => !e.key || !Number.isSafeInteger(e.expected) || e.expected < 0)) throw failure('invalid')
            const hash = fingerprint(JSON.stringify(edits.map(e => [e.key, e.expected, e.value])))
            return driver.run(true, async tx => {
                const seen = await tx.get('operations', operation)
                if (seen !== undefined) {
                    const [commit, original] = parse(receipt, seen)
                    if (hash !== original) throw failure('conflict')
                    return commit
                }
                const next = 1 + await head(tx, expectedCommit)
                if (expectedCommit === undefined && await tx.get('control', 'pruned') !== undefined) throw failure('conflict')
                if (!Number.isSafeInteger(next)) throw failure('invalid')
                const old = await Promise.all(edits.map(e => row(tx, e.key)))
                tx.clear('undo')
                const checks: number[] = []
                for (const [i, {key, expected, value}] of edits.entries()) {
                    if (old[i].damaged) throw failure('corrupt')
                    if (old[i].version !== expected) throw failure('conflict')
                    const backup = JSON.stringify([key, old[i].value])
                    checks.push(fingerprint(backup))
                    tx.put('undo', key, backup)
                    put(tx, key, next, value)
                }
                tx.put('control', 'last', JSON.stringify([operation, checks.sort()]))
                tx.put('control', 'commit', String(next))
                tx.put('operations', operation, JSON.stringify([next, hash]))
                return next
            }).catch(error => { throw convertError(error) })
        },
        prune: (expected, through) => driver.run(true, async tx => {
            const commit = await head(tx, expected)
            const prior = parse(z.int().nonnegative(), await tx.get('control', 'pruned') ?? '0')
            if (!Number.isSafeInteger(through) || through <= prior || through >= commit
                || !Number.isSafeInteger(commit + 1)) throw failure('invalid')
            // 维护事务只在检查点执行，保留最近一次写入的撤销信息和回执。
            const last = await tx.get('control', 'last')
            const protectedId = last && parse(z.tuple([z.string(), z.array(z.int())]), last)[0]
            let receipts = 0, tombstones = 0
            for (const id of await tx.keys('operations')) {
                if (id === protectedId || parse(receipt, await tx.get('operations', id))[0] > through) continue
                tx.remove('operations', id)
                receipts++
            }
            for (const key of await tx.keys('versions')) {
                const [version, , present] = parse(stamp, await tx.get('versions', key))
                if (present || version > through) continue
                if ((await row(tx, key)).damaged) throw failure('corrupt')
                tx.remove('versions', key)
                tombstones++
            }
            // 旧快照和不带提交号的重放均不得将已裁剪的删除键误判成首次创建。
            tx.put('control', 'pruned', String(through))
            tx.put('control', 'commit', String(commit + 1))
            return {commit: commit + 1, receipts, tombstones}
        }),
        recover: expected => driver.run(true, async tx => {
            const commit = await head(tx, expected)
            const last = await tx.get('control', 'last')
            if (commit < 2 || !last) throw failure('corrupt')
            const [operation, checks] = parse(z.tuple([z.string(), z.array(z.int())]), last)
            const keys = await tx.keys('undo')
            const backups = await Promise.all(keys.map(async key => (await tx.get('undo', key)) ?? ''))
            if (JSON.stringify(checks) !== JSON.stringify(backups.map(fingerprint).sort())) throw failure('corrupt')
            const rows = await Promise.all(keys.map(key => row(tx, key)))
            if (!rows.some(r => r.damaged)) throw failure('corrupt')
            // 撤销整笔操作并推进版本，避免旧读者再次写入。保留损坏数据供诊断。
            for (const [i, key] of keys.entries()) {
                const [original, value] = parse(previous, backups[i])
                if (original !== key) throw failure('corrupt')
                tx.put('quarantine', JSON.stringify([commit, key]), JSON.stringify([await tx.get('versions', key), rows[i].value]))
                put(tx, key, commit + 1, value ?? undefined)
            }
            tx.remove('operations', operation)
            tx.remove('control', 'last')
            tx.clear('undo')
            tx.put('control', 'commit', String(commit + 1))
            return commit + 1
        }),
    }
}

export const createMemoryWorldStore = (id: string) => createStore(id, memoryDriver())
export const openIndexedWorldStore = async (id: string) => createStore(id, await indexedDriver(id))
