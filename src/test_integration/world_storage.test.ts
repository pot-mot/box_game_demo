import {describe, expect, it} from 'vitest'
import {IDBFactory, IDBKeyRange} from 'fake-indexeddb'
import {createWriteBuffer, type WorldBatch} from '../world'
import {createStore} from '../save_load/world_storage'
import {memoryDriver, type Driver} from '../save_load/world_storage/driver.ts'
import {indexedDriver} from '../save_load/world_storage/indexed_db.ts'

const open = (browser: boolean) => browser
    ? indexedDriver('castle', new IDBFactory(), IDBKeyRange) : memoryDriver()
const seed: WorldBatch = {operation: 'create', edits: [
    {key: 'region/a', expected: 0, value: 'item'}, {key: 'region/b', expected: 0, value: ''},
    {key: 'owner', expected: 0, value: 'a'}, {key: 'inventory', expected: 0, value: '0'},
]}
const transfer: WorldBatch = {operation: 'move', edits: [
    {key: 'region/a', expected: 1}, {key: 'region/b', expected: 1, value: 'item'},
    {key: 'owner', expected: 1, value: 'b'},
]}
const fault = (driver: Driver, name: string): Driver => ({
    ...driver, run: (write, task) => driver.run(write, tx => task({...tx, put: (table, key, value) => {
        tx.put(table, key, value)
        if (table === 'data' && key === 'region/b') throw new DOMException('模拟写入故障', name)
    }})),
})

describe.each([false, true])('世界存储契约，使用浏览器适配器 %s', browser => {
    it('检查点裁剪保留最新回执，拒绝旧读者复活已删除键，支持重读后新建', async () => {
        const store = createStore('castle', await open(browser))
        await store.commit(seed)
        await store.commit(transfer)
        const last = {operation: 'clock', edits: [{key: 'clock', value: '3', expected: 0}]}
        await store.commit(last)
        await expect(store.prune(2, 1)).rejects.toMatchObject({name: 'conflict'})
        await expect(store.prune(3, 3)).rejects.toMatchObject({name: 'invalid'})
        expect(await store.prune(3, 2)).toEqual({commit: 4, receipts: 2, tombstones: 1})
        expect(await store.commit(last)).toBe(3)
        const view = await store.read()
        expect(view.versions.has('region/a')).toBe(false)
        expect(view.values.get('region/b')).toBe('item')
        const batch = {operation: 'new', edits: [seed.edits[0]]}
        await expect(store.commit(batch)).rejects.toMatchObject({name: 'conflict'})
        await expect(store.commit({...batch, expectedCommit: 3})).rejects.toMatchObject({name: 'conflict'})
        expect(await store.commit({...batch, expectedCommit: view.commit})).toBe(5)
        store.close()
    })

    it('删除版本损坏时回滚整批裁剪，原回执仍能幂等重试', async () => {
        const driver = await open(browser)
        const store = createStore('castle', driver)
        await store.commit(seed)
        await store.commit(transfer)
        await store.commit({operation: 'clock', edits: [{key: 'clock', value: '3', expected: 0}]})
        await driver.run(true, async tx => tx.put('data', 'region/a', 'broken'))
        await expect(store.prune(3, 2)).rejects.toMatchObject({name: 'corrupt'})
        expect(await store.commit(seed)).toBe(1)
        expect((await store.read()).commit).toBe(3)
        store.close()
    })

    it('按键读取、分页游标与提交号绑定，独立背包写入不覆盖其他部分', async () => {
        const store = createStore('castle', await open(browser))
        await store.commit(seed)
        const first = await store.read({page: {prefix: 'region/', limit: 1}})
        expect([...first.values.keys()]).toEqual(['region/a'])
        const query = {page: {prefix: 'region/', after: 'region/a', limit: 1}, atCommit: first.commit}
        expect([...(await store.read(query)).values.keys()]).toEqual(['region/b'])
        await store.commit({operation: 'equip', edits: [{key: 'inventory', expected: 1, value: '1'}]})
        await expect(store.read(query)).rejects.toMatchObject({name: 'conflict'})
        expect([...(await store.read({keys: ['owner']})).values]).toEqual([['owner', 'a']])
        store.close()
    })

    it('并发取物只能成功一次，失败方不留部分修改，重复提交返回原提交号', async () => {
        const store = createStore('castle', await open(browser))
        await store.commit(seed)
        const take = {operation: 'take', edits: [
            {key: 'inventory', expected: 1, value: '1'}, {key: 'region/a', expected: 1}, {key: 'owner', expected: 1},
        ]}
        const results = await Promise.allSettled([store.commit(take), store.commit({...take, operation: 'other'})])
        expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected'])
        expect(await store.commit(take)).toBe(2)
        await expect(store.commit({...take, edits: seed.edits})).rejects.toMatchObject({name: 'conflict'})
        await expect(store.commit(transfer)).rejects.toMatchObject({name: 'conflict'})
        expect([...(await store.read()).values]).toEqual([['inventory', '1'], ['region/b', '']])
        store.close()
    })

    it.each(['AbortError', 'QuotaExceededError'])('跨区写入发生 %s 时整笔回滚，重试只清除已落盘的修订', async name => {
        const driver = await open(browser)
        const store = createStore('castle', driver)
        await store.commit(seed)
        const before = await store.read()
        const dirty = createWriteBuffer()
        for (const e of transfer.edits) dirty.set(e.key, e.value)
        await expect(dirty.flush(createStore('castle', fault(driver, name)), before, 'move'))
            .rejects.toMatchObject({name: name === 'AbortError' ? 'write' : 'quota'})
        expect(await store.read()).toEqual(before)
        expect(dirty.paused).toBe(true)
        expect(dirty.canUnload).toBe(false)
        const saving = dirty.flush(store, before, 'move')
        dirty.set('region/b', 'new')
        await saving
        expect([...dirty.snapshot().keys()]).toEqual(['region/b'])
        expect((await store.read()).values.get('region/b')).toBe('item')
        await dirty.flush(store, await store.read(), 'edit')
        expect(dirty.canUnload).toBe(true)
        store.close()
    })

    it('损坏时整笔恢复迁移前快照，旧区损坏无法恢复时仅隔离该键并禁止覆盖', async () => {
        const driver = await open(browser)
        const store = createStore('castle', driver)
        await store.commit(seed)
        const before = await store.read()
        await store.commit(transfer)
        await driver.run(true, async tx => tx.put('data', 'region/b', 'broken'))
        expect((await store.read()).damaged.has('region/b')).toBe(true)
        expect(await store.recover(2)).toBe(3)
        expect((await store.read()).values).toEqual(before.values)
        await driver.run(true, async tx => tx.remove('data', 'region/a'))
        await expect(store.recover(3)).rejects.toMatchObject({name: 'corrupt'})
        await expect(store.commit({operation: 'replace', edits: [{key: 'region/a', expected: 0, value: 'new'}]}))
            .rejects.toMatchObject({name: 'corrupt'})
        expect((await store.read()).values.get('inventory')).toBe('0')
        store.close()
    })
})

it('同一库重开可见已发布结果，不同世界隔离', async () => {
    const factory = new IDBFactory()
    const connect = async (id: string) => createStore(id, await indexedDriver(id, factory, IDBKeyRange))
    const a = await connect('a')
    await a.commit(seed)
    a.close()
    const again = await connect('a')
    const b = await connect('b')
    expect((await again.read()).commit).toBe(1)
    expect((await b.read()).commit).toBe(0)
    again.close()
    b.close()
})
