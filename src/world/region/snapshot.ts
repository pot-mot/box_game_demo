import {CHECKSUM_FACTOR, CHECKSUM_INITIAL, MAX_BLOCK_BYTES, REGION_PACK_CONCURRENCY, WORLD_FORMAT} from '../constants.ts'
import type {RegionPlan, WorldPlan} from '../planning/types.ts'
import {compareIds, freezeData, regionBounds, regionId} from './spatial.ts'

export const RECORD_KINDS = ['entity', 'voxel', 'terrain', 'reference', 'geometry', 'anchor', 'death', 'camp', 'simulation'] as const
export type RecordKind = typeof RECORD_KINDS[number]

export interface RegionRecord {
    readonly id: string
    readonly kind: RecordKind
    readonly json: string
}

export type RegionChange =
    | {readonly op: 'put'; readonly record: RegionRecord}
    | {readonly op: 'delete'; readonly id: string}

export interface BlockCodec {
    readonly encoding: string
    readonly compress: (bytes: Uint8Array<ArrayBuffer>) => Promise<string>
    readonly decompress: (encoded: string, expectedLength: number) => Promise<Uint8Array>
}

interface DirectoryEntry {
    readonly generatorVersion: string
    readonly id: string
    readonly kind: RecordKind
    readonly length: number
    readonly checksum: number
}

export interface RegionMetadata {
    readonly worldId: string
    readonly seed: number
    readonly formatVersion: number
    readonly generatorVersion: string
    readonly region: RegionPlan
    readonly bounds: ReturnType<typeof regionBounds>
    readonly explored: boolean
    readonly encoding: string
    readonly baseRevision: number
    readonly revision: number
    readonly directory: readonly DirectoryEntry[]
}

export interface RegionSnapshot {
    readonly metadata: RegionMetadata
    /** 与目录按下标一一对应，单块可独立解码。 */
    readonly base: readonly string[]
    readonly delta: {readonly baseRevision: number; readonly changes: readonly RegionChange[]}
}

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', {fatal: true})
const checksum = (bytes: Uint8Array): number => {
    let hash = CHECKSUM_INITIAL
    for (const byte of bytes) hash = Math.imul(hash ^ byte, CHECKSUM_FACTOR)
    return hash >>> 0
}

const validate = (record: RegionRecord): Uint8Array<ArrayBuffer> => {
    if (!record.id || !RECORD_KINDS.includes(record.kind) || typeof record.json !== 'string') throw new Error('记录非法')
    const bytes = encoder.encode(record.json)
    if (bytes.length > MAX_BLOCK_BYTES) throw new Error('基础块过大')
    JSON.parse(record.json)
    return bytes
}

const pack = async (
    header: Omit<RegionMetadata, 'directory'>, records: readonly RegionRecord[], codec: BlockCodec,
    sources?: ReadonlyMap<string, string>,
): Promise<RegionSnapshot> => {
    const directory: DirectoryEntry[] = []
    const base: string[] = []
    const sorted = [...records].sort((a, b) => compareIds(a.id, b.id))
    for (const record of sorted) {
        if (directory.at(-1)?.id === record.id) throw new Error('基础记录编号重复')
        const bytes = validate(record)
        directory.push({id: record.id, kind: record.kind, length: bytes.length, checksum: checksum(bytes),
            generatorVersion: sources?.get(record.id) ?? header.generatorVersion})
        base.push(await codec.compress(bytes))
    }
    return freezeData({metadata: {...header, directory}, base, delta: {baseRevision: header.baseRevision, changes: []}})
}

export interface GenerationBatch {
    readonly plan: WorldPlan
    readonly generatorVersion: string
    readonly explored: ReadonlySet<string>
    readonly records: ReadonlyMap<string, readonly RegionRecord[]>
}

export interface FrozenWorld {
    readonly plan: WorldPlan
    readonly regions: readonly RegionSnapshot[]
}

/** 只有整批成功后才交出节点、共享边界、预留空间及全部分片。 */
export const freezeRegions = async (batch: GenerationBatch, codec: BlockCodec): Promise<FrozenWorld> => {
    const {plan, generatorVersion} = batch
    if (!generatorVersion) throw new Error('缺少生成版本')
    const keys = new Set(plan.regions.map(r => regionId(r.key)))
    for (const id of [...batch.records.keys(), ...batch.explored]) if (!keys.has(id)) throw new Error(`未规划区域：${id}`)
    const pending = plan.regions.map(region => {
        const id = regionId(region.key)
        const records = structuredClone([...(batch.records.get(id) ?? [])])
        if (region.sections.length) records.push({kind: 'geometry', id: 'routes', json: JSON.stringify(region.sections)})
        const explored = batch.explored.has(id)
        return () => pack({
            worldId: plan.worldId, seed: plan.seed, region, generatorVersion, formatVersion: WORLD_FORMAT,
            bounds: regionBounds(region.key, plan.regionSize), explored,
            encoding: codec.encoding, baseRevision: 1, revision: 1,
        }, records, codec)
    })
    const regions: RegionSnapshot[] = []
    for (let i = 0; i < pending.length; i += REGION_PACK_CONCURRENCY) {
        regions.push(...await Promise.all(pending.slice(i, i + REGION_PACK_CONCURRENCY).map(run => run())))
    }
    return freezeData({plan, regions})
}

