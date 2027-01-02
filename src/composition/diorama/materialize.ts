import type {DioramaOwner, OwnedRef} from '../../types/ownership_store.ts'
import type {BuildingStructureSpec} from '../../entity/building_generator/types/index.ts'
import type {DioramaDiagnostic, DioramaPorts} from './types.ts'
import {rotateXZ, type DioramaPlan, type PlannedConnection, type PlannedNode, type Vec3} from './plan.ts'
import type {PopulationSpawn} from './population.ts'

export interface MaterializeResult {
    readonly refs: readonly OwnedRef[]
    readonly diagnostics: readonly DioramaDiagnostic[]
}

const warning = (code: string, message: string, nodeId?: string): DioramaDiagnostic => ({
    severity: 'warning',
    code,
    message,
    ...(nodeId === undefined ? {} : {nodeId}),
})

const localOf = (world: Vec3, host: PlannedNode): Vec3 => {
    const [x, z] = rotateXZ(world.x - host.origin.x, world.z - host.origin.z, (4 - host.yawQuarter) % 4)
    return {x, y: world.y - host.origin.y, z}
}

const dirQuarterOf = (dx: number, dz: number): number | undefined => {
    if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) return undefined
    if (Math.abs(dx) >= Math.abs(dz) && Math.abs(dz) < 1e-6) return dx >= 0 ? 0 : 2
    if (Math.abs(dz) > Math.abs(dx) && Math.abs(dx) < 1e-6) return dz >= 0 ? 1 : 3
    return undefined
}

/** 将规划好的箱庭连接解析为宿主建筑的局部结构规格 */
export const resolveConnectionSpec = (
    connection: PlannedConnection,
    hostPlan: PlannedNode,
): {readonly spec: BuildingStructureSpec} | {readonly warning: DioramaDiagnostic} => {
    const from = localOf({x: connection.from.position[0], y: connection.from.position[1], z: connection.from.position[2]}, hostPlan)
    const to = localOf({x: connection.to.position[0], y: connection.to.position[1], z: connection.to.position[2]}, hostPlan)
    if (connection.node.connectionKind === 'corridor') {
        return {
            spec: {
                kind: 'corridor',
                x0: from.x,
                z0: from.z,
                x1: to.x,
                z1: to.z,
                y: from.y,
                width: connection.node.width ?? 2,
                material: connection.node.material,
                railing: connection.node.railing,
            },
        }
    }
    if (connection.node.connectionKind === 'flying_buttress') {
        const dirQuarter = dirQuarterOf(to.x - from.x, to.z - from.z)
        if (dirQuarter === undefined) {
            return {warning: warning('materialize.buttressAxis', '飞扶壁端点在对角线上，已跳过', connection.node.nodeId)}
        }
        const span = Math.max(3, Math.round(Math.hypot(to.x - from.x, to.z - from.z)) + 1)
        const rise = Math.max(0, Math.round(to.y - from.y))
        return {
            spec: {
                kind: 'flying_buttress',
                ox: from.x,
                oy: from.y,
                oz: from.z,
                dirQuarter,
                span,
                rise,
                width: connection.node.width ?? 2,
                material: connection.node.material,
                trimMaterial: 'slate',
            },
        }
    }
    const dirQuarter = dirQuarterOf(to.x - from.x, to.z - from.z)
    if (dirQuarter === undefined) {
        return {warning: warning('materialize.stairsAxis', '楼梯端点在对角线上，已跳过', connection.node.nodeId)}
    }
    return {
        spec: {
            kind: 'stairs',
            ox: from.x,
            oy: from.y,
            oz: from.z,
            dirQuarter,
            steps: Math.max(2, Math.round(to.y - from.y)),
            width: connection.node.width ?? 1,
            material: connection.node.material,
        },
    }
}

/** 实例化单个非建筑节点（terrain / area / slope_block）并登记归属 */
export const materializeNonBuildingNode = (
    ports: DioramaPorts,
    planned: PlannedNode,
    ownerOf: (nodeId: string) => DioramaOwner,
): {readonly ref?: OwnedRef; readonly warning?: DioramaDiagnostic} => {
    const {node} = planned
    switch (node.kind) {
        case 'terrain': {
            if (ports.terrain === undefined) {
                return {warning: warning('materialize.terrain', '地形端口不可用，已跳过', node.nodeId)}
            }
            const added = ports.terrain.add(node.config, planned.origin.x, planned.origin.y, planned.origin.z)
            const ref: OwnedRef = {type: 'terrain', runtimeId: added.id}
            ports.ownership.set(ref, ownerOf(node.nodeId))
            return {ref}
        }
        case 'area': {
            if (ports.area === undefined) {
                return {warning: warning('materialize.area', '区域端口不可用，已跳过', node.nodeId)}
            }
            const added = ports.area.add(node.config, planned.origin.x, planned.origin.y, planned.origin.z)
            const ref: OwnedRef = {type: 'area', runtimeId: added.id}
            ports.ownership.set(ref, ownerOf(node.nodeId))
            return {ref}
        }
        case 'slope_block': {
            if (ports.slopeBlock === undefined) {
                return {warning: warning('materialize.slopeBlock', '斜面块端口不可用，已跳过', node.nodeId)}
            }
            const halfAngle = (planned.yawQuarter * Math.PI / 2) / 2
            const quat = {x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle)}
            const added = ports.slopeBlock.add(node.config, planned.origin.x, planned.origin.y, planned.origin.z, quat)
            const ref: OwnedRef = {type: 'slope_block', runtimeId: added.id}
            ports.ownership.set(ref, ownerOf(node.ownerZoneId ?? node.nodeId))
            return {ref}
        }
        case 'building':
        case 'group':
        case 'connection':
            return {}
    }
}

