import {z} from 'zod'
import type {FrozenWorld, WorldPosition} from '../../world'
import {DB_VERSION} from './constants.ts'

const id = z.string().min(1)
const positive = z.int().positive()
const key = z.object({rx: z.int(), rz: z.int()})
const position = z.object({space: z.literal('world'), x: z.number(), y: z.number(), z: z.number()})
const bounds = z.object({minX: z.number(), minZ: z.number(), maxX: z.number(), maxZ: z.number()})
const kind = z.enum(['road', 'bridge', 'tunnel', 'river'])
const width = z.number().positive()
const endpoint = z.object({nodeId: id, socketId: id})
const node = z.object({
    nodeId: id, anchor: position, bounds, regions: z.array(key),
    sockets: z.array(z.object({id, dir: z.enum(['+x', '-x', '+z', '-z']), width,
        position: z.tuple([z.number(), z.number(), z.number()]), requires: id.optional()})),
    grants: z.array(id).optional(), minor: z.boolean().optional(),
})
const connection = z.object({
    connectionId: id, from: endpoint, to: endpoint, width, kind, clearance: z.number(),
    oneWay: z.boolean().optional(), via: z.array(position).optional(),
})
const boundary = z.object({
    id, formatVersion: positive, revision: positive, regions: z.tuple([key, key]), terrainEdge: z.array(z.number()),
    crossings: z.array(z.object({connectionId: id, offset: z.number(), elevation: z.number(), width, kind})),
})
const region = z.object({
    key, fragments: z.array(z.object({nodeId: id, bounds})), boundaryIds: z.array(id).length(4),
    sections: z.array(z.object({connectionId: id, start: position, end: position})),
})
const recordKind = z.enum(['entity', 'voxel', 'terrain', 'reference', 'geometry', 'anchor', 'death', 'camp', 'simulation'])
const version = z.object({baseRevision: positive})
export const metadataSchema = version.extend({
    worldId: id, seed: z.int(), formatVersion: positive, generatorVersion: id, region, bounds,
    explored: z.boolean(), encoding: id, revision: positive,
    directory: z.array(z.object({generatorVersion: id, id, kind: recordKind, length: positive, checksum: z.int()})),
})
const change = z.discriminatedUnion('op', [
    z.object({op: z.literal('delete'), id}),
    z.object({op: z.literal('put'), record: z.object({id, kind: recordKind, json: id})}),
])
export const headerSchema = z.object({
    format: z.literal(DB_VERSION), worldId: id, seed: z.int(), regionSize: positive, startNodeId: id,
})
export const snapshotSchema = z.object({metadata: metadataSchema, base: z.array(id),
    delta: version.extend({changes: z.array(change)})})
export const worldSchema = z.object({
    plan: headerSchema.omit({format: true}).extend({
        nodes: z.array(node), connections: z.array(connection), boundaries: z.array(boundary), regions: z.array(region),
    }),
    regions: z.array(snapshotSchema),
}) satisfies z.ZodType<FrozenWorld>

export const archiveSchema = z.object({
    format: z.literal(DB_VERSION), worldId: id, commit: positive,
    entries: z.array(z.tuple([id, z.string()])), checksum: z.int(),
})

export const nodeProgressSchema = z.object({nodeId: id, bosses: z.array(id), tasks: z.array(id), unlocks: z.array(id)})
export const progressSchema = z.object({
    nodes: z.array(nodeProgressSchema).optional(),
    clock: z.number().nonnegative(), anchor: position,
    player: z.object({position: position.optional().catch(undefined),
        facing: z.number(), state: z.json(), equipment: z.json(), inventory: z.json()}),
    teleports: z.array(id),
}).transform(data => ({...data, player: {...data.player, position: data.player.position ?? data.anchor}}))
export type WorldProgress = z.infer<typeof progressSchema>
export type SafePosition = (point: WorldPosition) => boolean
