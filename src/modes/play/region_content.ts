import {z} from 'zod'
import {resolveTendency} from '../../character/faction.ts'
import {Quaternion, Vector3} from 'three'
import {CHUNK_SIZE, CHUNK_VOLUME, VOXEL_SIZE} from '../../entity/building_generator/constants.ts'
import {decodeRle, encodeRle} from '../../entity/building_generator/grid/rle.ts'
import {clipRegions, compareIds, createSimulation, freezeRegions, readRegion, regionAt, regionId, worldPosition,
    type Bounds, type CampAnchor, type FrozenWorld, type RegionRecord, type WorldNode, type WorldPlan} from '../../world'
import {regionCodec} from '../../save_load/region_codec.ts'
import {parseSaveData, type SkippedEntity} from '../../save_load/validation.ts'
import {showSkippedEntitiesNotice} from '../../ui/components/message_dialog.ts'
import {SAVE_FORMAT_VERSION, type SavableDiorama, type SavableEntity, type SaveData, type Vec3JSON} from '../../save_load/types.ts'

/** 生成端提供稳定出生键，运行时自增编号不参与记录寻址。 */
export interface GeneratedEntity {
    readonly id: string
    readonly entity: SavableEntity
    readonly bounds?: Bounds
}

/** 从首次生成的显式存档提取出生键，后续移动沿用首次分配的键。重叠同类实体须由生成方显式区分。 */
export const indexGeneratedEntities = (entities: readonly SavableEntity[]): readonly GeneratedEntity[] => {
    const result: GeneratedEntity[] = []
    for (const entity of entities) {
        if (entity.type === 'diorama') {
            result.push({id: JSON.stringify([entity.type, entity.dioramaId]), entity})
        } else if (entity.type === 'building_generator') {
            for (const world of entity.worlds) {
                const id = JSON.stringify([entity.type, world.owner?.dioramaId, world.owner?.nodeId, ...world.origin])
                result.push({id, entity: {type: entity.type, worlds: [world]}})
            }
        } else {
            const id = JSON.stringify([entity.type, entity.owner?.dioramaId, entity.owner?.nodeId, ...entity.position])
            result.push({id: entity.type === 'character' ? entity.spawnId ?? id : id, entity})
        }
    }
    return result.sort((a, b) => compareIds(a.id, b.id))
}

const rotate = (x: number, z: number, yaw: number): readonly [number, number] => {
    switch (yaw) {
        case 0: return [x, z]
        case 1: return [z, -x]
        case 2: return [-x, -z]
        case 3: return [-z, x]
        default: throw new Error('建筑旋转非法')
    }
}

export const planDioramaNode = (entry: SavableDiorama, bounds: Bounds): WorldNode => {
    const directions = ['+x', '-z', '-x', '+z'] as const
    return {
        nodeId: entry.dioramaId, anchor: worldPosition(...entry.origin), bounds,
        sockets: (entry.blueprint.externalPortals ?? []).map(portal => {
            const [x, y, z] = portal.position
            const [rx, rz] = rotate(x, z, entry.yawQuarter)
            const dir = directions[(directions.indexOf(portal.dir) + entry.yawQuarter) % directions.length]
            return {id: portal.id, dir, width: portal.width, position: [rx, y, rz]}
        }),
    }
}

const keySchema = z.tuple([z.int(), z.int(), z.int()])
const voxelSchema = z.object({owner: z.string(), building: z.int().nonnegative(), key: keySchema, rle: z.string()})
const terrainSchema = z.object({owner: z.string(), samples: z.array(z.tuple([z.int().nonnegative(), z.int().nonnegative(), z.number()]))})
const refSchema = z.object({owner: z.string(), region: z.string()})
const parse = (json: string): unknown => JSON.parse(json) as unknown

