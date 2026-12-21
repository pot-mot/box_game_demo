import {
    generateStormveilCompositeLayout,
    type StormveilCompositeLayout,
    type VerifiedPathSpec,
} from '../../../../entity/building_generator/types/index.ts'
import {
    DIORAMA_BLUEPRINT_VERSION,
    MAX_POPULATION_RULES,
    type DioramaBlueprint,
    type DioramaNode,
    type DioramaSizeSpec,
    type PopulationRule,
} from '../../types.ts'
import {
    LOOT_BOSS_TREASURE,
    LOOT_ROOFTOP,
    LOOT_TOWER,
    LOOT_VAULT,
    STORMVEIL_PLAYER_CONFIG,
    STORMVEIL_PROTOTYPE_SEED,
    STORMVEIL_SIZE_BOUNDS,
    stormveilBossConfig,
    stormveilGuardConfig,
    stormveilKeyGuardConfig,
    stormveilSniperConfig,
} from './constants.ts'
import {verifyStormveilReachability, type StormveilTopologyGraph, type TopologyEdge} from './verify.ts'

export {STORMVEIL_PROTOTYPE_SEED, STORMVEIL_SIZE_BOUNDS} from './constants.ts'
export {verifyStormveilReachability, type ReachabilityReport, type StormveilTopologyGraph} from './verify.ts'

const COMPOSITE_NODE_ID = 'stormveil_castle'

const clampSize = (size?: DioramaSizeSpec): DioramaSizeSpec => {
    const raw = size ?? STORMVEIL_SIZE_BOUNDS.defaultSize
    const clamp = (v: number, min: number, max: number, def: number): number => {
        const n = Number.isFinite(v) ? Math.round(v) : def
        return Math.max(min, Math.min(max, n))
    }
    return {
        sizeX: clamp(raw.sizeX, STORMVEIL_SIZE_BOUNDS.min.sizeX, STORMVEIL_SIZE_BOUNDS.max.sizeX, STORMVEIL_SIZE_BOUNDS.defaultSize.sizeX),
        sizeY: clamp(raw.sizeY, STORMVEIL_SIZE_BOUNDS.min.sizeY, STORMVEIL_SIZE_BOUNDS.max.sizeY, STORMVEIL_SIZE_BOUNDS.defaultSize.sizeY),
        sizeZ: clamp(raw.sizeZ, STORMVEIL_SIZE_BOUNDS.min.sizeZ, STORMVEIL_SIZE_BOUNDS.max.sizeZ, STORMVEIL_SIZE_BOUNDS.defaultSize.sizeZ),
    }
}

