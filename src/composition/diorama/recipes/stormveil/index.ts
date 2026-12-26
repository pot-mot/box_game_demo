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
    MAX_POPULATION_RULES,
    type DioramaBlueprint,
    type DioramaNode,
    type DioramaSizeSpec,
    type PopulationRule,
} from '../../types.ts'
import {
    STORMVEIL_PLAYER_CONFIG,
    STORMVEIL_SIZE_BOUNDS,
    stormveilBossConfig,
    stormveilGuardConfig,
    stormveilKeyGuardConfig,
    stormveilSniperConfig,
} from './constants.ts'
import {createLootRng, rollChestLoot, rollEnemyBonusDrops, rollPickupItem} from '../loot.ts'
export {STORMVEIL_SIZE_BOUNDS} from './constants.ts'

const COMPOSITE_NODE_ID = 'stormveil_castle'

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

/** 从统一 3D 体素城堡布局提取锁钥/单向门推进拓扑图，交由通用 verifyDioramaProgression 校验 */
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
        goalNode: bossNode.id,
        exitNode: exitNode.id,
        nodes: layout.nodes.map(n => n.id),
        edges,
        keySources,
    }
}

/** 求解完整类史东薇尔城统一体素布局（供单测与箱庭游玩 3D 连通路径可视化复用，内部带同参数缓存） */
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
 * 构建完整的类史东薇尔城箱庭蓝图（体素建筑 + 地形 + 水/风物理区域 + 多坡度斜面块 + 可破坏/燃烧物理箱 + 交互物 + 掉落物）：
 * - 支持自定义 (sizeX, sizeY, sizeZ) 并严格执行最小尺寸下限 (64×36×64)；
 * - 全部主路跨高差自动铺设多坡度斜面块或梯子并经真实 3D 体素 BFS 验证 100% 步行可达；
 * - 融合海崖起伏地形、环崖水域浮力场、高空海风风场、可破坏/燃烧物理刚体箱与屋顶掉落物，完整串联全套引擎物理子系统。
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

    const terrainGrid = 36
    const terrainCell = Math.max(2, Math.ceil((Math.max(size.sizeX, size.sizeZ) + 44) / (terrainGrid - 1)))

    const nodes: DioramaNode[] = [
        /* 1. 环崖礁石海床地形（位于城堡崖基下方与外围，衬托立体海崖沙盘层次） */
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
        /* 2. 环城海面水体区域（折射渲染 + 真实浮力物理场，包裹断崖岩脚与后山低地湖岸） */
        {
            nodeId: 'sea_moat_water',
            kind: 'area',
            position: [size.sizeX / 2, -0.3, size.sizeZ / 2],
            yawQuarter: 0,
            allowOverlap: true,
            config: {
                shape: {kind: 'box', width: size.sizeX + 36, height: 2.4, depth: size.sizeZ + 36},
                material: 'water',
                fields: {float: {density: 1.15, drag: 0.55}},
            },
        },
        /* 3. 高空临崖疾风区域（沿高耸城墙与屋顶跑酷带施加风暴微风物理场） */
        {
            nodeId: 'storm_wind_zone',
            kind: 'area',
            position: [size.sizeX / 2, Math.round(size.sizeY * 0.56), size.sizeZ / 2],
            yawQuarter: 0,
            allowOverlap: true,
            config: {
                shape: {kind: 'box', width: Math.round(size.sizeX * 0.65), height: 9, depth: Math.round(size.sizeZ * 0.65)},
                material: 'air',
                fields: {wind: {speed: 5.5, dirX: 1, dirY: 0.12, dirZ: 0.35, drag: 0.25}},
            },
        },
        /* 4. 整座城堡的统一 3D 体素世界（海崖基座 + 紧密拼接哥特建筑群 + 跨区尖拱/通道/屋顶跑酷） */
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
        /* 5. 经真实净空验证的多坡度主坡道（与体素画布 slopeMask 精准咬合，步行无需跳跃） */
        ...layout.slopes.map(slope => ({
            nodeId: slope.id,
            kind: 'slope_block' as const,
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

    const population: PopulationRule[] = []
    const lootRng = createLootRng((seed ^ 0x51a7c3d1) >>> 0)

    /* 6. 角色（玩家出生点置顶，随后为 Boss、钥匙守卫、巡逻兵与高处弩手） */
    const orderedChars = [
        ...layout.characters.filter(c => c.role === 'player'),
        ...layout.characters.filter(c => c.role !== 'player'),
    ]
    for (const ch of orderedChars) {
        const baseConfig = ch.role === 'player'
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
        const config = ch.role === 'player'
            ? baseConfig
            : {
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

    /* 7. 赐福（存档点）与后山出口传送碑 */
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

    /* 8. 单向门、锁钥门与升降闸门 */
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

    /* 9. 梯子（含常规攀爬梯与高位踢落捷径梯）与升降梯 */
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

    /* 10. 分级战利品宝箱、可破坏掩体、物理刚体方块（可破坏/燃烧/重石）与屋顶拾取掉落物 */
    for (const chest of layout.chests) {
        const initialLoot = rollChestLoot(chest.tier, lootRng)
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
    for (const pb of layout.physicsBoxes) {
        population.push({
            id: `rule_pbox_${pb.id}`,
            kind: 'box',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `pbox:${pb.id}`,
            count: 1,
            minSpacing: 0,
            config: physicsBoxConfigOf(pb.kind),
        })
    }
    for (const pk of layout.pickups) {
        const rolled = rollPickupItem(lootRng)
        population.push({
            id: `rule_pickup_${pk.id}`,
            kind: 'item',
            zoneId: COMPOSITE_NODE_ID,
            placement: 'anchor',
            anchorNodeId: COMPOSITE_NODE_ID,
            anchorSlotId: `pickup:${pk.id}`,
            defId: rolled.defId,
            countPerSpawn: rolled.count,
            count: 1,
            minSpacing: 0,
        })
    }

    /* 11. 经表面吸附校验的哥特装饰与室内照明火把/火盆（严格受 MAX_POPULATION_RULES 预算约束） */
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