export const voxelRecord = (owner: string, building: number, key: Vec3JSON, values: Uint8Array): RegionRecord => {
    if (values.length !== CHUNK_VOLUME) throw new Error('体素块长度非法')
    return {kind: 'voxel', id: JSON.stringify(['voxel', owner, building, ...key]),
        json: JSON.stringify({owner, building, key, rle: encodeRle(values)})}
}

export const entityRecord = (id: string, entity: SavableEntity): RegionRecord =>
    ({kind: 'entity', id: JSON.stringify(['entity', id]), json: JSON.stringify(entity)})

const authority = (entity: SavableEntity): Vec3JSON => {
    if (entity.type === 'building_generator') {
        if (!entity.worlds.length) throw new Error('建筑缺少世界')
        return entity.worlds[0].origin
    }
    return entity.type === 'diorama' ? entity.origin : entity.position
}

/** 对每个非空体素按旋转后的世界中心分区。保留建筑局部块键、调色板和原始坐标。 */
const splitEntity = (entry: GeneratedEntity, plan: WorldPlan, emit: (key: string, record: RegionRecord) => void): void => {
    const {id, entity} = entry
    const size = plan.regionSize
    const locate = (x: number, z: number) => regionId(regionAt(x, z, size))
    const [x, , z] = authority(entity)
    const home = locate(x, z)
    const touched = new Set<string>()
    const header = entityRecord(id, entity.type === 'building_generator'
        ? {...entity, worlds: entity.worlds.map(w => ({...w, chunks: []}))}
        : entity.type === 'terrain' ? {...entity, heights: []} : entity)
    emit(home, header)
    if (entry.bounds) for (const part of clipRegions(entry.bounds, size)) touched.add(regionId(part.key))
    if (entity.type === 'diorama') {
        const node = plan.nodes.find(n => n.nodeId === entity.dioramaId)
        if (!node) throw new Error('箱庭缺少规划节点')
        for (const key of node.regions) touched.add(regionId(key))
    }
    if (entity.type === 'building_generator') {
        for (const [building, world] of entity.worlds.entries()) {
            const [ox, , oz] = world.origin
            touched.add(locate(ox, oz))
            for (const prop of world.props) {
                const [px, pz] = rotate(prop.position[0], prop.position[2], world.yawQuarter)
                touched.add(locate(ox + px, oz + pz))
            }
            for (const chunk of world.chunks) {
                const data = decodeRle(chunk.rle, CHUNK_VOLUME)
                if (data?.length !== CHUNK_VOLUME) throw new Error('建筑块编码非法')
                const parts = new Map<string, Uint8Array>()
                const [cx, , cz] = chunk.key
                for (let i = 0; i < data.length; i++) {
                    if (data[i] === 0) continue
                    if (data[i] > world.palette.length) throw new Error('材质索引越界')
                    const lx = cx * CHUNK_SIZE + Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE))
                    const lz = cz * CHUNK_SIZE + i % CHUNK_SIZE
                    const [px, pz] = rotate((lx + 0.5) * VOXEL_SIZE, (lz + 0.5) * VOXEL_SIZE, world.yawQuarter)
                    const key = locate(ox + px, oz + pz)
                    const part = parts.get(key) ?? new Uint8Array(CHUNK_VOLUME)
                    part[i] = data[i]
                    parts.set(key, part)
                }
                for (const [key, part] of parts) {
                    touched.add(key)
                    emit(key, voxelRecord(id, building, chunk.key, part))
                }
            }
        }
    }
    if (entity.type === 'terrain') {
        const {cellSize, gridSize} = entity.config
        const half = (gridSize - 1) * cellSize / 2
        const rotation = new Quaternion(...entity.quaternion)
        const point = new Vector3()
        const parts = new Map<string, Vec3JSON[]>()
        for (let i = 0; i < gridSize; i++) {
            for (let j = 0; j < gridSize; j++) {
                const y = entity.heights[i]?.[j]
                if (!Number.isFinite(y)) throw new Error('地形高度缺失')
                point.set(i * cellSize - half, y, j * cellSize - half).applyQuaternion(rotation)
                const key = locate(x + point.x, z + point.z)
                const samples = parts.get(key) ?? []
                samples.push([i, j, y])
                parts.set(key, samples)
            }
        }
        for (const [key, samples] of parts) {
            touched.add(key)
            emit(key, {id: JSON.stringify(['terrain', id]), kind: 'terrain', json: JSON.stringify({owner: id, samples})})
        }
    }
    touched.delete(home)
    for (const key of touched) emit(key, {
        id: JSON.stringify(['reference', id]), kind: 'reference', json: JSON.stringify({owner: id, region: home}),
    })
}