/** 实例化单个小物件/角色/装饰生成项并登记归属 */
export const materializePopulationSpawn = (
    ports: DioramaPorts,
    spawn: PopulationSpawn,
    ownerOf: (nodeId: string) => DioramaOwner,
    worldIds: ReadonlyMap<string, number>,
): OwnedRef | undefined => {
    const ruleNode = spawn.ownerNodeId
    switch (spawn.kind) {
        case 'box': {
            if (ports.box === undefined) return undefined
            const added = ports.box.add(spawn.config, spawn.position.x, spawn.position.y, spawn.position.z)
            const ref: OwnedRef = {type: 'box', runtimeId: added.id}
            ports.ownership.set(ref, ownerOf(ruleNode))
            return ref
        }
        case 'interactable': {
            if (ports.interactable === undefined) return undefined
            const added = ports.interactable.add(
                spawn.config, spawn.position.x, spawn.position.y, spawn.position.z, spawn.yawQuarter,
            )
            const ref: OwnedRef = {type: 'interactable', runtimeId: added.id}
            ports.ownership.set(ref, ownerOf(ruleNode))
            return ref
        }
        case 'item': {
            if (ports.item === undefined) return undefined
            const added = ports.item.drop(
                spawn.defId, spawn.count, spawn.position.x, spawn.position.y, spawn.position.z,
            )
            if (added === undefined) return undefined
            const ref: OwnedRef = {type: 'item', runtimeId: added.id}
            ports.ownership.set(ref, ownerOf(ruleNode))
            return ref
        }
        case 'character': {
            if (ports.character === undefined) return undefined
            const added = ports.character.add(
                spawn.config, spawn.position.x, spawn.position.y, spawn.position.z,
            )
            const ref: OwnedRef = {type: 'character', runtimeId: added.id}
            ports.ownership.set(ref, ownerOf(ruleNode))
            return ref
        }
        case 'decor': {
            const hostWorldId = worldIds.get(spawn.hostNodeId)
            if (hostWorldId === undefined) return undefined
            ports.building.placeProp(
                hostWorldId, spawn.propKind, spawn.material,
                spawn.localPosition.x, spawn.localPosition.y, spawn.localPosition.z,
                spawn.yawQuarter,
            )
            return undefined
        }
    }
}

/** 经各实体公开端口创建蓝图结构与小物件，并登记归属 */
export const materializeDiorama = (
    ports: DioramaPorts,
    plan: DioramaPlan,
    dioramaId: string,
    spawns: readonly PopulationSpawn[],
): MaterializeResult => {
    const refs: OwnedRef[] = []
    const diagnostics: DioramaDiagnostic[] = []
    const worldIds = new Map<string, number>()

    const ownerOf = (nodeId: string): DioramaOwner => ({dioramaId, nodeId})

    for (const planned of plan.nodes) {
        const {node} = planned
        if (node.kind === 'building') {
            const world = ports.building.add(node.config, planned.origin.x, planned.origin.y, planned.origin.z, planned.yawQuarter)
            world.owner = ownerOf(node.nodeId)
            const ref: OwnedRef = {type: 'building_generator', runtimeId: world.id}
            ports.ownership.set(ref, ownerOf(node.nodeId))
            worldIds.set(node.nodeId, world.id)
            refs.push(ref)
            continue
        }
        const res = materializeNonBuildingNode(ports, planned, ownerOf)
        if (res.warning !== undefined) diagnostics.push(res.warning)
        if (res.ref !== undefined) refs.push(res.ref)
    }

    /* 连接结构在宿主建筑世界创建后写入 */
    for (const connection of plan.connections) {
        const hostPlan = plan.buildings.get(connection.hostNodeId)
        const hostWorldId = worldIds.get(connection.hostNodeId)
        if (hostPlan === undefined || hostWorldId === undefined) {
            diagnostics.push(warning('materialize.connectionHost', '连接宿主建筑缺失，已跳过', connection.node.nodeId))
            continue
        }
        const resolved = resolveConnectionSpec(connection, hostPlan)
        if ('warning' in resolved) {
            diagnostics.push(resolved.warning)
            continue
        }
        ports.building.stampStructure(hostWorldId, resolved.spec)
    }

    /* 小物件 */
    for (const spawn of spawns) {
        const ref = materializePopulationSpawn(ports, spawn, ownerOf, worldIds)
        if (ref !== undefined) refs.push(ref)
    }

    return {refs, diagnostics}
}