const changeId = (value: RegionChange): string => value.op === 'put' ? value.record.id : value.id

const checkSnapshot = ({metadata, base, delta}: RegionSnapshot): void => {
    if (!Number.isSafeInteger(metadata.revision) || !Number.isSafeInteger(metadata.baseRevision) || metadata.baseRevision < 1
        || metadata.formatVersion !== WORLD_FORMAT || metadata.baseRevision !== delta.baseRevision
        || metadata.revision < metadata.baseRevision || metadata.directory.length !== base.length) throw new Error('分片版本或目录不匹配')
    let last: string | undefined
    for (const entry of metadata.directory) {
        if (!entry.id || (last !== undefined && entry.id <= last) || !RECORD_KINDS.includes(entry.kind)
            || !Number.isSafeInteger(entry.length) || entry.length <= 0 || entry.length > MAX_BLOCK_BYTES) throw new Error('基础块目录非法')
        last = entry.id
    }
}

/** 调用方提交读到的版本。过期差量不能覆盖较新记录或压实后的新基础。 */
export const applyChanges = (
    snapshot: RegionSnapshot, revision: number, changes: readonly RegionChange[], explored = snapshot.metadata.explored,
): RegionSnapshot => {
    checkSnapshot(snapshot)
    const {metadata, base, delta} = snapshot
    if (metadata.revision !== revision || (metadata.explored && !explored)) throw new Error('分片修订冲突')
    const merged = new Map(delta.changes.map(c => [changeId(c), c]))
    for (const change of structuredClone(changes)) {
        if (!changeId(change)) throw new Error('差量编号为空')
        if (change.op === 'put') validate(change.record)
        merged.set(changeId(change), change)
    }
    return freezeData({
        metadata: {...metadata, explored, revision: revision + 1}, base,
        delta: {...delta, changes: [...merged.values()].sort((a, b) => compareIds(changeId(a), changeId(b)))},
    })
}

export const readRegion = async (
    snapshot: RegionSnapshot, codec: BlockCodec, ids?: ReadonlySet<string>,
): Promise<readonly RegionRecord[]> => {
    checkSnapshot(snapshot)
    const {metadata, base, delta} = snapshot
    if (metadata.encoding !== codec.encoding) throw new Error('未知压缩编码')
    const values = new Map<string, RegionRecord>()
    const overridden = new Set<string>()
    for (const change of delta.changes) {
        const id = changeId(change)
        if (!id || overridden.has(id) || (change.op !== 'put' && change.op !== 'delete')) throw new Error('差量非法')
        overridden.add(id)
        if (change.op === 'put' && (!ids || ids.has(id))) {
            validate(change.record)
            values.set(id, change.record)
        }
    }
    for (const [i, entry] of metadata.directory.entries()) {
        const {id, kind, length} = entry
        if (overridden.has(id) || (ids && !ids.has(id))) continue
        const bytes = await codec.decompress(base[i], length)
        if (bytes.length !== length || checksum(bytes) !== entry.checksum) throw new Error('基础块校验失败')
        const json = decoder.decode(bytes)
        JSON.parse(json)
        values.set(id, {id, kind, json})
    }
    return [...values.values()].sort((a, b) => compareIds(a.id, b.id))
}

/** 对比同一范围的完整记录集。仅有局部脏键时直接调用 applyChanges，避免将未加载内容误判为删除。 */
export const diffRecords = (before: readonly RegionRecord[], after: readonly RegionRecord[]): readonly RegionChange[] => {
    const previous = new Map(before.map(r => [r.id, r]))
    const seen = new Set<string>()
    if (previous.size !== before.length) throw new Error('原记录编号重复')
    const changes: RegionChange[] = []
    for (const record of after) {
        if (seen.has(record.id)) throw new Error('新记录编号重复')
        seen.add(record.id)
        const old = previous.get(record.id)
        previous.delete(record.id)
        if (old?.kind !== record.kind || old.json !== record.json) changes.push({op: 'put', record})
    }
    for (const id of previous.keys()) changes.push({op: 'delete', id})
    return changes.sort((a, b) => compareIds(changeId(a), changeId(b)))
}

export const compactRegion = async (snapshot: RegionSnapshot, codec: BlockCodec): Promise<RegionSnapshot> => {
    const records = await readRegion(snapshot, codec)
    const revision = snapshot.metadata.revision + 1
    const sources = new Map(snapshot.metadata.directory.map(d => [d.id, d.generatorVersion]))
    return pack({...snapshot.metadata, revision, baseRevision: revision}, records, codec, sources)
}
