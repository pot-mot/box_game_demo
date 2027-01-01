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
import {writeCastleCurtainWall, writeCliffFoundation, writeEntryApproach, writeExitPortalArch, writeMacroNodeArchitecture} from './module_writers.ts'
import {scatterCastleProps} from './prop_scatter.ts'
import type {
    ExternalPortalSpec,
    MacroCastleNode,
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
    MacroTransitKind,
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

/** 装饰件数量预算上限（已内置到各个独立区块建筑世界，不占箱庭规则预算） */
const MAX_COMPOSITE_PROPS_FLOOR = 120
const MAX_COMPOSITE_PROPS_CAP = 360

let lastBuild: CompositeBuildCacheEntry | undefined

const cacheKeyOf = (seed: number, sizeX: number, sizeY: number, sizeZ: number): string =>
    `${seed}|${sizeX}|${sizeY}|${sizeZ}`

const findStandNear = (canvas: VoxelCanvas, center: Vec3Tuple, offsets: ReadonlyArray<readonly [number, number]>): Vec3Tuple => {
    for (const [dx, dz] of offsets) {
        const x = center[0] + dx
        const z = center[2] + dz
        if (canvas.isWalkableStand(x, center[1], z)) return [x, center[1], z]
    }
    canvas.ensureWalkablePad(center[0], center[1], center[2], 1, 'dark_stone')
    return center
}

/** 检查门框 [±2, 0..3] 是否与既有斜面块或起止衔接台冲突 */
const canBuildDoorFrame = (canvas: VoxelCanvas, pos: Vec3Tuple, spanAxis: 'x' | 'z'): boolean => {
    const cx = Math.floor(pos[0])
    const cy = Math.floor(pos[1])
    const cz = Math.floor(pos[2])
    const minX = spanAxis === 'x' ? cx - 2 : cx
    const maxX = spanAxis === 'x' ? cx + 2 : cx
    const minZ = spanAxis === 'z' ? cz - 2 : cz
    const maxZ = spanAxis === 'z' ? cz + 2 : cz
    for (const slope of canvas.slopes) {
        const [bx, by, bz] = slope.boxMin
        const run = slope.size * slope.runRatio
        const sx0 = bx - 1
        const sx1 = bx + (slope.axis === 'x' ? run : slope.width)
        const sz0 = bz - 1
        const sz1 = bz + (slope.axis === 'z' ? run : slope.width)
        const sy0 = by
        const sy1 = by + slope.size + 3
        if (maxX >= sx0 && minX <= sx1 && maxZ >= sz0 && minZ <= sz1 && cy + 3 >= sy0 && cy <= sy1) {
            return false
        }
    }
    return true
}

/** 按切片矩形判定世界坐标归属的流程节点 ID */
const resolveOwnerNodeId = (nodes: readonly MacroCastleNode[], pos: Vec3Tuple, fallbackId: string): string => {
    const x = pos[0]
    const z = pos[2]
    for (const node of nodes) {
        if (x >= node.sliceX0 && x < node.sliceX0 + node.sliceSizeX && z >= node.sliceZ0 && z < node.sliceZ0 + node.sliceSizeZ) {
            return node.id
        }
    }
    return fallbackId
}

/**
 * 统一 3D 体素画布构建完整类史东薇尔城：
 * 动态非规整节点拼接 + 前置交通规划（走廊/斜面/梯子/升降梯）+ 双轨真实体素连通性校验 + 终态表面装饰吸附。
 */
export const buildStormveilComposite = (config: BuildingConfig): {readonly canvas: VoxelCanvas; readonly layout: StormveilCompositeLayout} => {
    const fullSizeX = config.compositeBounds?.sizeX ?? config.sizeX
    const fullSizeY = config.compositeBounds?.sizeY ?? config.sizeY
    const fullSizeZ = config.compositeBounds?.sizeZ ?? config.sizeZ
    const sizeX = Math.max(64, Math.min(176, Math.floor(fullSizeX)))
    const sizeY = Math.max(36, Math.min(80, Math.floor(fullSizeY)))
    const sizeZ = Math.max(64, Math.min(176, Math.floor(fullSizeZ)))
    const seed = config.seed
    const key = cacheKeyOf(seed, sizeX, sizeY, sizeZ)
    if (lastBuild !== undefined && lastBuild.key === key) {
        return {canvas: lastBuild.canvas, layout: lastBuild.layout}
    }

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

    /* ── 1. 写入有机多阶海崖基座 + 连续外城墙/转角尖塔 + 旋转复合建筑群 ── */
    const cliffHeights = writeCliffFoundation(canvas, graph, seed)
    writeCastleCurtainWall(canvas, graph, cliffHeights, seed)
    for (const node of graph.nodes) {
        writeMacroNodeArchitecture(canvas, node, seed, rawProps)
    }

    /* ── 2. 写入正门外前庭出生台地与后山崖底观景出口拱门 ── */
    const entryNode = nodeById.get(graph.entryNodeId)!
    const bossNode = nodeById.get(graph.bossNodeId)!
    const exitNode = nodeById.get(graph.exitNodeId)!
    const approach = writeEntryApproach(canvas, entryNode, graph.entryEdge)
    const exitPortal = writeExitPortalArch(canvas, exitNode, graph)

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

    /* ── 3. 先保护出生点与各节点枢纽不被斜面/梯井/电梯井覆盖，再按宏格边修建通道 ── */
    canvas.protectLanding(approach.spawnPos[0], approach.spawnPos[1], approach.spawnPos[2], 1)
    for (const node of graph.nodes) {
        canvas.protectLanding(node.hub[0], node.hub[1], node.hub[2], 1)
    }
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
        const preferredTransit = edge.transit === 'parkour_gap' ? undefined : edge.transit
        const result = buildAndVerifyWalkConnection(
            canvas,
            edge.id,
            fromNode.hub,
            toNode.hub,
            mat,
            preferKickLadder,
            maxRunRatio,
            width,
            preferredTransit,
            {
                edgeId: edge.id,
                fromNodeId: edge.fromId,
                toNodeId: edge.toId,
                ownerNodeId: edge.fromId,
            },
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

        /* 单向门 / 锁钥门一律修筑门框隔断，杜绝空地立门可绕过 */
        if (edge.kind === 'one_way') {
            const doorStand = fromNode.floorY === toNode.floorY
                ? result.midDoorPos
                : findStandNear(canvas, fromNode.hub, [
                    [Math.sign(toNode.hub[0] - fromNode.hub[0]) * 3, Math.sign(toNode.hub[2] - fromNode.hub[2]) * 3],
                    [2, 0], [-2, 0], [0, 2], [0, -2],
                ])
            if (canBuildDoorFrame(canvas, doorStand, result.spanAxis)) {
                buildDoorFrame(canvas, doorStand, result.spanAxis, 'dark_stone')
            }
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
                ownerNodeId: resolveOwnerNodeId(graph.nodes, doorStand, edge.fromId),
            })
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
            if (canBuildDoorFrame(canvas, doorStand, result.spanAxis)) {
                buildDoorFrame(canvas, doorStand, result.spanAxis, 'gilded_stone')
            }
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
                ownerNodeId: resolveOwnerNodeId(graph.nodes, doorStand, edge.fromId),
            })
            rawProps.push(
                {kind: 'brazier', material: 'wrought_iron', position: [doorStand[0] + (result.spanAxis === 'x' ? 2 : 1), doorStand[1], doorStand[2] + (result.spanAxis === 'z' ? 2 : 1)], yawQuarter: 0},
            )
        }
    }

    /* ── 4. 验证出生点 → 入口节点与全局精确 3D 体素 BFS ── */
    const spawnToEntry = findVoxelPath(canvas, approach.spawnPos, entryNode.hub, 'walk')
    if (spawnToEntry === undefined) {
        const res = buildAndVerifyWalkConnection(
            canvas, 'spawn_entry', approach.spawnPos, entryNode.hub, 'dark_stone',
            false, 3, undefined, 'corridor', {ownerNodeId: entryNode.id},
        )
        repairedEdges++
        if (res.path !== undefined) {
            verifiedPaths.unshift({id: 'spawn_entry', fromNodeId: 'spawn', toNodeId: entryNode.id, category: 'main', track: 'walk', points: res.path})
        }
    } else {
        verifiedPaths.unshift({id: 'spawn_entry', fromNodeId: 'spawn', toNodeId: entryNode.id, category: 'main', track: 'walk', points: spawnToEntry})
    }

    let reachField = computeWalkReachability(canvas, approach.spawnPos)
    for (let repairPass = 0; repairPass < 5; repairPass++) {
        const unreachable = graph.nodes.filter(n => !reachField.isReachable(n.hub))
        if (unreachable.length === 0) break
        for (const node of unreachable) {
            // 修复不得跨锁门私开旁路（exit 只能从可达的 boss 连接；锁门目标须等待锁门起点可达后再修）
            const lockedEdge = graph.edges.find(e => e.kind === 'locked' && e.toId === node.id)
            const lockedFrom = lockedEdge !== undefined ? nodeById.get(lockedEdge.fromId) : undefined
            const neighbor = (lockedEdge !== undefined
                ? (lockedFrom !== undefined && reachField.isReachable(lockedFrom.hub) ? lockedFrom : undefined)
                : graph.edges
                    .filter(e => e.kind !== 'parkour' && e.kind !== 'locked' && (e.fromId === node.id || e.toId === node.id))
                    .map(e => nodeById.get(e.fromId === node.id ? e.toId : e.fromId))
                    .find((n): n is typeof node => n !== undefined && reachField.isReachable(n.hub)))
                ?? (lockedEdge !== undefined
                    ? undefined
                    : node.id === exitNode.id
                        ? (reachField.isReachable(bossNode.hub) ? bossNode : undefined)
                        : graph.nodes
                            .filter(n => reachField.isReachable(n.hub) && n.id !== exitNode.id)
                            .sort((a, b) =>
                                (Math.abs(a.hub[0] - node.hub[0]) + Math.abs(a.hub[2] - node.hub[2])) -
                                (Math.abs(b.hub[0] - node.hub[0]) + Math.abs(b.hub[2] - node.hub[2])),
                            )[0])
            if (neighbor === undefined) continue
            const fixed = buildAndVerifyWalkConnection(
                canvas, `global_repair_${repairPass}_${node.id}`, neighbor.hub, node.hub, 'dark_stone',
                false, 3, undefined, undefined, {ownerNodeId: neighbor.id},
            )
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

    // 补固可能被后续走廊或修路 clearBox 误挖的衔接台与节点枢纽底板
    for (const slope of canvas.slopes) {
        if (!canvas.isWalkableStand(slope.lowStand[0], slope.lowStand[1], slope.lowStand[2])) {
            canvas.ensureWalkablePad(slope.lowStand[0], slope.lowStand[1], slope.lowStand[2], 0, 'dark_stone', true)
        }
        if (!canvas.isWalkableStand(slope.highStand[0], slope.highStand[1], slope.highStand[2])) {
            canvas.ensureWalkablePad(slope.highStand[0], slope.highStand[1], slope.highStand[2], 0, 'dark_stone', true)
        }
    }
    for (const ladder of canvas.ladders) {
        if (!canvas.isWalkableStand(ladder.bottomStand[0], ladder.bottomStand[1], ladder.bottomStand[2])) {
            canvas.ensureWalkablePad(ladder.bottomStand[0], ladder.bottomStand[1], ladder.bottomStand[2], 0, 'dark_stone', true)
        }
        if (!canvas.isWalkableStand(ladder.topStand[0], ladder.topStand[1], ladder.topStand[2])) {
            canvas.ensureWalkablePad(ladder.topStand[0], ladder.topStand[1], ladder.topStand[2], 0, 'dark_stone', true)
        }
    }
    for (const elev of canvas.elevators) {
        if (!canvas.isWalkableStand(elev.bottomStand[0], elev.bottomStand[1], elev.bottomStand[2])) {
            canvas.ensureWalkablePad(elev.bottomStand[0], elev.bottomStand[1], elev.bottomStand[2], 0, 'dark_stone', true)
        }
        if (!canvas.isWalkableStand(elev.topStand[0], elev.topStand[1], elev.topStand[2])) {
            canvas.ensureWalkablePad(elev.topStand[0], elev.topStand[1], elev.topStand[2], 0, 'dark_stone', true)
        }
    }
    for (const node of graph.nodes) {
        if (!canvas.isWalkableStand(node.hub[0], node.hub[1], node.hub[2])) {
            canvas.ensureWalkablePad(node.hub[0], node.hub[1], node.hub[2], 0, 'dark_stone', true)
        }
    }
    reachField = computeWalkReachability(canvas, approach.spawnPos)

    const bossFullPath = reachField.pathTo(bossNode.hub)
    const exitFromBoss = computeWalkReachability(canvas, bossNode.hub).pathTo(exitNode.hub)
    const walkReachableCount = graph.nodes.filter(n => reachField.isReachable(n.hub)).length

    /* ── 5. 室内照明与视线引导灯具补充 ── */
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
        sightlineProps.push(
            {kind: 'wall_torch', material: 'wrought_iron', position: [x0 + 1, torchY, z0 + 3], yawQuarter: 1},
            {kind: 'wall_torch', material: 'wrought_iron', position: [x0 + w - 2, torchY, z0 + d - 4], yawQuarter: 3},
            {kind: 'wall_torch', material: 'wrought_iron', position: [cx - 3, torchY, z0 + 1], yawQuarter: 0},
            {kind: 'wall_torch', material: 'wrought_iron', position: [cx + 3, torchY, z0 + d - 2], yawQuarter: 2},
        )
    }

    /* ── 6. 投放开箱即玩实体并显式记录 ownerNodeId ── */
    characters.push({
        id: 'stormveil_player',
        role: 'player',
        position: approach.spawnPos,
        dir: graph.entryEdge === '-z' ? '+z' : graph.entryEdge === '-x' ? '+x' : '-x',
        ownerNodeId: entryNode.id,
    })
    bonfires.push({
        id: 'bonfire_entry',
        name: '史东薇尔正门赐福',
        position: approach.bonfirePos,
        ownerNodeId: entryNode.id,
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
            ownerNodeId: node.id,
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
        ownerNodeId: bossNode.id,
    })
    chests.push({
        id: `chest_boss_${bossNode.id}`,
        tier: 'boss',
        position: findStandNear(canvas, bossNode.hub, [[4, 3], [-4, 3], [3, -3]]),
        dir: '-z',
        ownerNodeId: bossNode.id,
    })

    const exitStand = findStandNear(canvas, exitNode.hub, [[0, 2], [2, 0], [0, 0]])
    teleports.push({
        id: 'teleport_rear_lake',
        name: '城堡后山·通往湖区',
        position: exitStand,
        ownerNodeId: exitNode.id,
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
                ownerNodeId: node.id,
            })
        } else if (!graph.bonfireNodeIds.includes(node.id)) {
            characters.push({
                id: `guard_${node.id}`,
                role: node.role === 'dark_wing' ? 'ambush' : 'guard',
                position: findStandNear(canvas, node.hub, [[2, -2], [-2, 2], [0, 0]]),
                dir: '-z',
                ownerNodeId: node.id,
            })
        }

        if (node.roofHub !== undefined && (node.role === 'rampart' || node.role === 'rooftop_ward' || node.role === 'courtyard') && rng() < 0.65) {
            characters.push({
                id: `sniper_${node.id}`,
                role: 'sniper',
                position: findStandNear(canvas, node.roofHub, [[2, 0], [0, 2], [0, 0]]),
                dir: '-z',
                ownerNodeId: node.id,
            })
        }

        if (node.role === 'dark_wing' || node.role === 'bell_tower' || (node.role === 'rooftop_ward' && rng() < 0.65)) {
            const chestAnchor = node.role === 'rooftop_ward' && node.roofHub !== undefined ? node.roofHub : node.hub
            chests.push({
                id: `chest_${node.id}`,
                tier: node.role === 'dark_wing' ? 'vault' : node.role === 'bell_tower' ? 'tower' : 'rooftop',
                position: findStandNear(canvas, chestAnchor, [[-3, 2], [3, -2], [2, 2]]),
                dir: '+z',
                ownerNodeId: node.id,
            })
        }

        if (node.role === 'courtyard' || node.role === 'rooftop_ward') {
            breakables.push({
                id: `crate_${node.id}`,
                position: findStandNear(canvas, node.hub, [[3, 1], [-3, -1]]),
                ownerNodeId: node.id,
            })
        }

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
                ownerNodeId: node.id,
            })
        }

        if (pickupSeq < 10 && node.roofHub !== undefined && (node.role === 'rooftop_ward' || node.role === 'cliff_walkway' || node.role === 'bell_tower')) {
            pickups.push({
                id: `pickup_${node.id}_${pickupSeq++}`,
                defId: 'consumable_flask',
                count: 1,
                position: findStandNear(canvas, node.roofHub, [[3, 2], [-3, -2], [0, 3]]),
                ownerNodeId: node.id,
            })
        } else if (pickupSeq < 10 && (node.role === 'courtyard' || node.role === 'rampart' || node.role === 'gatehouse' || node.role === 'undercroft_exit')) {
            pickups.push({
                id: `pickup_${node.id}_${pickupSeq++}`,
                defId: 'consumable_flask',
                count: 1,
                position: findStandNear(canvas, node.hub, [[2, 3], [-3, 1], [3, -2]]),
                ownerNodeId: node.id,
            })
        }
    }

    /* ── 7. 程序化装饰散布 + 终态严格表面吸附 ── */
    const maxProps = Math.min(MAX_COMPOSITE_PROPS_CAP, Math.max(MAX_COMPOSITE_PROPS_FLOOR, graph.nodes.length * 20))
    const reservedPoints: Vec3Tuple[] = [
        approach.spawnPos,
        ...graph.nodes.map(n => n.hub),
        ...graph.nodes.flatMap(n => (n.roofHub !== undefined ? [n.roofHub] : [])),
        ...canvas.slopes.flatMap(s => [s.lowStand, s.highStand]),
        ...canvas.ladders.flatMap(l => [l.bottomStand, l.topStand]),
        ...canvas.elevators.flatMap(e => [e.bottomStand, e.topStand, e.lowSwitchPos, e.highSwitchPos]),
        ...doors.map(d => d.position),
        ...chests.map(c => c.position),
        ...characters.map(c => c.position),
        ...bonfires.map(b => b.position),
        ...teleports.map(t => t.position),
        ...physicsBoxes.map(b => b.position),
    ]
    const existingProps = [...sightlineProps, ...rawProps]
    const scatterBudget = Math.max(0, maxProps - existingProps.length)
    const scatteredProps = scatterBudget > 0
        ? scatterCastleProps(canvas, graph.nodes, reservedPoints, seed, scatterBudget, existingProps.map(p => p.position))
        : []
    const snappedProps = snapPropsToSurfaces(canvas, [...existingProps, ...scatteredProps], maxProps)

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

    // 跨节点边生成的斜面 / 梯子 / 升降梯按真实落位坐标校准归属节点
    const slopes = canvas.slopes.map(s => ({
        ...s,
        ownerNodeId: resolveOwnerNodeId(
            graph.nodes,
            [Math.floor((s.lowStand[0] + s.highStand[0]) / 2), s.lowStand[1], Math.floor((s.lowStand[2] + s.highStand[2]) / 2)],
            s.ownerNodeId ?? entryNode.id,
        ),
    }))
    const ladders = canvas.ladders.map(l => ({
        ...l,
        ownerNodeId: resolveOwnerNodeId(graph.nodes, [l.x, l.bottomY, l.z], l.ownerNodeId ?? entryNode.id),
    }))
    const elevators = canvas.elevators.map(e => ({
        ...e,
        ownerNodeId: resolveOwnerNodeId(graph.nodes, [e.x, e.bottomY, e.z], e.ownerNodeId ?? entryNode.id),
    }))

    const layout: StormveilCompositeLayout = {
        sizeX,
        sizeY,
        sizeZ,
        seed,
        nodes: graph.nodes,
        edges: graph.edges,
        slopes,
        ladders,
        elevators,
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

/** 写入独立流程区块的局部体素切片（复用完整城堡构建缓存） */
export const writeStormveilSegment = (config: BuildingConfig, writer: BlockWriter): void => {
    const bounds = config.compositeBounds
    if (bounds === undefined) {
        writeStormveilComposite(config, writer)
        return
    }
    const {canvas} = buildStormveilComposite(config)
    canvas.flushRegionToWriter(writer, bounds.offsetX, bounds.offsetZ, config.sizeX, config.sizeZ)
}

/** 提取落入指定流程区块切片内的静态装饰件（坐标已平移到切片局部） */
export const getStormveilSegmentProps = (config: BuildingConfig): readonly PlacedPropSpec[] => {
    const bounds = config.compositeBounds
    if (bounds === undefined) return []
    const {layout} = buildStormveilComposite(config)
    const x0 = bounds.offsetX
    const z0 = bounds.offsetZ
    const x1 = x0 + config.sizeX
    const z1 = z0 + config.sizeZ
    const result: PlacedPropSpec[] = []
    for (const prop of layout.props) {
        const [px, py, pz] = prop.position
        if (px >= x0 && px < x1 && pz >= z0 && pz < z1) {
            result.push({
                ...prop,
                position: [px - x0, py, pz - z0],
            })
        }
    }
    return result
}
