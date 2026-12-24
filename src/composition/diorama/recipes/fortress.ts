import type {DioramaBlueprint} from '../types.ts'
import {DIORAMA_BLUEPRINT_VERSION} from '../types.ts'
import {createLootRng, rollChestLoot, rollPickupItem} from './loot.ts'

/** 示例箱庭：平坦台地 + 平房 + 主楼 + 廊桥 + 随机战利品与小物件 */
export const createFortressBlueprint = (seed: number): DioramaBlueprint => {
    const lootRng = createLootRng((seed ^ 0x2f6e2b1) >>> 0)
    const groundItems = Array.from({length: 3}, (_, idx) => {
        const rolled = rollPickupItem(lootRng)
        return {
            id: `pickup_${idx}`,
            kind: 'item' as const,
            zoneId: '',
            placement: 'ground' as const,
            count: 1,
            minSpacing: 1.5,
            defId: rolled.defId,
            countPerSpawn: rolled.count,
        }
    })
    return {
    version: DIORAMA_BLUEPRINT_VERSION,
    recipeId: 'fortress',
    seed,
    nodes: [
        {
            kind: 'terrain',
            nodeId: 'ground',
            position: [-12, 0, -12],
            yawQuarter: 0,
            config: {
                gridSize: 24,
                cellSize: 1,
                minHeight: 0,
                maxHeight: 0,
                friction: 0.3,
                generatorId: 'flat',
            },
        },
        {
            kind: 'building',
            nodeId: 'house',
            position: [-10, 0, -4],
            yawQuarter: 0,
            config: {recipe: 'house', seed: seed + 1, sizeX: 8, sizeY: 5, sizeZ: 8},
        },
        {
            kind: 'building',
            nodeId: 'keep',
            position: [2, 0, -5],
            yawQuarter: 0,
            config: {recipe: 'keep', seed: seed + 2, sizeX: 10, sizeY: 10, sizeZ: 10},
        },
        {
            kind: 'connection',
            nodeId: 'walkway',
            position: [0, 0, 0],
            yawQuarter: 0,
            connectionKind: 'corridor',
            fromNodeId: 'house',
            fromSlotId: 'door',
            toNodeId: 'keep',
            toSlotId: 'gate',
            hostNodeId: 'house',
            material: 'wood',
            width: 2,
            railing: true,
        },
    ],
    population: [
        {
            id: 'crates',
            kind: 'box',
            zoneId: '',
            placement: 'ground',
            count: 4,
            minSpacing: 2,
            config: {width: 0.8, height: 0.8, depth: 0.8, mass: 2, friction: 0.4, material: 'wood'},
        },
        {
            id: 'roof_crate',
            kind: 'box',
            zoneId: 'house',
            placement: 'roof',
            count: 1,
            config: {width: 0.8, height: 0.8, depth: 0.8, mass: 2, friction: 0.4, material: 'wood'},
        },
        ...groundItems,
        {
            id: 'supply',
            kind: 'interactable',
            zoneId: '',
            placement: 'ground',
            count: 1,
            minSpacing: 3,
            config: {
                kind: 'chest',
                material: 'wood',
                size: [1, 0.8, 0.7],
                channel: '',
                capacity: 12,
                initialLoot: rollChestLoot('tower', lootRng),
            },
        },
        {
            id: 'gate_lanterns',
            kind: 'decor',
            zoneId: 'keep',
            placement: 'anchor',
            anchorNodeId: 'keep',
            anchorSlotId: 'tower_nw',
            propKind: 'lantern',
            material: 'rusty_iron',
            yawQuarter: 0,
        },
    ],
    }
}
