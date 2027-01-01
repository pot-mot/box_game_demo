import {
    generateStormveilCompositeLayout,
    type PlacedPhysicsBoxSpec,
    type StormveilCompositeLayout,
    type VerifiedPathSpec,
} from '../../../../entity/building_generator/types/index.ts'
import {boxPresetConfig} from '../../../../entity/box/presets.ts'
import type {BoxConfig} from '../../../../entity/box/types/index.ts'
import {clampDioramaSize} from '../../blueprint.ts'
import {
    verifyDioramaProgression,
    type DioramaProgressionGraph,
    type ProgressionEdge,
} from '../../progression.ts'
import {
    DIORAMA_BLUEPRINT_VERSION,
    type BuildingNode,
    type DioramaBlueprint,
    type DioramaNode,
    type DioramaSizeSpec,
    type DioramaSlot,
    type PopulationRule,
} from '../../types.ts'
import {
    STORMVEIL_SIZE_BOUNDS,
    stormveilBossConfig,
    stormveilGuardConfig,
    stormveilKeyGuardConfig,
    stormveilSniperConfig,
} from './constants.ts'
import {createLootRng, rollChestLoot, rollEnemyBonusDrops, rollPickupItem} from '../loot.ts'
export {STORMVEIL_SIZE_BOUNDS} from './constants.ts'

const physicsBoxConfigOf = (kind: PlacedPhysicsBoxSpec['kind']): BoxConfig => {
    if (kind === 'burning_barrel') {
        return {
            ...boxPresetConfig('burning', {width: 0.8, height: 0.95, depth: 0.8, mass: 4, friction: 0.75}),
            material: 'aged_wood',
            destructible: {maxHealth: 28, fragmentCount: 6},
        }
    }
    if (kind === 'heavy_block') {
        return {
            ...boxPresetConfig('common', {width: 0.9, height: 0.9, depth: 0.9, mass: 12, friction: 0.85}),
            material: 'dark_stone',
        }
    }
    return {
        ...boxPresetConfig('destructible', {width: 0.85, height: 0.85, depth: 0.85, mass: 3.5, friction: 0.7}),
        material: 'aged_wood',
        destructible: {maxHealth: 24, fragmentCount: 6},
    }
}

/** 从统一 3D 体素城堡布局提取锁钥/单向门推进拓扑图，直接读取 ch.ownerNodeId */
export const buildStormveilProgressionGraph = (layout: StormveilCompositeLayout): DioramaProgressionGraph => {
    const entryNode = layout.nodes.find(n => n.role === 'gatehouse') ?? layout.nodes[0]
    const bossNode = layout.nodes.find(n => n.role === 'boss_citadel') ?? layout.nodes[layout.nodes.length - 1]
    const exitNode = layout.nodes.find(n => n.role === 'undercroft_exit') ?? layout.nodes[layout.nodes.length - 1]

    const edges: ProgressionEdge[] = layout.edges.map(e => ({
        from: e.fromId,
        to: e.toId,
        kind: e.kind === 'locked'
            ? 'key_locked'
            : e.kind === 'one_way'
                ? 'one_way'
                : e.kind === 'kick_ladder'
                    ? 'ladder_kickdown'
                    : 'open',
        ...(e.requiredKeyId !== undefined ? {keyId: e.requiredKeyId} : {}),
    }))

    const keySources: Record<string, string[]> = {}
    for (const ch of layout.characters) {
        if (ch.keyDropId === undefined) continue
        const ownerNodeId = ch.ownerNodeId ?? (ch.role === 'boss' ? bossNode.id : entryNode.id)
        const list = keySources[ownerNodeId]
        if (list === undefined) keySources[ownerNodeId] = [ch.keyDropId]
        else list.push(ch.keyDropId)
    }

    return {
        startNode: entryNode.id,
        goalNode: bossNode.id,
        exitNode: exitNode.id,
        nodes: layout.nodes.map(n => n.id),
        edges,
        keySources,
    }
}

/** 求解完整类史东薇尔城统一体素布局（内部带同参数缓存） */
export const solveStormveilCompositeLayout = (
    seed: number,
    requestedSize?: DioramaSizeSpec,
): StormveilCompositeLayout => {
    const size = clampDioramaSize(requestedSize, STORMVEIL_SIZE_BOUNDS)
    return generateStormveilCompositeLayout({
        recipe: 'stormveil_castle',
        seed,
        sizeX: size.sizeX,
        sizeY: size.sizeY,
        sizeZ: size.sizeZ,
    })
}

