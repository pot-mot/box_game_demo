import {CHECKSUM_FACTOR, CHECKSUM_INITIAL, SIMULATION} from '../constants.ts'
import type {WorldPosition} from '../coordinates'
import {compareIds} from '../region/spatial.ts'

export const REGION_STATUS = ['hostile', 'cleared', 'safe', 'contested'] as const
export interface CampAnchor {
    readonly id: string
    readonly position: WorldPosition
    readonly kind: string
    readonly members: readonly string[]
}
export interface DynamicCampRecord {
    readonly id: string
    readonly anchor: CampAnchor
    readonly memberIds: readonly string[]
    readonly createdAt: number
    readonly cleared: boolean
}
export interface RegionSimulationState {
    readonly status: typeof REGION_STATUS[number]
    readonly threats: readonly string[]
    readonly safe: boolean
    readonly explored: boolean
    readonly lastSimulatedAt: number
    readonly offscreenSince?: number
    readonly nextEventAt?: number
    readonly cooldownUntil?: number
    readonly eventSequence: number
    readonly camps: readonly DynamicCampRecord[]
    readonly deadEntityIds: readonly string[]
    readonly anchors: readonly CampAnchor[]
}
export interface SimulationSave {
    readonly clock: number
    readonly seed: number
    readonly regions: readonly {readonly id: string; readonly state: RegionSimulationState}[]
}
export const spawnKey = (world: string, node: string, key: string) => JSON.stringify(['spawn', world, node, key])

const evaluate = (s: RegionSimulationState): RegionSimulationState => {
    const remaining = s.threats.some(id => !s.deadEntityIds.includes(id))
    const status = remaining ? 'hostile' : s.camps.some(c => !c.cleared) ? 'contested' : s.safe ? 'safe' : 'cleared'
    return status === s.status ? s : {...s, status}
}

export const createSimulation = (threats: readonly string[], anchors: readonly CampAnchor[] = []): RegionSimulationState => {
    if (new Set(threats).size !== threats.length || new Set(anchors.map(a => a.id)).size !== anchors.length
        || anchors.some(a => !a.id || !a.members.length || new Set(a.members).size !== a.members.length)) {
        throw new Error('出生键或营地锚点非法')
    }
    return evaluate({status: 'hostile', threats: [...threats].sort(compareIds), anchors: structuredClone(anchors),
        safe: false, explored: false, lastSimulatedAt: 0, eventSequence: 0, camps: [], deadEntityIds: []})
}

export const setSafety = (state: RegionSimulationState, safe: boolean) => evaluate({...state, safe})

const checkTime = (state: RegionSimulationState, time: number) => {
    if (!Number.isFinite(time) || time < state.lastSimulatedAt) throw new RangeError('模拟时钟不可倒退')
}

/** 暴露时撤销未兑现的离屏事件，下一次离屏重新计时。 */
export const setExposure = (state: RegionSimulationState, time: number, exposed: boolean, explored = false) => {
    checkTime(state, time)
    if (exposed) {
        if (state.offscreenSince === undefined && (!explored || state.explored)) return state
        return {...state, explored: state.explored || explored, offscreenSince: undefined,
            nextEventAt: undefined, lastSimulatedAt: time}
    }
    if (!state.explored || state.offscreenSince !== undefined) return state
    return {...state, offscreenSince: time, lastSimulatedAt: time,
        nextEventAt: Math.max(state.cooldownUntil ?? 0, time + SIMULATION.interval)}
}

export const recordDeath = (state: RegionSimulationState, id: string, time: number) => {
    if (state.deadEntityIds.includes(id)) return state
    checkTime(state, time)
    if (!id) throw new Error('死亡记录缺少稳定编号')
    const deadEntityIds = [...state.deadEntityIds, id].sort(compareIds)
    const camps = state.camps.map(c => !c.cleared && c.memberIds.every(m => deadEntityIds.includes(m))
        ? {...c, cleared: true} : c)
    return evaluate({...state, camps, deadEntityIds, lastSimulatedAt: time, cooldownUntil: time + SIMULATION.cooldown,
        nextEventAt: state.offscreenSince === undefined ? undefined : time + SIMULATION.cooldown})
}

const candidate = (seed: number, region: string, sequence: number, length: number) => {
    let hash = CHECKSUM_INITIAL
    for (const c of JSON.stringify([seed, region, sequence])) hash = Math.imul(hash ^ c.charCodeAt(0), CHECKSUM_FACTOR)
    return (hash >>> 0) % length
}

export interface SimulationQuery {
    readonly world: string
    readonly seed: number
    readonly region: string
    readonly time: number
    readonly exposed: boolean
    readonly available: (anchor: CampAnchor) => boolean
    readonly now: () => number
}

/** 单次调用只处理一个区。返回的游标与新成员须作为同一事务提交。 */
export const advanceSimulation = (state: RegionSimulationState, query: SimulationQuery) => {
    const {time, region, seed, world, now} = query
    checkTime(state, time)
    let current = state
    const created: DynamicCampRecord[] = []
    if (query.exposed) current = setExposure(state, time, true)
    const deadline = now() + SIMULATION.milliseconds
    let processed = 0
    while (current.explored && current.offscreenSince !== undefined && current.nextEventAt !== undefined
        && current.nextEventAt <= time && processed < SIMULATION.batch && (!processed || now() < deadline)) {
        const at = current.nextEventAt
        if (at < current.lastSimulatedAt || at <= current.offscreenSince) throw new Error('离屏事件时间非法')
        const sequence = current.eventSequence + 1
        const canSettle = current.status !== 'hostile' && current.camps.filter(c => !c.cleared).length < SIMULATION.maxCamps
        const options = canSettle ? current.anchors.filter(a =>
            !current.camps.some(c => c.anchor.id === a.id)).sort((a, b) => compareIds(a.id, b.id)) : []
        // 每事件至多一次场景查询。候选不可用时等到下一事件再选。
        const anchor = options.length ? options[candidate(seed, region, sequence, options.length)] : undefined
        let camps = current.camps
        if (anchor && query.available(anchor)) {
            const id = JSON.stringify(['camp', world, region, sequence])
            const memberIds = anchor.members.map(key => JSON.stringify([id, key]))
            const camp = {id, anchor, memberIds, createdAt: at, cleared: false}
            created.push(camp)
            camps = [...camps, camp]
        }
        const established = camps !== current.camps
        current = evaluate({...current, camps, lastSimulatedAt: at, eventSequence: sequence,
            cooldownUntil: established ? at + SIMULATION.cooldown : current.cooldownUntil,
            nextEventAt: at + (established ? SIMULATION.cooldown : SIMULATION.interval)})
        processed++
    }
    return {state: current, created, processed, pending: current.nextEventAt !== undefined && current.nextEventAt <= time}
}
