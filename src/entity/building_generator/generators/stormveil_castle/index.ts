import type {BuildingConfig} from '../../validation.ts'
import type {BlockWriter} from '../structures.ts'
import {createRng} from '../rng.ts'
import {generateStormveilMacroGraph} from './macro_graph.ts'
import {writeCliffFoundation, writeEntryApproach, writeExitPortalArch, writeMacroNodeArchitecture} from './module_writers.ts'
import {
    buildAndVerifyParkourConnection,
    buildAndVerifyWalkConnection,
    buildDoorFrame,
    computeWalkReachability,
    findVoxelPath,
} from './voxel_nav.ts'
import type {
    ExternalPortalSpec,
    PlacedBonfireSpec,
    PlacedBreakableSpec,
    PlacedCharacterSpec,
    PlacedChestSpec,
    PlacedDoorSpec,
    PlacedPropSpec,
    PlacedTeleportSpec,
    StormveilCompositeLayout,
    Vec3Tuple,
    VerifiedPathSpec,
} from './types.ts'
import {createVoxelCanvas, type VoxelCanvas} from './voxel_canvas.ts'

export type {
    CastleDoorPlacementKind,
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
    PlacedPropSpec,
    PlacedSlopeSpec,
    PlacedTeleportSpec,
    StormveilCompositeLayout,
    Vec3Tuple,
    VerifiedPathCategory,
    VerifiedPathSpec,
} from './types.ts'
export {computeWalkReachability, findVoxelPath, verifySlopeEdges, type NavTrack, type WalkReachabilityField} from './voxel_nav.ts'
export {createVoxelCanvas, type VoxelCanvas} from './voxel_canvas.ts'

interface CompositeBuildCacheEntry {
    readonly key: string
    readonly canvas: VoxelCanvas
    readonly layout: StormveilCompositeLayout
}

/** 控制城堡装饰自由道具总数上限，确保大尺寸箱庭人口规则始终远低于安全护栏 */
const MAX_COMPOSITE_PROPS = 96

/** 最近一次构建缓存（layout 查询与体素写入共用同一次计算，避免重复求解） */
let lastBuild: CompositeBuildCacheEntry | undefined

const cacheKeyOf = (config: BuildingConfig): string =>
    `${config.seed}|${config.sizeX}|${config.sizeY}|${config.sizeZ}`

/** 在节点枢纽附近寻找一个未被斜坡/门占用的真实可站立点 */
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
 * 统一 3D 体素画布构建完整类史东薇尔城（动态节点拼接 + 真实双轨体素寻路校验 + 全局 BFS 二次兜底修路）。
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

    /* ── 3. 按宏格边修建真实 3D 通道（45° slope_block 斜坡 / 踢落梯 / 尖拱平廊 / 屋顶跑酷）并逐条实测 ── */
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
        const result = buildAndVerifyWalkConnection(canvas, edge.id, fromNode.hub, toNode.hub, mat, preferKickLadder)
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

        /* 放置单向门 / 锁钥门并砌筑两侧门框（保证门立于实心地面、开启侧与走廊方向严格一致） */
        if (edge.kind === 'one_way') {
            const doorStand = fromNode.floorY === toNode.floorY
                ? result.midDoorPos
                : findStandNear(canvas, fromNode.hub, [
                    [Math.sign(toNode.hub[0] - fromNode.hub[0]) * 3, Math.sign(toNode.hub[2] - fromNode.hub[2]) * 3],
                    [2, 0], [-2, 0], [0, 2], [0, -2],
                ])
            if (fromNode.floorY === toNode.floorY) buildDoorFrame(canvas, doorStand, result.spanAxis, 'dark_stone')
            /* 与 population.ts + actorLocalSideOf 严格对齐：dir 为 ±x 时 fromNode 在局部 +z，dir 为 ±z 时在局部 -z */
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
        }
    }

    /* 若本粒种子所有空间回环恰好均为同高差而未生成踢落梯，在任意有屋顶的高塔/民居补挂一具屋顶踢落捷径梯 */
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

    /* ── 4. 验证玩家出生点 → 入口节点，并执行全局精确 3D 体素 BFS 确保 100% 节点步行可达 ── */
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
            /* 寻找一个已可达的图邻接节点（若无则取已可达中最近的节点），打通实测步行连接 */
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

    /* ── 5. 在真实验证过的可站立点上投放开箱即玩实体（玩家 / 赐福 / 守卫 / 钥匙骑士 / Boss / 宝箱 / 传送碑） ── */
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
    }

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

    const props = rawProps.length <= MAX_COMPOSITE_PROPS ? rawProps : rawProps.slice(0, MAX_COMPOSITE_PROPS)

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
        props,
        characters,
        chests,
        bonfires,
        teleports,
        breakables,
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