/** 取得类史东薇尔城经真实 3D 体素双轨验证通过的全部路径折线 */
export const getStormveilVerifiedPaths = (
    seed: number,
    requestedSize?: DioramaSizeSpec,
): readonly VerifiedPathSpec[] =>
    solveStormveilCompositeLayout(seed, requestedSize).verifiedPaths

/**
 * 构建拆分式类史东薇尔城箱庭蓝图：
 * - 每个流程节点对应一个独立的 `stormveil_segment` 建筑节点与语义化 nodeId；
 * - 斜面通过 `ownerZoneId` 绑定到所属流程节点，梯子/升降梯/门/角色/宝箱/物理箱/掉落物全部归属到对应流程节点；
 * - 装饰与火把由各独立建筑世界内置生成，不再占用 `MAX_POPULATION_RULES` 预算；
 * - 环城水体与高空疾风区域按实际城堡地坪与屋顶包围盒自适应计算。
 */
export const createStormveilBlueprint = (
    seed: number,
    requestedSize?: DioramaSizeSpec,
): DioramaBlueprint => {
    const size = clampDioramaSize(requestedSize, STORMVEIL_SIZE_BOUNDS)
    const layout = solveStormveilCompositeLayout(seed, size)

    if (!layout.connectivity.bossWalkReachable || !layout.connectivity.exitWalkReachable) {
        throw new Error(
            `类史东薇尔城真实 3D 体素连通性校验失败（seed=${seed}, size=${size.sizeX}x${size.sizeY}x${size.sizeZ}, ` +
            `nodes=${layout.connectivity.walkReachableCount}/${layout.connectivity.totalNodes}, ` +
            `boss=${layout.connectivity.bossWalkReachable}, exit=${layout.connectivity.exitWalkReachable}）`,
        )
    }

    const progression = buildStormveilProgressionGraph(layout)
    const reach = verifyDioramaProgression(progression)
    if (!reach.ok) {
        throw new Error(`类史东薇尔城锁钥进度拓扑校验失败：${reach.issues.join('；')}`)
    }

    const entryNode = layout.nodes.find(n => n.role === 'gatehouse') ?? layout.nodes[0]
    const nodeById = new Map(layout.nodes.map(n => [n.id, n]))
    const slotsByNode = new Map<string, DioramaSlot[]>()
    for (const node of layout.nodes) slotsByNode.set(node.id, [])

    const registerSlot = (
        preferredNodeId: string | undefined,
        slotId: string,
        worldPos: readonly [number, number, number],
        dir: DioramaSlot['dir'],
    ): string => {
        const hostId = preferredNodeId !== undefined && nodeById.has(preferredNodeId)
            ? preferredNodeId
            : entryNode.id
        const host = nodeById.get(hostId)!
        slotsByNode.get(hostId)!.push({
            id: slotId,
            position: [worldPos[0] - host.sliceX0, worldPos[1], worldPos[2] - host.sliceZ0],
            dir,
        })
        return hostId
    }

    const population: PopulationRule[] = []
    const lootRng = createLootRng((seed ^ 0x51a7c3d1) >>> 0)

    /* 1. 敌人与守卫（玩家起点仅用于通路验证） */
    for (const ch of layout.characters) {
        if (ch.role === 'player') continue
        const baseConfig = ch.role === 'boss'
            ? stormveilBossConfig()
            : ch.role === 'key_guard'
                ? stormveilKeyGuardConfig(ch.keyDropId ?? 'key_stormveil_tower')
                : ch.role === 'sniper'
                    ? stormveilSniperConfig()
                    : ch.role === 'ambush'
                        ? stormveilGuardConfig('aggressive')
                        : stormveilGuardConfig((seed & 1) === 0 ? 'tactical' : 'aggressive')
        const config = {
            ...baseConfig,
            drops: [
                ...(baseConfig.drops ?? []),
                ...rollEnemyBonusDrops(
                    ch.role === 'boss'
                        ? 'boss'
                        : ch.role === 'key_guard'
                            ? 'key_guard'
                            : ch.role === 'sniper'
                                ? 'sniper'
                                : 'guard',
                    lootRng,
                ),
            ],
        }
        const slotId = `char:${ch.id}`
        const ownerId = registerSlot(ch.ownerNodeId, slotId, [ch.position[0] + 0.5, ch.position[1], ch.position[2] + 0.5], ch.dir)
        population.push({
            id: `rule_char_${ch.id}`,
            kind: 'character',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config,
        })
    }

    /* 2. 赐福（存档点）与出口传送碑 */
    for (const bonfire of layout.bonfires) {
        const slotId = `bonfire:${bonfire.id}`
        const ownerId = registerSlot(bonfire.ownerNodeId, slotId, [bonfire.position[0] + 0.5, bonfire.position[1], bonfire.position[2] + 0.5], '+z')
        population.push({
            id: `rule_bonfire_${bonfire.id}`,
            kind: 'interactable',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config: {
                kind: 'save_point',
                material: 'wrought_iron',
                size: [0.9, 1.3, 0.9],
                channel: '',
                name: bonfire.name,
            },
        })
    }
    for (const tp of layout.teleports) {
        const slotId = `teleport:${tp.id}`
        const ownerId = registerSlot(tp.ownerNodeId, slotId, [tp.position[0] + 0.5, tp.position[1], tp.position[2] + 0.5], '+z')
        population.push({
            id: `rule_tp_${tp.id}`,
            kind: 'interactable',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config: {
                kind: 'teleport',
                material: 'gilded_stone',
                size: [1.0, 1.8, 1.0],
                channel: '',
                name: tp.name,
            },
        })
    }

    /* 3. 单向门、锁钥门与闸门 */
    for (const door of layout.doors) {
        const slotId = `door:${door.id}`
        const ownerId = registerSlot(door.ownerNodeId, slotId, [door.position[0] + 0.5, door.position[1], door.position[2] + 0.5], door.dir)
        if (door.kind === 'one_way') {
            population.push({
                id: `rule_door_${door.id}`,
                kind: 'interactable',
                zoneId: ownerId,
                placement: 'anchor',
                anchorNodeId: ownerId,
                anchorSlotId: slotId,
                count: 1,
                minSpacing: 0,
                config: {
                    kind: 'push_door_double',
                    material: 'aged_wood',
                    size: [door.width, door.height, 0.24],
                    channel: '',
                    hingeQuarter: 0,
                    oneWaySide: door.oneWaySide ?? '+z',
                    lockOpen: true,
                },
            })
        } else if (door.kind === 'locked') {
            population.push({
                id: `rule_door_${door.id}`,
                kind: 'interactable',
                zoneId: ownerId,
                placement: 'anchor',
                anchorNodeId: ownerId,
                anchorSlotId: slotId,
                count: 1,
                minSpacing: 0,
                config: {
                    kind: 'push_door_double',
                    material: 'wrought_iron',
                    size: [door.width, door.height, 0.24],
                    channel: '',
                    hingeQuarter: 0,
                    requiredKeyId: door.requiredKeyId ?? 'key_stormveil_undercroft',
                    consumeKey: false,
                    lockOpen: true,
                },
            })
        } else {
            population.push({
                id: `rule_door_${door.id}`,
                kind: 'interactable',
                zoneId: ownerId,
                placement: 'anchor',
                anchorNodeId: ownerId,
                anchorSlotId: slotId,
                count: 1,
                minSpacing: 0,
                config: {
                    kind: 'gate',
                    material: 'wrought_iron',
                    size: [door.width, door.height, 0.35],
                    channel: door.channel ?? 'stormveil_main_gate',
                    travel: door.height,
                    speed: 1.8,
                    lockOpen: true,
                },
            })
        }
    }

    /* 4. 梯子（保留向梯背墙面靠拢 0.35m 的偏移契约）与升降梯+底/顶开关 */
    for (const ladder of layout.ladders) {
        const climbHeight = Math.max(2, ladder.topY - ladder.bottomY)
        const fx = ladder.facingDir === '+x' ? 1 : ladder.facingDir === '-x' ? -1 : 0
        const fz = ladder.facingDir === '+z' ? 1 : ladder.facingDir === '-z' ? -1 : 0
        const slotId = `ladder:${ladder.id}`
        const ownerId = registerSlot(
            ladder.ownerNodeId,
            slotId,
            [ladder.x + 0.5 - fx * 0.35, ladder.bottomY, ladder.z + 0.5 - fz * 0.35],
            ladder.facingDir,
        )
        population.push({
            id: `rule_ladder_${ladder.id}`,
            kind: 'interactable',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config: {
                kind: 'ladder',
                material: 'aged_wood',
                size: [0.85, climbHeight, 0.22],
                channel: '',
                climbHeight,
                initiallyDeployed: ladder.initiallyDeployed,
            },
        })
    }
    for (const elev of layout.elevators) {
        const slotId = `elevator:${elev.id}`
        const ownerId = registerSlot(elev.ownerNodeId, slotId, [elev.x + 0.5, elev.bottomY, elev.z + 0.5], '+z')
        population.push({
            id: `rule_elev_${elev.id}`,
            kind: 'interactable',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config: {
                kind: 'elevator',
                material: 'wrought_iron',
                size: [2.2, 0.25, 2.2],
                channel: elev.channel,
                travel: Math.max(2, elev.topY - elev.bottomY),
                speed: 2.2,
            },
        })
        for (const [tag, swPos] of [['low', elev.lowSwitchPos], ['high', elev.highSwitchPos]] as const) {
            const swSlotId = `elev_sw:${elev.id}:${tag}`
            const swOwnerId = registerSlot(elev.ownerNodeId, swSlotId, [swPos[0] + 0.5, swPos[1], swPos[2] + 0.5], '+z')
            population.push({
                id: `rule_elev_sw_${elev.id}_${tag}`,
                kind: 'interactable',
                zoneId: swOwnerId,
                placement: 'anchor',
                anchorNodeId: swOwnerId,
                anchorSlotId: swSlotId,
                count: 1,
                minSpacing: 0,
                config: {
                    kind: 'switch',
                    material: 'wrought_iron',
                    size: [0.5, 0.8, 0.5],
                    channel: elev.channel,
                    mode: 'toggle',
                },
            })
        }
    }

    /* 5. 宝箱、可破坏掩体、物理刚体方块与拾取掉落物 */
    for (const chest of layout.chests) {
        const initialLoot = rollChestLoot(chest.tier, lootRng)
        const slotId = `chest:${chest.id}`
        const ownerId = registerSlot(chest.ownerNodeId, slotId, [chest.position[0] + 0.5, chest.position[1], chest.position[2] + 0.5], chest.dir)
        population.push({
            id: `rule_chest_${chest.id}`,
            kind: 'interactable',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config: {
                kind: 'chest',
                material: 'aged_wood',
                size: [1.1, 0.85, 0.75],
                channel: '',
                capacity: 12,
                initialLoot,
            },
        })
    }
    for (const br of layout.breakables) {
        const slotId = `breakable:${br.id}`
        const ownerId = registerSlot(br.ownerNodeId, slotId, [br.position[0] + 0.5, br.position[1], br.position[2] + 0.5], '+z')
        population.push({
            id: `rule_break_${br.id}`,
            kind: 'interactable',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config: {
                kind: 'breakable',
                material: 'aged_wood',
                size: [0.9, 0.9, 0.9],
                channel: '',
                health: 20,
                breakableBy: ['melee', 'roll', 'explosion'],
            },
        })
    }
    for (const pb of layout.physicsBoxes) {
        const slotId = `pbox:${pb.id}`
        const ownerId = registerSlot(pb.ownerNodeId, slotId, [pb.position[0] + 0.5, pb.position[1], pb.position[2] + 0.5], '+z')
        population.push({
            id: `rule_pbox_${pb.id}`,
            kind: 'box',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            count: 1,
            minSpacing: 0,
            config: physicsBoxConfigOf(pb.kind),
        })
    }
    for (const pk of layout.pickups) {
        const rolled = rollPickupItem(lootRng)
        const slotId = `pickup:${pk.id}`
        const ownerId = registerSlot(pk.ownerNodeId, slotId, [pk.position[0] + 0.5, pk.position[1] + 0.35, pk.position[2] + 0.5], '+z')
        population.push({
            id: `rule_pickup_${pk.id}`,
            kind: 'item',
            zoneId: ownerId,
            placement: 'anchor',
            anchorNodeId: ownerId,
            anchorSlotId: slotId,
            defId: rolled.defId,
            countPerSpawn: rolled.count,
            count: 1,
            minSpacing: 0,
        })
    }

    /* 6. 环境区域自适应（海面不淹没地下出口，疾风区仅覆盖屋顶带） */
    const terrainGrid = 36
    const terrainCell = Math.max(2, Math.ceil((Math.max(size.sizeX, size.sizeZ) + 44) / (terrainGrid - 1)))
    const minFloorY = Math.min(...layout.nodes.map(n => n.floorY))
    const waterHeight = 2.4
    const waterTopY = Math.min(0.9, minFloorY - 1.5)
    const waterCenterY = waterTopY - waterHeight / 2

    const roofNodes = layout.nodes.filter(n => n.roofY !== undefined)
    const windMinX = roofNodes.length > 0 ? Math.min(...roofNodes.map(n => n.x0)) : Math.round(size.sizeX * 0.18)
    const windMaxX = roofNodes.length > 0 ? Math.max(...roofNodes.map(n => n.x0 + n.sizeX)) : Math.round(size.sizeX * 0.82)
    const windMinZ = roofNodes.length > 0 ? Math.min(...roofNodes.map(n => n.z0)) : Math.round(size.sizeZ * 0.18)
    const windMaxZ = roofNodes.length > 0 ? Math.max(...roofNodes.map(n => n.z0 + n.sizeZ)) : Math.round(size.sizeZ * 0.82)
    const windBaseY = roofNodes.length > 0 ? Math.max(...roofNodes.map(n => n.roofY!)) + 3 : Math.round(size.sizeY * 0.56)

    const buildingNodes: BuildingNode[] = layout.nodes.map(node => ({
        nodeId: node.id,
        kind: 'building',
        position: [node.sliceX0, 0, node.sliceZ0],
        yawQuarter: 0,
        config: {
            recipe: 'stormveil_segment',
            seed,
            sizeX: node.sliceSizeX,
            sizeY: size.sizeY,
            sizeZ: node.sliceSizeZ,
            compositeBounds: {
                sizeX: size.sizeX,
                sizeY: size.sizeY,
                sizeZ: size.sizeZ,
                offsetX: node.sliceX0,
                offsetZ: node.sliceZ0,
            },
        },
        slots: slotsByNode.get(node.id) ?? [],
    }))

    const nodes: DioramaNode[] = [
        {
            nodeId: 'coastal_terrain',
            kind: 'terrain',
            position: [size.sizeX / 2, 0, size.sizeZ / 2],
            yawQuarter: 0,
            config: {
                gridSize: terrainGrid,
                cellSize: terrainCell,
                minHeight: -3.2,
                maxHeight: 0.8,
                friction: 0.85,
                generatorId: 'fbm',
            },
        },
        {
            nodeId: 'sea_moat_water',
            kind: 'area',
            position: [size.sizeX / 2, waterCenterY, size.sizeZ / 2],
            yawQuarter: 0,
            allowOverlap: true,
            config: {
                shape: {kind: 'box', width: size.sizeX + 36, height: waterHeight, depth: size.sizeZ + 36},
                material: 'water',
                fields: {float: {density: 1.15, drag: 0.55}},
            },
        },
        {
            nodeId: 'storm_wind_zone',
            kind: 'area',
            position: [(windMinX + windMaxX) / 2, windBaseY, (windMinZ + windMaxZ) / 2],
            yawQuarter: 0,
            allowOverlap: true,
            config: {
                shape: {
                    kind: 'box',
                    width: Math.max(12, windMaxX - windMinX),
                    height: 8,
                    depth: Math.max(12, windMaxZ - windMinZ),
                },
                material: 'air',
                fields: {wind: {speed: 5.5, dirX: 1, dirY: 0.12, dirZ: 0.35, drag: 0.25}},
            },
        },
        ...buildingNodes,
        ...layout.slopes.map(slope => ({
            nodeId: `slope_${slope.id}`,
            kind: 'slope_block' as const,
            ownerZoneId: slope.ownerNodeId ?? entryNode.id,
            position: slope.origin,
            yawQuarter: slope.yawQuarter,
            allowOverlap: true,
            config: {
                size: slope.size,
                width: slope.width,
                runRatio: slope.runRatio,
                axis: slope.axis,
                material: slope.material,
            },
        })),
    ]

    return {
        version: DIORAMA_BLUEPRINT_VERSION,
        recipeId: 'stormveil',
        seed,
        size,
        externalPortals: layout.externalPortals,
        nodes,
        population,
    }
}
