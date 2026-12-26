import {GENTLE_SLOPE_CHANCE, SLOPE_SEED_SALT, SLOPE_WIDTHS, SLOPE_WIDTH_SEED_SALT} from '../../constants.ts'
import type {BuildingConfig} from '../../validation.ts'
import type {BlockWriter} from '../structures.ts'
import {createRng} from '../rng.ts'
import {
    buildAndVerifyParkourConnection,
    buildAndVerifyWalkConnection,
    buildDoorFrame,
    computeWalkReachability,
    createVoxelCanvas,
    findVoxelPath,
    snapPropsToSurfaces,
    verifyPropAttachment,
    verifySlopeEdges,
    type NavTrack,
    type VoxelCanvas,
    type WalkReachabilityField,
} from '../composite/index.ts'
import {generateStormveilMacroGraph} from './macro_graph.ts'
import {writeCliffFoundation, writeEntryApproach, writeExitPortalArch, writeMacroNodeArchitecture} from './module_writers.ts'
import type {
    ExternalPortalSpec,
    PlacedBonfireSpec,
    PlacedBreakableSpec,
    PlacedCharacterSpec,
    PlacedChestSpec,
    PlacedDoorSpec,
    PlacedPhysicsBoxSpec,
    PlacedPickupItemSpec,
    PlacedPropSpec,
    PlacedTeleportSpec,
    StormveilCompositeLayout,
    Vec3Tuple,
    VerifiedPathSpec,
} from './types.ts'

export type {
    DoorPlacementKind,
    CastleSpawnRole,
    ExternalPortalSpec,
    MacroCastleEdge,
    MacroCastleNode,
    PlacedBonfireSpec,
    PlacedBreakableSpec,
    PlacedCharacterSpec,
    PlacedChestSpec,
    PlacedDoorSpec,
    PlacedElevatorSpec,
    PlacedLadderSpec,
    PlacedPhysicsBoxSpec,
    PlacedPickupItemSpec,
    PlacedPropSpec,
    PlacedSlopeSpec,
    PlacedTeleportSpec,
    SocketDir,
    StormveilCompositeLayout,
    Vec3Tuple,
    VerifiedPathCategory,
    VerifiedPathSpec,
} from './types.ts'
export {
    computeWalkReachability,
    createVoxelCanvas,
    findVoxelPath,
    snapPropsToSurfaces,
    verifyPropAttachment,
    verifySlopeEdges,
    type NavTrack,
    type VoxelCanvas,
    type WalkReachabilityField,
}

interface CompositeBuildCacheEntry {
    readonly key: string
    readonly canvas: VoxelCanvas
    readonly layout: StormveilCompositeLayout
}

/** 装饰件数量预算上限（兼顾大尺寸室内火把/火盆视线引导与箱庭规则护栏） */
const MAX_COMPOSITE_PROPS = 110

let lastBuild: CompositeBuildCacheEntry | undefined

const cacheKeyOf = (config: BuildingConfig): string =>
    `${config.seed}|${config.sizeX}|${config.sizeY}|${config.sizeZ}`

const findStandNear = (canvas: VoxelCanvas, center: Vec3Tuple, offsets: ReadonlyArray<readonly [number, number]>): Vec3Tuple => {
    for (const [dx, dz] of offsets) {
        const x = center[0] + dx
        const z = center[2] + dz
        if (canvas.isWalkableStand(x, center[1], z)) return [x, center[1], z]
    }
    canvas.ensureWalkablePad(center[0], center[1], center[2], 1, 'dark_stone')
    return center
}

/**
 * 统一 3D 体素画布构建完整类史东薇尔城：
 * 动态节点拼接 + 多坡度斜面块与梯井保护 + 双轨真实体素连通性校验 + 终态表面装饰吸附 + 室内照明/视线引导。
 */