export const splitGeneratedEntities = (plan: WorldPlan, entries: readonly GeneratedEntity[]): ReadonlyMap<string, readonly RegionRecord[]> => {
    const records = new Map<string, RegionRecord[]>()
    const seen = new Set<string>()
    for (const entry of entries) {
        if (!entry.id || seen.has(entry.id)) throw new Error('生成实体编号为空或重复')
        seen.add(entry.id)
        splitEntity(entry, plan, (key, record) => {
            const list = records.get(key) ?? []
            list.push(record)
            records.set(key, list)
        })
    }
    return records
}

export const freezeGeneratedWorld = (
    plan: WorldPlan, generatorVersion: string, entries: readonly GeneratedEntity[], explored: ReadonlySet<string>,
    playerFaction?: number,
): Promise<FrozenWorld> => {
    const records = new Map(splitGeneratedEntities(plan, entries))
    const threats = new Map<string, CampAnchor[]>()
    for (const {id, entity} of entries) {
        if (entity.type !== 'character' || entity.config.isPlayer || entity.config.tendency.tendencyId === 'pacifist') continue
        if (playerFaction !== undefined && !resolveTendency(entity.config.tendency)(entity.config.faction, playerFaction)) continue
        const [x, , z] = entity.position
        const home = regionId(regionAt(x, z, plan.regionSize))
        const list = threats.get(home) ?? []
        list.push({id, position: worldPosition(...entity.position), kind: 'patrol', members: ['guard']})
        threats.set(home, list)
    }
    for (const region of plan.regions) {
        const id = regionId(region.key)
        const anchors = threats.get(id) ?? []
        const state = {...createSimulation(anchors.map(a => a.id), anchors), explored: explored.has(id)}
        records.set(id, [...records.get(id) ?? [], {kind: 'simulation', id: 'simulation', json: JSON.stringify(state)}])
    }
    return freezeRegions({plan, generatorVersion, records, explored}, regionCodec)
}

/** 仅解压当前区及所需的邻区定义，跨区静态实体按稳定编号去重。 */
export const readRegionContent = async (world: FrozenWorld, key: string): Promise<readonly RegionRecord[]> => {
    const regions = new Map(world.regions.map(r => [regionId(r.metadata.region.key), r]))
    const local = regions.get(key)
    if (!local) throw new Error('区域不存在')
    const records = await readRegion(local, regionCodec)
    const references = new Map<string, Set<string>>()
    for (const record of records) {
        if (record.kind !== 'reference') continue
        const ref = refSchema.parse(parse(record.json))
        const ids = references.get(ref.region) ?? new Set<string>()
        ids.add(JSON.stringify(['entity', ref.owner]))
        references.set(ref.region, ids)
    }
    const result = [...records]
    for (const [region, ids] of references) {
        const owner = regions.get(region)
        if (!owner || region === key) throw new Error('静态实体归属区非法')
        const definitions = await readRegion(owner, regionCodec, ids)
        if (definitions.length !== ids.size || definitions.some(r => r.kind !== 'entity')) throw new Error('静态实体引用失效')
        result.push(...definitions)
    }
    return result
}

