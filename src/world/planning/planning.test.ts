import {expect, it} from 'vitest'
import {boundaryId, createBoundaryRegistry, planWorld, worldPosition, type Connection, type PlanInput, type WorldNode} from '../index.ts'

const node = (nodeId: string, x: number, z = 10): WorldNode => ({
    nodeId, anchor: worldPosition(x, 0, z),
    bounds: {minX: x - 3, maxX: x + 3, minZ: z - 3, maxZ: z + 3},
    sockets: [{id: 'west', dir: '-x', position: [-3, 0, 0], width: 4}, {id: 'east', dir: '+x', position: [3, 0, 0], width: 4}],
})
const link = (a: string, b: string): Connection => ({
    connectionId: a + b, kind: 'road', from: {nodeId: a, socketId: 'east'}, to: {nodeId: b, socketId: 'west'},
    width: 2, clearance: 3,
})
const input: PlanInput = {
    worldId: 'test', seed: 7, regionSize: 32, heightAt: (x, z, seed) => x - z + seed,
    startNodeId: 'a', nodes: [node('a', 0, 0), node('b', 12), node('c', 78)],
    connections: [link('a', 'b'), link('b', 'c')], emptyRegions: [{rx: -3, rz: 5}],
}

it('四区共享一个节点，同区包含多个节点，允许空区与只含连接的区', () => {
    const plan = planWorld(input)
    expect(plan.nodes[0].regions).toHaveLength(4)
    expect(plan.regions.find(r => r.key.rx === 0 && r.key.rz === 0)?.fragments.map(f => f.nodeId)).toEqual(['a', 'b'])
    expect(plan.regions[0].fragments).toEqual([])
    const middle = plan.regions.find(r => r.key.rx === 1)!
    expect(middle.fragments).toEqual([])
    expect(middle.sections[0].start.x).toBe(32)
    expect(middle.sections[0].end.x).toBe(64)
    expect(planWorld({...input, nodes: [...input.nodes].reverse(), connections: [...input.connections].reverse()})).toEqual(plan)
})

it('数值排序，邻区反向请求复用同一份记录，四区角点跨版本复用', () => {
    const a = {rx: -10, rz: -1}, b = {rx: -9, rz: -1}
    const registry = createBoundaryRegistry(input, [])
    const first = registry.resolve(b, a, [])
    expect(first.regions).toEqual([a, b])
    expect(first.id).toBe(boundaryId('test', b, a))
    expect(registry.resolve(a, b, [])).toBe(first)
    const next = createBoundaryRegistry({...input, heightAt: () => 999}, [first])
    expect(next.resolve(b, a, []).terrainEdge).toEqual(first.terrainEdge)
    expect(next.resolve(b, {...b, rz: 0}, []).terrainEdge[0]).toBe(first.terrainEdge.at(-1))
    expect(() => registry.resolve(a, {...b, rz: 0}, [])).toThrow()
})

it('新配方接入旧出口，冲突或不可步行时拒绝发布', () => {
    const old = planWorld(input)
    const lockedBoundaries = old.boundaries.filter(b => b.crossings.length)
    const changed = {...input, lockedBoundaries, nodes: [...input.nodes.slice(0, 2), node('c', 78, 16)]}
    const plan = planWorld(changed)
    const sections = plan.regions.flatMap(r => r.sections).filter(s => s.connectionId === 'bc')
    expect(sections[1].start).toEqual(sections[0].end)
    expect(sections[1].end.z).toBe(10)
    expect(sections[2].end.z).toBe(16)
    expect(() => planWorld({...changed, connections: [link('a', 'b'), {...link('b', 'c'), width: 3}]})).toThrow('冲突')
    expect(() => planWorld({...input, canTraverse: () => false})).toThrow('不可通行')
    expect(() => planWorld({...input, connections: [{...link('a', 'b'), clearance: 1}]})).toThrow('净空')
    expect(() => planWorld({...input, connections: [{...link('a', 'b'), via: [worldPosition(6, 100, 4)]}]})).toThrow('不可通行')
})

it('宏观连通校验排除河流、单向孤岛和自锁钥匙，允许非主线支路', () => {
    const [a, b, c] = input.nodes
    const locked = {...c, sockets: c.sockets.map(s => ({...s, requires: 'key'}))}
    expect(() => planWorld({...input, nodes: [a, b, {...locked, grants: ['key']}]})).toThrow('往返')
    expect(planWorld({...input, nodes: [a, {...b, grants: ['key']}, locked]}).nodes).toHaveLength(3)
    for (const special of [{kind: 'river'} as const, {oneWay: true}]) {
        const connections = [link('a', 'b'), {...link('b', 'c'), ...special}]
        expect(() => planWorld({...input, connections})).toThrow('往返')
        expect(planWorld({...input, connections, nodes: [a, b, {...c, minor: true}]}).nodes).toHaveLength(3)
    }
})

it('单向支路上的钥匙必须能带回，不能用另一条无法同时进入的支路解锁', () => {
    const center = node('a', 15)
    const left = {...node('b', 4), grants: ['left']}
    const right = {...node('c', 26), grants: ['right']}
    const sockets = [...center.sockets,
        {...center.sockets[0], id: 'returnLeft', requires: 'right'},
        {...center.sockets[1], id: 'returnRight', requires: 'left'}]
    const connections = [
        {...link('b', 'a'), to: {nodeId: 'a', socketId: 'returnLeft'}},
        {...link('c', 'a'), from: {nodeId: 'c', socketId: 'west'}, to: {nodeId: 'a', socketId: 'returnRight'}},
        {...link('a', 'b'), from: {nodeId: 'a', socketId: 'west'}, to: {nodeId: 'b', socketId: 'east'}},
        link('a', 'c'),
    ].map(c => ({...c, oneWay: true}))
    expect(() => planWorld({...input, nodes: [{...center, sockets}, left, right], connections})).toThrow('往返')
    expect(planWorld({...input, nodes: [{...center, sockets}, {...left, grants: ['right']}, {...right, grants: ['left']}], connections}).nodes).toHaveLength(3)
})