export const buildStormveilComposite = (config: BuildingConfig): {readonly canvas: VoxelCanvas; readonly layout: StormveilCompositeLayout} => {
    const key = cacheKeyOf(config)
    if (lastBuild !== undefined && lastBuild.key === key) {
        return {canvas: lastBuild.canvas, layout: lastBuild.layout}
    }

    const sizeX = Math.max(64, Math.min(176, Math.floor(config.sizeX)))
    const sizeY = Math.max(36, Math.min(80, Math.floor(config.sizeY)))
    const sizeZ = Math.max(64, Math.min(176, Math.floor(config.sizeZ)))
    const seed = config.seed
    const widthRng = createRng(seed ^ SLOPE_WIDTH_SEED_SALT)
    const slopeRng = createRng(seed ^ SLOPE_SEED_SALT)
    const rng = createRng(seed ^ 0x77aa3311)

    const canvas = createVoxelCanvas(sizeX, sizeY, sizeZ)
    const graph = generateStormveilMacroGraph(seed, sizeX, sizeY, sizeZ)
    const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
    const rawProps: PlacedPropSpec[] = []
    const doors: PlacedDoorSpec[] = []
    const characters: PlacedCharacterSpec[] = []
    const chests: PlacedChestSpec[] = []
    const bonfires: PlacedBonfireSpec[] = []
    const teleports: PlacedTeleportSpec[] = []
    const breakables: PlacedBreakableSpec[] = []
    const physicsBoxes: PlacedPhysicsBoxSpec[] = []
    const pickups: PlacedPickupItemSpec[] = []
    const verifiedPaths: VerifiedPathSpec[] = []

    /* ── 1. 写入海崖岩基 + 全部紧密咬合宏格节点建筑 ── */
    writeCliffFoundation(canvas, graph, seed)
    for (const node of graph.nodes) {
        writeMacroNodeArchitecture(canvas, node, seed, rawProps)
    }

    /* ── 2. 写入正门外前庭出生台地与后山崖底观景出口拱门 ── */
    const entryNode = nodeById.get(graph.entryNodeId)!
    const bossNode = nodeById.get(graph.bossNodeId)!
    const exitNode = nodeById.get(graph.exitNodeId)!
    const approach = writeEntryApproach(canvas, entryNode, graph.entryEdge)
    const exitPortal = writeExitPortalArch(canvas, exitNode, graph)

    /* 正门前庭两侧夹道火盆（第一眼视线引导玩家迈向正门尖拱） */
    const [sx, sy, sz] = approach.spawnPos
    if (graph.entryEdge === '-z') {
        rawProps.push(
            {kind: 'brazier', material: 'wrought_iron', position: [sx - 2, sy, sz + 2], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [sx + 2, sy, sz + 2], yawQuarter: 0},
        )
    } else {
        const toward = graph.entryEdge === '-x' ? 2 : -2
        rawProps.push(
            {kind: 'brazier', material: 'wrought_iron', position: [sx + toward, sy, sz - 2], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [sx + toward, sy, sz + 2], yawQuarter: 0},
        )
    }

    /* ── 3. 按宏格边修建真实 3D 通道并逐条实测 ── */
    let repairedEdges = 0
    for (const edge of graph.edges) {
        const fromNode = nodeById.get(edge.fromId)
        const toNode = nodeById.get(edge.toId)
        if (fromNode === undefined || toNode === undefined) continue

        if (edge.kind === 'parkour') {
            if (fromNode.roofHub === undefined || toNode.roofHub === undefined) continue
            const pPath = buildAndVerifyParkourConnection(canvas, fromNode.roofHub, toNode.roofHub)
            if (pPath !== undefined) {
                verifiedPaths.push({
                    id: edge.id,
                    fromNodeId: edge.fromId,
                    toNodeId: edge.toId,
                    category: 'parkour',
                    track: 'parkour',
                    points: pPath,
                })
            }
            continue
        }

        const preferKickLadder = edge.kind === 'kick_ladder'
        const mat = edge.kind === 'locked' ? 'gilded_stone' : 'dark_stone'
        const maxRunRatio = slopeRng() >= 1 - GENTLE_SLOPE_CHANCE ? 3 : 2
        const width = SLOPE_WIDTHS[Math.floor(widthRng() * SLOPE_WIDTHS.length)]
        const result = buildAndVerifyWalkConnection(
            canvas, edge.id, fromNode.hub, toNode.hub, mat, preferKickLadder, maxRunRatio, width,
        )
        if (result.repaired) repairedEdges++

        if (result.path !== undefined) {
            const category = edge.kind === 'locked'
                ? 'key_lock'
                : edge.kind === 'one_way' || edge.kind === 'kick_ladder'
                    ? 'shortcut'
                    : 'main'
            verifiedPaths.push({
                id: edge.id,
                fromNodeId: edge.fromId,
                toNodeId: edge.toId,
                category,
                track: 'walk',
                points: result.path,
            })
        }

        /* 放置单向门 / 锁钥门、石质门框与门侧引导火把 */
        if (edge.kind === 'one_way') {
            const doorStand = fromNode.floorY === toNode.floorY
                ? result.midDoorPos
                : findStandNear(canvas, fromNode.hub, [
                    [Math.sign(toNode.hub[0] - fromNode.hub[0]) * 3, Math.sign(toNode.hub[2] - fromNode.hub[2]) * 3],
                    [2, 0], [-2, 0], [0, 2], [0, -2],
                ])
            if (fromNode.floorY === toNode.floorY) buildDoorFrame(canvas, doorStand, result.spanAxis, 'dark_stone')
            const oneWaySide: '+z' | '-z' = result.doorFromDir === '+x' || result.doorFromDir === '-x' ? '+z' : '-z'
            doors.push({
                id: `door_${edge.id}`,
                kind: 'one_way',
                position: doorStand,
                spanAxis: result.spanAxis,
                dir: result.doorFromDir,
                yawQuarter: result.spanAxis === 'z' ? 1 : 0,
                width: 2.8,
                height: 2.8,
                oneWaySide,
            })
            /* 门框旁壁挂火把，远距离提示存在单向捷径门 */
            rawProps.push({
                kind: 'wall_torch',
                material: 'wrought_iron',
                position: [
                    doorStand[0] + (result.spanAxis === 'x' ? 2 : 0),
                    doorStand[1] + 2,
                    doorStand[2] + (result.spanAxis === 'z' ? 2 : 0),
                ],
                yawQuarter: 0,
            })
        } else if (edge.kind === 'locked' && edge.requiredKeyId !== undefined) {
            const doorStand = fromNode.floorY === toNode.floorY
                ? result.midDoorPos
                : findStandNear(canvas, fromNode.hub, [
                    [Math.sign(toNode.hub[0] - fromNode.hub[0]) * 3, Math.sign(toNode.hub[2] - fromNode.hub[2]) * 3],
                    [2, 0], [-2, 0], [0, 2], [0, -2],
                ])
            if (fromNode.floorY === toNode.floorY) buildDoorFrame(canvas, doorStand, result.spanAxis, 'gilded_stone')
            doors.push({
                id: `door_${edge.id}`,
                kind: 'locked',
                position: doorStand,
                spanAxis: result.spanAxis,
                dir: result.doorFromDir,
                yawQuarter: result.spanAxis === 'z' ? 1 : 0,
                width: 2.8,
                height: 2.8,
                requiredKeyId: edge.requiredKeyId,
            })
            rawProps.push(
                {kind: 'brazier', material: 'wrought_iron', position: [doorStand[0] + (result.spanAxis === 'x' ? 2 : 1), doorStand[1], doorStand[2] + (result.spanAxis === 'z' ? 2 : 1)], yawQuarter: 0},
            )
        }
    }

    if (!canvas.ladders.some(l => !l.initiallyDeployed)) {
        const roofHost = graph.nodes.find(n => n.roofY !== undefined && n.id !== entryNode.id && n.id !== bossNode.id && n.id !== exitNode.id)
        if (roofHost !== undefined && roofHost.roofY !== undefined) {
            canvas.placeLadder(
                `${roofHost.id}_shortcut_kick_ladder`,
                roofHost.x0 + roofHost.sizeX - 3,
                roofHost.z0 + Math.floor(roofHost.sizeZ / 2),
                roofHost.floorY,
                roofHost.roofY,
                '-x',
                false,
            )
        }
    }

    /* ── 4. 验证出生点 → 入口节点与全局精确 3D 体素 BFS 确保 100% 节点步行可达 ── */
    const spawnToEntry = findVoxelPath(canvas, approach.spawnPos, entryNode.hub, 'walk')
    if (spawnToEntry === undefined) {
        const res = buildAndVerifyWalkConnection(canvas, 'spawn_entry', approach.spawnPos, entryNode.hub, 'dark_stone')
        repairedEdges++
        if (res.path !== undefined) {
            verifiedPaths.unshift({id: 'spawn_entry', fromNodeId: 'spawn', toNodeId: entryNode.id, category: 'main', track: 'walk', points: res.path})
        }
    } else {
        verifiedPaths.unshift({id: 'spawn_entry', fromNodeId: 'spawn', toNodeId: entryNode.id, category: 'main', track: 'walk', points: spawnToEntry})
    }

    let reachField = computeWalkReachability(canvas, approach.spawnPos)
    for (let repairPass = 0; repairPass < 3; repairPass++) {
        const unreachable = graph.nodes.filter(n => !reachField.isReachable(n.hub))
        if (unreachable.length === 0) break
        for (const node of unreachable) {
            const neighbor = graph.edges
                .filter(e => e.kind !== 'parkour' && (e.fromId === node.id || e.toId === node.id))
                .map(e => nodeById.get(e.fromId === node.id ? e.toId : e.fromId))
                .find((n): n is typeof node => n !== undefined && reachField.isReachable(n.hub))
                ?? graph.nodes
                    .filter(n => reachField.isReachable(n.hub))
                    .sort((a, b) =>
                        (Math.abs(a.hub[0] - node.hub[0]) + Math.abs(a.hub[2] - node.hub[2])) -
                        (Math.abs(b.hub[0] - node.hub[0]) + Math.abs(b.hub[2] - node.hub[2])),
                    )[0]
            if (neighbor === undefined) continue
            const fixed = buildAndVerifyWalkConnection(canvas, `global_repair_${repairPass}_${node.id}`, neighbor.hub, node.hub, 'dark_stone')
            repairedEdges++
            if (fixed.path !== undefined) {
                verifiedPaths.push({
                    id: `global_repair_${repairPass}_${node.id}`,
                    fromNodeId: neighbor.id,
                    toNodeId: node.id,
                    category: 'main',
                    track: 'walk',
                    points: fixed.path,
                })
            }
        }
        reachField = computeWalkReachability(canvas, approach.spawnPos)
    }

    const bossFullPath = reachField.pathTo(bossNode.hub)
    const exitFromBoss = computeWalkReachability(canvas, bossNode.hub).pathTo(exitNode.hub)
    const walkReachableCount = graph.nodes.filter(n => reachField.isReachable(n.hub)).length

    /* ── 5. 室内照明与视线引导灯具补充（斜坡入口火盆 + 室内四壁挂火把，确保所有房间明亮且有行进导引） ── */
    const sightlineProps: PlacedPropSpec[] = []
    for (const slope of canvas.slopes) {
        const perpX = slope.axis === 'z' ? 2 : 0
        const perpZ = slope.axis === 'x' ? 2 : 0
        sightlineProps.push(
            {kind: 'brazier', material: 'wrought_iron', position: [slope.lowStand[0] + perpX, slope.lowStand[1], slope.lowStand[2] + perpZ], yawQuarter: 0},
            {kind: 'brazier', material: 'wrought_iron', position: [slope.highStand[0] - perpX, slope.highStand[1], slope.highStand[2] - perpZ], yawQuarter: 0},
        )
    }
    for (const node of graph.nodes) {
        const {x0, z0, sizeX: w, sizeZ: d, floorY} = node
        const cx = x0 + Math.floor(w / 2)
        const torchY = floorY + 2
        /* 每座建筑内墙四角补充壁挂火把，彻底消除室内过暗问题（终态由 snapPropsToSurfaces 严格贴墙校验） */
        sightlineProps.push(
            {kind: 'wall_torch', material: 'wrought_iron', position: [x0 + 1, torchY, z0 + 3], yawQuarter: 1},
            {kind: 'wall_torch', material: 'wrought_iron', position: [x0 + w - 2, torchY, z0 + d - 4], yawQuarter: 3},
            {kind: 'wall_torch', material: 'wrought_iron', position: [cx - 3, torchY, z0 + 1], yawQuarter: 0},
            {kind: 'wall_torch', material: 'wrought_iron', position: [cx + 3, torchY, z0 + d - 2], yawQuarter: 2},
        )
    }

    /* ── 6. 在真实验证过的可站立点上投放开箱即玩实体（角色 / 赐福 / 宝箱 / 物理箱体 / 拾取掉落物） ── */
    characters.push({
        id: 'stormveil_player',
        role: 'player',
        position: approach.spawnPos,
        dir: graph.entryEdge === '-z' ? '+z' : graph.entryEdge === '-x' ? '+x' : '-x',
    })
    bonfires.push({
        id: 'bonfire_entry',
        name: '史东薇尔正门赐福',
        position: approach.bonfirePos,
    })

    graph.bonfireNodeIds.forEach((nid, idx) => {
        if (nid === entryNode.id) return
        const node = nodeById.get(nid)
        if (node === undefined) return
        const pos = findStandNear(canvas, node.hub, [[2, 0], [-2, 0], [0, 2], [0, -2]])
        bonfires.push({
            id: `bonfire_${nid}`,
            name: idx === 1 ? '中城枢纽赐福' : '高塔前庭赐福',
            position: pos,
        })
    })

    const keyByHolder = new Map<string, string>()
    for (const kp of graph.keyPlacements) {
        if (kp.holderNodeId !== bossNode.id) keyByHolder.set(kp.holderNodeId, kp.keyId)
    }

    characters.push({
        id: `boss_${bossNode.id}`,
        role: 'boss',
        position: findStandNear(canvas, bossNode.hub, [[0, 2], [2, 0], [0, 0]]),
        dir: '-z',
        keyDropId: 'key_stormveil_undercroft',
    })
    chests.push({
        id: `chest_boss_${bossNode.id}`,
        tier: 'boss',
        position: findStandNear(canvas, bossNode.hub, [[4, 3], [-4, 3], [3, -3]]),
        dir: '-z',
    })

    const exitStand = findStandNear(canvas, exitNode.hub, [[0, 2], [2, 0], [0, 0]])
    teleports.push({
        id: 'teleport_rear_lake',
        name: '城堡后山·通往湖区',
        position: exitStand,
    })

    let physicsBoxSeq = 0
    let pickupSeq = 0
    for (const node of graph.nodes) {
        if (node.id === entryNode.id || node.id === bossNode.id || node.id === exitNode.id) continue
        const keyDrop = keyByHolder.get(node.id)
        if (keyDrop !== undefined) {
            characters.push({
                id: `key_guard_${node.id}`,
                role: 'key_guard',
                position: findStandNear(canvas, node.hub, [[2, 2], [-2, 2], [0, 0]]),
                dir: '-z',
                keyDropId: keyDrop,
            })
        } else if (!graph.bonfireNodeIds.includes(node.id)) {
            characters.push({
                id: `guard_${node.id}`,
                role: node.role === 'dark_wing' ? 'ambush' : 'guard',
                position: findStandNear(canvas, node.hub, [[2, -2], [-2, 2], [0, 0]]),
                dir: '-z',
            })
        }

        if (node.roofHub !== undefined && (node.role === 'rampart' || node.role === 'rooftop_ward' || node.role === 'courtyard') && rng() < 0.65) {
            characters.push({
                id: `sniper_${node.id}`,
                role: 'sniper',
                position: findStandNear(canvas, node.roofHub, [[2, 0], [0, 2], [0, 0]]),
                dir: '-z',
            })
        }

        if (node.role === 'dark_wing' || node.role === 'bell_tower' || (node.role === 'rooftop_ward' && rng() < 0.65)) {
            const chestAnchor = node.role === 'rooftop_ward' && node.roofHub !== undefined ? node.roofHub : node.hub
            chests.push({
                id: `chest_${node.id}`,
                tier: node.role === 'dark_wing' ? 'vault' : node.role === 'bell_tower' ? 'tower' : 'rooftop',
                position: findStandNear(canvas, chestAnchor, [[-3, 2], [3, -2], [2, 2]]),
                dir: '+z',
            })
        }

        if (node.role === 'courtyard' || node.role === 'rooftop_ward') {
            breakables.push({
                id: `crate_${node.id}`,
                position: findStandNear(canvas, node.hub, [[3, 1], [-3, -1]]),
            })
        }

        /* 融合普通物理方块（可破坏碎裂箱 / 燃烧火油桶 / 可推动重石箱），增强物理交互感 */
        if (physicsBoxSeq < 10 && (node.role === 'courtyard' || node.role === 'rampart' || node.role === 'rooftop_ward' || node.role === 'dark_wing')) {
            const boxKind: PlacedPhysicsBoxSpec['kind'] = node.role === 'courtyard'
                ? 'burning_barrel'
                : node.role === 'rampart'
                    ? 'heavy_block'
                    : 'crate_destructible'
            physicsBoxes.push({
                id: `pbox_${node.id}_${physicsBoxSeq++}`,
                kind: boxKind,
                position: findStandNear(canvas, node.hub, [[-3, -2], [3, -3], [-2, 3]]),
            })
        }

        /* 屋顶跑酷终点、临崖栈道、钟塔与庭院/城墙/地牢节点投放闪光掉落物（具体物品由配方按种子随机抽取） */
        if (pickupSeq < 10 && node.roofHub !== undefined && (node.role === 'rooftop_ward' || node.role === 'cliff_walkway' || node.role === 'bell_tower')) {
            pickups.push({
                id: `pickup_${node.id}_${pickupSeq++}`,
                defId: 'consumable_flask',
                count: 1,
                position: findStandNear(canvas, node.roofHub, [[3, 2], [-3, -2], [0, 3]]),
            })
        } else if (pickupSeq < 10 && (node.role === 'courtyard' || node.role === 'rampart' || node.role === 'gatehouse' || node.role === 'undercroft_exit')) {
            pickups.push({
                id: `pickup_${node.id}_${pickupSeq++}`,
                defId: 'consumable_flask',
                count: 1,
                position: findStandNear(canvas, node.hub, [[2, 3], [-3, 1], [3, -2]]),
            })
        }
    }

    /* ── 7. 终态装饰件严格表面吸附（先优先保留视线引导火盆/火把，再吸收建筑主题装饰，彻底杜绝浮空） ── */
    const snappedProps = snapPropsToSurfaces(canvas, [...sightlineProps, ...rawProps], MAX_COMPOSITE_PROPS)

    const externalPortals: ExternalPortalSpec[] = [
        {
            id: 'entry_front',
            role: 'entry',
            position: approach.portalPos,
            dir: graph.entryEdge,
            width: 4,
            targetHint: 'limgrave_approach',
        },
        {
            id: 'exit_rear_lower',
            role: 'exit_lower',
            position: exitPortal.position,
            dir: exitPortal.dir,
            width: 4,
            targetHint: 'lake_basin',
        },
    ]

    const layout: StormveilCompositeLayout = {
        sizeX,
        sizeY,
        sizeZ,
        seed,
        nodes: graph.nodes,
        edges: graph.edges,
        slopes: canvas.slopes,
        ladders: canvas.ladders,
        elevators: canvas.elevators,
        doors,
        props: snappedProps,
        characters,
        chests,
        bonfires,
        teleports,
        breakables,
        physicsBoxes,
        pickups,
        externalPortals,
        verifiedPaths,
        connectivity: {
            walkReachableCount,
            totalNodes: graph.nodes.length,
            bossWalkReachable: bossFullPath !== undefined,
            exitWalkReachable: bossFullPath !== undefined && exitFromBoss !== undefined,
            parkourPathsVerified: verifiedPaths.filter(p => p.track === 'parkour').length,
            repairedEdges,
        },
    }

    lastBuild = {key, canvas, layout}
    return {canvas, layout}
}

export const generateStormveilCompositeLayout = (config: BuildingConfig): StormveilCompositeLayout =>
    buildStormveilComposite(config).layout

export const writeStormveilComposite = (config: BuildingConfig, writer: BlockWriter): void => {
    const {canvas} = buildStormveilComposite(config)
    canvas.flushToWriter(writer)
}