/** 将固化结果还原为现有显式实体格式，整个过程不调用配方或地形生成器。 */
export const restoreGeneratedWorld = async (
    world: FrozenWorld, notify: (skipped: readonly SkippedEntity[]) => Promise<void> = showSkippedEntitiesNotice,
): Promise<SaveData> => {
    const skipped: SkippedEntity[] = []
    const invalid = new Set<string>()
    let index = 0
    const owners = new Map<string, {region: string; entity: SavableEntity}>()
    const fragments: RegionRecord[] = []
    const missing = new Set(world.plan.regions.map(r => regionId(r.key)))
    for (const snapshot of world.regions) {
        const region = regionId(snapshot.metadata.region.key)
        if (snapshot.metadata.worldId !== world.plan.worldId || !missing.delete(region)) throw new Error('分片归属冲突')
        for (const record of await readRegion(snapshot, regionCodec)) {
            if (record.kind !== 'entity') {
                fragments.push(record)
                continue
            }
            const [, id] = z.tuple([z.literal('entity'), z.string().min(1)]).parse(parse(record.id))
            const result = parseSaveData({version: SAVE_FORMAT_VERSION, entities: [parse(record.json)]})
            const entity = result.data.entities[0]
            if (owners.has(id) || invalid.has(id)) throw new Error(`实体定义重复：${id}`)
            const current = index++
            if (!entity) {
                invalid.add(id)
                skipped.push(...result.skipped.map(entry => ({...entry, index: current})))
                continue
            }
            owners.set(id, {region, entity})
        }
    }
    if (missing.size) throw new Error('缺少固化分片')
    const chunks = new Map<string, {values: Uint8Array; key: Vec3JSON; target: {key: Vec3JSON; rle: string}[]}>()
    for (const record of fragments) {
        if (record.kind === 'reference') {
            const ref = refSchema.parse(parse(record.json))
            if (invalid.has(ref.owner)) continue
            if (owners.get(ref.owner)?.region !== ref.region) throw new Error('静态实体引用失效')
        } else if (record.kind === 'terrain') {
            const part = terrainSchema.parse(parse(record.json))
            if (invalid.has(part.owner)) continue
            const terrain = owners.get(part.owner)?.entity
            if (terrain?.type !== 'terrain') throw new Error('地形归属缺失')
            const n = terrain.config.gridSize
            for (const [i, j, height] of part.samples) {
                if (i >= n || j >= n || terrain.heights[i]?.[j] !== undefined) throw new Error('地形采样冲突')
                terrain.heights[i] ??= []
                terrain.heights[i][j] = height
            }
        } else if (record.kind === 'voxel') {
            const part = voxelSchema.parse(parse(record.json))
            if (invalid.has(part.owner)) continue
            const entry = owners.get(part.owner)?.entity
            const building = entry?.type === 'building_generator' ? entry.worlds[part.building] : undefined
            const data = decodeRle(part.rle, CHUNK_VOLUME)
            if (!building || data?.length !== CHUNK_VOLUME) throw new Error('体素片段非法')
            const key = JSON.stringify([part.owner, part.building, ...part.key])
            const chunk = chunks.get(key) ?? {values: new Uint8Array(CHUNK_VOLUME), key: part.key, target: building.chunks}
            for (let i = 0; i < data.length; i++) {
                if (data[i] === 0) continue
                if (chunk.values[i] || data[i] > building.palette.length) throw new Error('体素片段冲突')
                chunk.values[i] = data[i]
            }
            chunks.set(key, chunk)
        }
    }
    for (const {target, key, values} of chunks.values()) target.push({key, rle: encodeRle(values)})
    const entities = [...owners].sort(([a], [b]) => compareIds(a, b)).map(([, {entity}]) => entity)
    for (const entity of entities) {
        if (entity.type !== 'terrain') continue
        const n = entity.config.gridSize
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) if (!Number.isFinite(entity.heights[i]?.[j])) throw new Error('地形片段不完整')
        }
    }
    if (skipped.length) await notify(skipped)
    return {version: SAVE_FORMAT_VERSION, entities}
}
