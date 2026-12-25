import {planWorld} from '../planning'
import type {PlanInput} from '../planning/types.ts'
import {freezeData, regionId} from './spatial.ts'
import {freezeRegions, readRegion, type BlockCodec, type FrozenWorld, type RegionRecord, type RegionSnapshot} from './snapshot.ts'

export interface WorldExpansion extends Pick<PlanInput, 'nodes' | 'connections' | 'emptyRegions' | 'heightAt' | 'canTraverse' | 'walker' | 'frontier'> {
    readonly generatorVersion: string
    readonly explored: ReadonlySet<string>
    readonly records: ReadonlyMap<string, readonly RegionRecord[]>
}

/** 仅扩展未探索空间。已探索区直接复用，预留区合并旧片段，不执行历史生成器。 */
export const extendRegions = async (previous: FrozenWorld, input: WorldExpansion, codec: BlockCodec): Promise<FrozenWorld> => {
    const old = previous.plan
    const oldRegions = new Map(previous.regions.map(snapshot => [regionId(snapshot.metadata.region.key), snapshot]))
    for (const node of input.nodes) {
        const b = node.bounds
        for (const {bounds: a} of old.nodes) {
            if (a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ) {
                throw new Error('新节点与已固化节点的预留空间重叠')
            }
        }
    }
    const lockedBoundaries = old.boundaries
    const plan = planWorld({
        ...input, worldId: old.worldId, seed: old.seed, regionSize: old.regionSize, startNodeId: old.startNodeId,
        nodes: [...old.nodes, ...input.nodes], connections: [...old.connections, ...input.connections],
        emptyRegions: [...old.regions.map(r => r.key), ...input.emptyRegions ?? []], lockedBoundaries,
    })
    const records = new Map(input.records)
    const reuse = new Map<string, RegionSnapshot>()
    const sources = new Map<string, Map<string, string>>()
    const changed = []
    for (const region of plan.regions) {
        const key = regionId(region.key)
        const snapshot = oldRegions.get(key)
        if (snapshot) {
            const {metadata} = snapshot
            const same = JSON.stringify(metadata.region) === JSON.stringify(region)
            if (same && !records.has(key) && (!input.explored.has(key) || metadata.explored)) {
                reuse.set(key, snapshot)
                continue
            }
            if (metadata.explored) throw new Error('不能重写已探索区')
            const retained = (await readRegion(snapshot, codec)).filter(record => record.id !== 'routes')
            records.set(key, [...retained, ...records.get(key) ?? []])
            sources.set(key, new Map(metadata.directory.map(d => [d.id, d.generatorVersion])))
        }
        changed.push(region)
    }
    const explored = new Set([...input.explored].filter(key => !reuse.has(key)))
    const batch = await freezeRegions({plan: {...plan, regions: changed}, records, generatorVersion: input.generatorVersion, explored}, codec)
    for (const snapshot of batch.regions) {
        const key = regionId(snapshot.metadata.region.key)
        const prior = oldRegions.get(key)
        if (!prior) {
            reuse.set(key, snapshot)
            continue
        }
        const revision = prior.metadata.revision + 1
        const directory = snapshot.metadata.directory.map(d => ({...d, generatorVersion: sources.get(key)?.get(d.id) ?? d.generatorVersion}))
        reuse.set(key, {...snapshot, metadata: {...snapshot.metadata, directory, revision, baseRevision: revision},
            delta: {baseRevision: revision, changes: []}})
    }
    const regions = plan.regions.map(region => {
        const snapshot = reuse.get(regionId(region.key))
        if (!snapshot) throw new Error('缺少扩展分片')
        return snapshot
    })
    return freezeData({plan, regions})
}