/** 从统一 3D 体素城堡布局提取锁钥/单向门拓扑图，供进度逻辑闭环校验使用 */
export const buildStormveilTopologyGraph = (layout: StormveilCompositeLayout): StormveilTopologyGraph => {
    const entryNode = layout.nodes.find(n => n.role === 'gatehouse') ?? layout.nodes[0]
    const bossNode = layout.nodes.find(n => n.role === 'boss_citadel') ?? layout.nodes[layout.nodes.length - 1]
    const exitNode = layout.nodes.find(n => n.role === 'undercroft_exit') ?? layout.nodes[layout.nodes.length - 1]

    const edges: TopologyEdge[] = layout.edges.map(e => ({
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
        const ownerNode = ch.role === 'boss'
            ? bossNode
            : layout.nodes.find(n =>
                ch.position[0] >= n.x0 && ch.position[0] < n.x0 + n.sizeX &&
                ch.position[2] >= n.z0 && ch.position[2] < n.z0 + n.sizeZ,
            ) ?? entryNode
        const list = keySources[ownerNode.id]
        if (list === undefined) keySources[ownerNode.id] = [ch.keyDropId]
        else list.push(ch.keyDropId)
    }

    return {
        startNode: entryNode.id,
        bossNode: bossNode.id,
        exitNode: exitNode.id,
        nodes: layout.nodes.map(n => n.id),
        edges,
        keySources,
    }
}

/** 求解完整类史东薇尔城统一体素布局（供单测与箱庭游玩 3D 连通路径可视化复用，内部带同参数缓存） */
export const solveStormveilCompositeLayout = (
    seed: number = STORMVEIL_PROTOTYPE_SEED,
    requestedSize?: DioramaSizeSpec,
): StormveilCompositeLayout => {
    const size = clampSize(requestedSize)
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
    seed: number = STORMVEIL_PROTOTYPE_SEED,
    requestedSize?: DioramaSizeSpec,
): readonly VerifiedPathSpec[] =>
    solveStormveilCompositeLayout(seed, requestedSize).verifiedPaths

/**
 * 构建完整的类史东薇尔城箱庭蓝图（统一 3D 体素画布 + 动态节点拼接 + 双轨真实体素连通性自检）：
 * - 支持自定义 (sizeX, sizeY, sizeZ) 并严格执行最小尺寸下限 (64×36×64)；
 * - 全部主路跨高差自动铺设精准 45° slope_block 斜面块或梯子并经真实 3D 体素 BFS 验证 100% 步行可达；
 * - 同步校验锁钥/单向门进度拓扑闭环，保证玩家开箱即玩可从出生点一路推进至 Boss 主殿并开启后山地下出口。
 */
export const createStormveilBlueprint = (
    seed: number = STORMVEIL_PROTOTYPE_SEED,
    requestedSize?: DioramaSizeSpec,
): DioramaBlueprint => {
    const size = clampSize(requestedSize)
    const layout = solveStormveilCompositeLayout(seed, size)

    if (!layout.connectivity.bossWalkReachable || !layout.connectivity.exitWalkReachable) {
        throw new Error(
            `类史东薇尔城真实 3D 体素连通性校验失败（seed=${seed}, size=${size.sizeX}x${size.sizeY}x${size.sizeZ}, ` +
            `nodes=${layout.connectivity.walkReachableCount}/${layout.connectivity.totalNodes}, ` +
            `boss=${layout.connectivity.bossWalkReachable}, exit=${layout.connectivity.exitWalkReachable}）`,
        )
    }

    const topology = buildStormveilTopologyGraph(layout)
    const reach = verifyStormveilReachability(topology)
    if (!reach.ok) {
        throw new Error(`类史东薇尔城锁钥进度拓扑校验失败：${reach.issues.join('；')}`)
    }

    const nodes: DioramaNode[] = [
        /* 1. 整座城堡的统一 3D 体素世界（海崖基座 + 紧密拼接哥特建筑群 + 跨区尖拱/通道/屋顶跑酷） */
        {
            nodeId: COMPOSITE_NODE_ID,
            kind: 'building',
            position: [0, 0, 0],
            yawQuarter: 0,
            config: {
                recipe: 'stormveil_castle',
                seed,
                sizeX: size.sizeX,
                sizeY: size.sizeY,
                sizeZ: size.sizeZ,
            },
        },
        /* 2. 经真实净空验证的 45° 斜面块主坡道（与体素画布 slopeMask 精准咬合，步行无需跳跃） */
        ...layout.slopes.map(slope => ({
            nodeId: slope.id,
            kind: 'slope_block' as const,
            position: slope.origin,
            yawQuarter: slope.yawQuarter,
            allowOverlap: true,
            config: {
                size: slope.size,
                axis: slope.axis,
                material: slope.material,
            },
        })),
    ]

    const population: PopulationRule[] = []

    /* 3. 角色（玩家出生点置顶，随后为 Boss、钥匙守卫、巡逻兵与高处弩手） */
    const orderedChars = [
        ...layout.characters.filter(c => c.role === 'player'),
        ...layout.characters.filter(c => c.role !== 'player'),
    ]
    for (const ch of orderedChars) {
        const config = ch.role === 'player'
            ? STORMVEIL_PLAYER_CONFIG
            : ch.role === 'boss'
                ? stormveilBossConfig()
                : ch.role === 'key_guard'
                    ? stormveilKeyGuardConfig(ch.keyDropId ?? 'key_stormveil_tower')
                    : ch.role === 'sniper'
                        ? stormveilSniperConfig()
                        : ch.role === 'ambush'
                            ? stormveilGuardConfig('aggressive')
                            : stormveilGuardConfig((seed & 1) === 0 ? 'tactical' : 'aggressive')
        population.push({
            id: `rule_char_${ch.id}`,
            kind: 'character',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `char:${ch.id}`,
            count: 1,
            minSpacing: 0,
            config,
        })
    }

    /* 4. 赐福（存档点）与后山出口传送碑 */
    for (const bonfire of layout.bonfires) {
        population.push({
            id: `rule_bonfire_${bonfire.id}`,
            kind: 'interactable',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `bonfire:${bonfire.id}`,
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
        population.push({
            id: `rule_tp_${tp.id}`,
            kind: 'interactable',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `teleport:${tp.id}`,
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

    /* 5. 单向门、锁钥门与升降闸门 */
    for (const door of layout.doors) {
        if (door.kind === 'one_way') {
            population.push({
                id: `rule_door_${door.id}`,
                kind: 'interactable',
                zoneId: COMPOSITE_NODE_ID,
                placement: 'anchor',
                anchorNodeId: COMPOSITE_NODE_ID,
                anchorSlotId: `door:${door.id}`,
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
                zoneId: COMPOSITE_NODE_ID,
                placement: 'anchor',
                anchorNodeId: COMPOSITE_NODE_ID,
                anchorSlotId: `door:${door.id}`,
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
                zoneId: COMPOSITE_NODE_ID,
                placement: 'anchor',
                anchorNodeId: COMPOSITE_NODE_ID,
                anchorSlotId: `door:${door.id}`,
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

    /* 6. 梯子（含常规攀爬梯与高位踢落捷径梯）与升降梯 */
    for (const ladder of layout.ladders) {
        const climbHeight = Math.max(2, ladder.topY - ladder.bottomY)
        population.push({
            id: `rule_ladder_${ladder.id}`,
            kind: 'interactable',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `ladder:${ladder.id}`,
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
        population.push({
            id: `rule_elev_${elev.id}`,
            kind: 'interactable',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `elevator:${elev.id}`,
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
    }

    /* 7. 分级战利品宝箱与可破坏掩体 */
    for (const chest of layout.chests) {
        const initialLoot = chest.tier === 'boss'
            ? LOOT_BOSS_TREASURE
            : chest.tier === 'vault'
                ? LOOT_VAULT
                : chest.tier === 'tower'
                    ? LOOT_TOWER
                    : LOOT_ROOFTOP
        population.push({
            id: `rule_chest_${chest.id}`,
            kind: 'interactable',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `chest:${chest.id}`,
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
        population.push({
            id: `rule_break_${br.id}`,
            kind: 'interactable',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `breakable:${br.id}`,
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

    /* 8. 哥特自由装饰件（严格受 MAX_POPULATION_RULES 预算约束，避免超大城堡超限） */
    const propBudget = Math.max(0, MAX_POPULATION_RULES - population.length)
    const propLimit = Math.min(layout.props.length, propBudget)
    for (let idx = 0; idx < propLimit; idx++) {
        const prop = layout.props[idx]
        population.push({
            id: `rule_prop_${idx}`,
            kind: 'decor',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `prop:${idx}`,
            propKind: prop.kind,
            material: prop.material,
            yawQuarter: prop.yawQuarter,
        })
    }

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
