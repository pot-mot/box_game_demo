import {describe, it, expect, beforeAll} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../../physics/world.ts'
import {createOwnershipStore} from '../../../../types/ownership_store.ts'
import {setupBuildingGenerator} from '../../../../entity/building_generator/world.ts'
import {setupInteractables} from '../../../../entity/interactable/index.ts'
import {setupSlopeBlocks} from '../../../../entity/slope_block/physics/world.ts'
import {setupDioramas} from '../../world.ts'
import {hasErrors, validateBlueprint} from '../../blueprint.ts'
import {canMaterialize, solveDioramaPlan} from '../../plan.ts'
import {createDioramaBlueprint} from '../index.ts'
import {
    STORMVEIL_PROTOTYPE_SEED,
    STORMVEIL_SIZE_BOUNDS,
    buildStormveilTopologyGraph,
    createStormveilBlueprint,
    getStormveilVerifiedPaths,
    solveStormveilCompositeLayout,
    verifyStormveilReachability,
} from './index.ts'

describe('类史东薇尔城箱庭生成器', () => {
    beforeAll(async () => {
        await RAPIER.init()
    })

    it('默认原型尺寸与最小 / 最大 / 超小钳位尺寸均零错误且双轨连通可达', () => {
        const cases = [
            {label: 'below_min_clamped', size: {sizeX: 20, sizeY: 10, sizeZ: 20}, expectSize: STORMVEIL_SIZE_BOUNDS.min},
            {label: 'min', size: STORMVEIL_SIZE_BOUNDS.min, expectSize: STORMVEIL_SIZE_BOUNDS.min},
            {label: 'default', size: STORMVEIL_SIZE_BOUNDS.defaultSize, expectSize: STORMVEIL_SIZE_BOUNDS.defaultSize},
            {label: 'grand', size: {sizeX: 160, sizeY: 72, sizeZ: 160}, expectSize: {sizeX: 160, sizeY: 72, sizeZ: 160}},
            {label: 'max', size: STORMVEIL_SIZE_BOUNDS.max, expectSize: STORMVEIL_SIZE_BOUNDS.max},
        ]
        for (const item of cases) {
            const bp = createDioramaBlueprint('stormveil', STORMVEIL_PROTOTYPE_SEED, item.size)
            expect(bp).toBeDefined()
            expect(bp!.size).toEqual(item.expectSize)
            const validation = validateBlueprint(bp!)
            expect(hasErrors(validation), `${item.label} validation: ${JSON.stringify(validation)}`).toBe(false)
            const plan = solveDioramaPlan(bp!)
            expect(canMaterialize(plan), `${item.label} plan: ${JSON.stringify(plan.diagnostics)}`).toBe(true)
            expect(plan.diagnostics.filter(d => d.severity === 'error')).toEqual([])

            const layout = solveStormveilCompositeLayout(STORMVEIL_PROTOTYPE_SEED, bp!.size!)
            expect(layout.connectivity.bossWalkReachable).toBe(true)
            expect(layout.connectivity.exitWalkReachable).toBe(true)
            expect(layout.connectivity.walkReachableCount).toBe(layout.connectivity.totalNodes)

            const reach = verifyStormveilReachability(buildStormveilTopologyGraph(layout))
            expect(reach.ok).toBe(true)
            expect(reach.bossReachable).toBe(true)
            expect(reach.exitReachable).toBe(true)

            const paths = getStormveilVerifiedPaths(STORMVEIL_PROTOTYPE_SEED, bp!.size!)
            expect(paths.length).toBeGreaterThan(0)
        }
    })

    it('多组随机种子均生成无 3D 重叠冲突且带完整玩法闭环的城堡', () => {
        for (const seed of [1, 7, 19, 42, 73, 128, 314, 512, 999, 1337, 8888, 20260501]) {
            const bp = createStormveilBlueprint(seed, STORMVEIL_SIZE_BOUNDS.defaultSize)
            const plan = solveDioramaPlan(bp)
            expect(plan.diagnostics.filter(d => d.severity === 'error')).toEqual([])
            /* 开箱即玩：含玩家出生点、多处赐福、单向门、锁钥门、踢落梯、宝箱与 Boss 掉落密道钥匙 */
            const player = bp.population.find(r => r.kind === 'character' && r.config.isPlayer)
            expect(player).toBeDefined()
            const boss = bp.population.find(r => r.kind === 'character' && r.config.drops?.some(d => d.defId === 'key_stormveil_undercroft'))
            expect(boss).toBeDefined()
            const oneWay = bp.population.find(r => r.kind === 'interactable' && (r.config.kind === 'push_door_single' || r.config.kind === 'push_door_double') && r.config.oneWaySide !== undefined)
            expect(oneWay).toBeDefined()
            const lockedUndercroft = bp.population.find(r => r.kind === 'interactable' && (r.config.kind === 'push_door_single' || r.config.kind === 'push_door_double') && r.config.requiredKeyId === 'key_stormveil_undercroft')
            expect(lockedUndercroft).toBeDefined()
            const kickLadder = bp.population.find(r => r.kind === 'interactable' && r.config.kind === 'ladder' && r.config.initiallyDeployed === false)
            expect(kickLadder).toBeDefined()
            const lootChests = bp.population.filter(r => r.kind === 'interactable' && r.config.kind === 'chest' && (r.config.initialLoot?.length ?? 0) > 0)
            expect(lootChests.length).toBeGreaterThanOrEqual(2)
            /* 对外世界接驳口（正门入口 + 后山崖底通往湖区出口） */
            expect(bp.externalPortals?.some(p => p.id === 'entry_front' && p.role === 'entry')).toBe(true)
            expect(bp.externalPortals?.some(p => p.id === 'exit_rear_lower' && p.role === 'exit_lower' && p.targetHint === 'lake_basin')).toBe(true)
        }
    })

    it('经公开端口完整物化统一建筑世界、45° 斜面块、交互物与归属索引并可级联删除', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        const ownership = createOwnershipStore()
        const building = setupBuildingGenerator(scene, shared)
        const interactable = setupInteractables(scene, shared)
        const slopeBlock = setupSlopeBlocks(scene, shared)
        const dioramas = setupDioramas(scene, {building, ownership, interactable, slopeBlock})

        const bp = createStormveilBlueprint(STORMVEIL_PROTOTYPE_SEED, STORMVEIL_SIZE_BOUNDS.min)
        const entity = dioramas.add(bp, 0, 0, 0)
        expect(entity.diagnostics.filter(d => d.severity === 'error')).toEqual([])
        /* 统一 3D 体素画布刷写为单个分块建筑世界，斜坡经独立 slope_block 实体无缝咬合 */
        expect(building.getAll().length).toBe(1)
        expect(interactable.getAll().length).toBeGreaterThanOrEqual(6)
        expect(slopeBlock.getAll().length).toBeGreaterThanOrEqual(1)

        /* 级联删除后全部子实体清零 */
        dioramas.removeCascade(entity.id)
        expect(building.getAll().length).toBe(0)
        expect(interactable.getAll().length).toBe(0)
        expect(slopeBlock.getAll().length).toBe(0)
    })
})
