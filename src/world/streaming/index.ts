import {MAX_REGIONS_PER_FOOTPRINT, STREAM_BUDGET, STREAM_RADII} from '../constants.ts'
import type {RegionKey, WorldPosition} from '../coordinates'
import {compareRegions, regionId} from '../region/spatial.ts'

export const TIERS = ['active', 'visible', 'distant', 'cached'] as const
export type Tier = typeof TIERS[number]
export interface Demand {
    readonly key: RegionKey
    readonly tier: Tier
    readonly distance: number
}
export interface Focus {
    readonly from: WorldPosition
    readonly to?: WorldPosition
    readonly tier: Tier
    readonly radius: number
}

/** 线段与按半径扩大后的分片做相交检测，保守覆盖高速移动和弹丸沿途碰撞。 */
export const planDemand = (size: number, focuses: readonly Focus[], previous?: ReadonlyMap<string, Tier>) => {
    const demand = new Map<string, Demand>()
    if (!Number.isSafeInteger(size) || size <= 0) throw new RangeError('分片尺寸无效')
    for (const {from, to = from, tier, radius} of focuses) {
        const dx = to.x - from.x, dz = to.z - from.z
        const pad = radius + STREAM_RADII.margin
        const x0 = Math.floor((Math.min(from.x, to.x) - pad) / size)
        const z0 = Math.floor((Math.min(from.z, to.z) - pad) / size)
        const x1 = Math.floor((Math.max(from.x, to.x) + pad) / size)
        const z1 = Math.floor((Math.max(from.z, to.z) + pad) / size)
        if (radius < 0 || ![x0, x1, z0, z1].every(Number.isSafeInteger)
            || (x1 - x0 + 1) * (z1 - z0 + 1) > MAX_REGIONS_PER_FOOTPRINT) throw new RangeError('需求超界')
        for (let rx = x0; rx <= x1; rx++) for (let rz = z0; rz <= z1; rz++) {
            const key = {rx, rz}
            const id = regionId(key)
            const old = previous?.get(id)
            const r = old && TIERS.indexOf(old) <= TIERS.indexOf(tier) ? pad : radius
            const x = rx * size - from.x, z = rz * size - from.z
            const left = x - r, right = x + size + r, near = z - r, far = z + size + r
            if ((!dx && (left > 0 || right < 0)) || (!dz && (near > 0 || far < 0))) continue
            const start = Math.max(0, dx ? Math.min(left / dx, right / dx) : 0, dz ? Math.min(near / dz, far / dz) : 0)
            const end = Math.min(1, dx ? Math.max(left / dx, right / dx) : 1, dz ? Math.max(near / dz, far / dz) : 1)
            if (start > end) continue
            const distance = Math.hypot(Math.max(0, x, -x - size), Math.max(0, z, -z - size))
            const prior = demand.get(id)
            if (!prior || TIERS.indexOf(prior.tier) > TIERS.indexOf(tier)
                || (prior.tier === tier && distance < prior.distance)) demand.set(id, {key, tier, distance})
        }
    }
    return [...demand.values()].sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier)
        || a.distance - b.distance || compareRegions(a.key, b.key))
}

export interface StreamPort<T> {
    readonly load: (key: RegionKey, generation: number, signal: AbortSignal) => Promise<T>
    /** 固定步边界同步完成降级、捕获或挂载。返回后该层级已就绪。 */
    readonly transition: (data: T, from: Tier, to: Tier) => void
    readonly dirty: (data: T) => boolean
    readonly flush: (data: T) => Promise<void>
    readonly release: (data: T) => void
}

interface Entry<T> {
    readonly controller: AbortController
    tier: Tier
    data?: T
    saving?: boolean
    failed?: boolean
    error?: unknown
}

export const createRegionStream = <T extends object>(port: StreamPort<T>, budget: {
    resident: number; loads: number; writes: number; transitions: number
} = STREAM_BUDGET) => {
    if (Object.values(budget).some(n => !Number.isSafeInteger(n) || n < 1)) throw new RangeError('调度预算无效')
    const entries = new Map<string, Entry<T>>()
    let generation = 0, loading = 0, writing = 0
    const fail = (entry: Entry<T>, error: unknown) => {
        entry.failed = true
        entry.error = error
    }
    const step = (requests: readonly Demand[]) => {
        const wanted = new Map(requests.slice(0, budget.resident).map(d => [regionId(d.key), d]))
        let remaining = budget.transitions
        let paused = false
        for (const [id, entry] of entries) {
            const data = entry.data
            if (entry.failed && data) paused = true
            if (wanted.has(id)) continue
            if (!data) {
                entry.controller.abort()
                entries.delete(id)
                continue
            }
            if (entry.tier !== 'cached') {
                if (!remaining) continue
                port.transition(data, entry.tier, 'cached')
                entry.tier = 'cached'
                remaining--
            }
            if (entry.saving || entry.failed) continue
            if (port.dirty(data)) {
                if (writing >= budget.writes) {
                    paused = true
                    continue
                }
                entry.saving = true
                writing++
                void port.flush(data).catch(error => fail(entry, error)).finally(() => {
                    writing--
                    entry.saving = false
                })
            } else {
                port.release(data)
                entries.delete(id)
            }
        }
        for (const [id, {key, tier}] of wanted) {
            const existing = entries.get(id)
            if (existing) {
                if (existing.data && existing.tier !== tier && remaining) {
                    port.transition(existing.data, existing.tier, tier)
                    existing.tier = tier
                    remaining--
                }
                continue
            }
            if (loading >= budget.loads || entries.size >= budget.resident || (paused && tier !== 'active')) continue
            const entry: Entry<T> = {controller: new AbortController(), tier: 'cached'}
            entries.set(id, entry)
            loading++
            void port.load(key, ++generation, entry.controller.signal).then(data => {
                if (entries.get(id) === entry) entry.data = data
                else port.release(data)
            }).catch(error => fail(entry, error)).finally(() => { loading-- })
        }
        return {resident: entries.size, loading, writing, paused,
            queued: requests.filter(r => !entries.get(regionId(r.key))?.data).length}
    }
    return {
        step,
        invalidate: (keys: readonly RegionKey[]) => {
            const ids = new Set(keys.map(regionId))
            for (const id of ids) {
                const entry = entries.get(id)
                if (entry?.saving || (entry?.data && port.dirty(entry.data))) throw new Error('仍有未写回的数据')
            }
            for (const id of ids) {
                const entry = entries.get(id)
                if (!entry) continue
                entry.controller.abort()
                if (entry.data) {
                    if (entry.tier !== 'cached') port.transition(entry.data, entry.tier, 'cached')
                    if (port.dirty(entry.data)) {
                        entry.tier = 'cached'
                        throw new Error('休眠产生未写回的数据')
                    }
                    port.release(entry.data)
                }
                entries.delete(id)
            }
        },
        ready: (requests: readonly Demand[]) => requests.every(({key, tier}) => {
            const entry = entries.get(regionId(key))
            return entry?.data !== undefined && TIERS.indexOf(entry.tier) <= TIERS.indexOf(tier)
        }),
        error: (key: RegionKey) => entries.get(regionId(key))?.error,
        retry: (key: RegionKey) => {
            const id = regionId(key)
            const entry = entries.get(id)
            if (!entry?.failed) return
            if (!entry.data) entries.delete(id)
            else {
                entry.failed = false
                entry.error = undefined
            }
        },
        tiers: () => new Map([...entries].map(([id, e]) => [id, e.tier])),
        get drained() { return !entries.size && !loading && !writing },
    }
}
