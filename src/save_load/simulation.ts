import {z} from 'zod'
import type {RegionSimulationState, SimulationSave} from '../world'

const id = z.string().min(1)
const time = z.number().nonnegative()
const ids = z.array(id).refine(values => new Set(values).size === values.length)
const anchor = z.object({id, position: z.object({space: z.literal('world'), x: z.number(), y: z.number(), z: z.number()}),
    kind: id, members: ids.refine(values => values.length > 0)})
const camp = z.object({id, anchor, memberIds: ids, createdAt: time, cleared: z.boolean()})
export const simulationSchema = z.object({
    status: z.enum(['hostile', 'cleared', 'safe', 'contested']), threats: ids, safe: z.boolean(), explored: z.boolean(),
    lastSimulatedAt: time, offscreenSince: time.optional(), nextEventAt: time.optional(), cooldownUntil: time.optional(),
    eventSequence: z.int().nonnegative(),
    camps: z.array(camp), deadEntityIds: ids, anchors: z.array(anchor),
}).refine(s => {
    const dead = new Set(s.deadEntityIds)
    const status = s.threats.some(key => !dead.has(key)) ? 'hostile'
        : s.camps.some(c => !c.cleared) ? 'contested' : s.safe ? 'safe' : 'cleared'
    return status === s.status && new Set(s.anchors.map(a => a.id)).size === s.anchors.length
        && new Set(s.camps.map(c => c.anchor.id)).size === s.camps.length
        && s.camps.every(c => c.createdAt <= s.lastSimulatedAt && c.memberIds.length === c.anchor.members.length
            && c.cleared === c.memberIds.every(m => dead.has(m)) && s.anchors.some(a => a.id === c.anchor.id))
        && (s.offscreenSince === undefined ? s.nextEventAt === undefined : s.explored && s.offscreenSince <= s.lastSimulatedAt
            && s.nextEventAt !== undefined && s.nextEventAt > s.lastSimulatedAt)
}) satisfies z.ZodType<RegionSimulationState>

export const simulationSaveSchema = z.object({clock: time, seed: z.int(),
    regions: z.array(z.object({id: z.string().regex(/^-?\d+,-?\d+$/), state: simulationSchema})),
}).refine(s => new Set(s.regions.map(r => r.id)).size === s.regions.length
    && s.regions.every(r => r.state.lastSimulatedAt <= s.clock)) satisfies z.ZodType<SimulationSave>
