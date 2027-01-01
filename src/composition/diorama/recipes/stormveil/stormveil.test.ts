import {describe, it, expect, beforeAll} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../../physics/world.ts'
import {createPhysicsEnv} from '../../../../physics/env.ts'
import {createVelocitySnapshots} from '../../../../physics/velocity_snapshots.ts'
import {createOwnershipStore} from '../../../../types/ownership_store.ts'
import {setupBuildingGenerator} from '../../../../entity/building_generator/world.ts'
import {setupInteractables} from '../../../../entity/interactable/index.ts'
import {setupSlopeBlocks} from '../../../../entity/slope_block/physics/world.ts'
import {setupTerrain} from '../../../../entity/terrain/common/physics/world.ts'
import {setupAreas} from '../../../../entity/area/physics/world.ts'
import {setupBoxes} from '../../../../entity/box/physics/world.ts'
import {setupFragmentEntities} from '../../../../entity/fragment/common/physics/world.ts'
import {setupItemEntities} from '../../../../entity/item/physics/world.ts'
import {createItemModel} from '../../../../modes/play/inventory_ui/silhouette.ts'
import {collectWorldState} from '../../../../save_load/serialize.ts'
import {parseSaveData} from '../../../../save_load/validation.ts'
import type {EntityInfoSource} from '../../../../entity/common/types/entity_info.ts'
import {setupDioramas} from '../../world.ts'
import {hasErrors, validateBlueprint} from '../../blueprint.ts'
import {canMaterialize, solveDioramaPlan} from '../../plan.ts'
import {verifyDioramaProgression} from '../../progression.ts'
import {createDioramaBlueprint} from '../index.ts'
import {
    STORMVEIL_SIZE_BOUNDS,
    buildStormveilProgressionGraph,
    createStormveilBlueprint,
    getStormveilVerifiedPaths,
    solveStormveilCompositeLayout,
} from './index.ts'

const TEST_SEED = 20260501

describe('类史东薇尔城箱庭生成器', () => {
    beforeAll(async () => {
        await RAPIER.init()
    })

    it('默认原型尺寸与最小 / 最大 / 超小钳位尺寸均零错误且双轨连通可达', () => {
        const cases = [
            {label: 'below_min_clamped', size: {sizeX: 20, sizeY: 10, sizeZ: 20}, expectSize: STORMVEIL_SIZE_BOUNDS.min},
            {label: 'min', size: STORMVEIL_SIZE_BOUNDS.min, expectSize: STORMVEIL_SIZE_BOUNDS.min},
            {label: 'default', size: STORMVEIL_SIZE_BOUNDS.defaultSize, expectSize: STORMVEIL_SIZE_BOUNDS.defaultSize},
            {label: 'max', size: STORMVEIL_SIZE_BOUNDS.max, expectSize: STORMVEIL_SIZE_BOUNDS.max},
        ]
        for (const item of cases) {
            const bp = createDioramaBlueprint('stormveil', TEST_SEED, item.size)
            expect(bp).toBeDefined()
            expect(bp!.size).toEqual(item.expectSize)
            const validation = validateBlueprint(bp!)
            expect(hasErrors(validation), `${item.label} validation: ${JSON.stringify(validation)}`).toBe(false)
            const plan = solveDioramaPlan(bp!)
            expect(canMaterialize(plan), `${item.label} plan: ${JSON.stringify(plan.diagnostics)}`).toBe(true)
            expect(plan.diagnostics.filter(d => d.severity === 'error')).toEqual([])

            const layout = solveStormveilCompositeLayout(TEST_SEED, bp!.size!)
            expect(bp!.nodes.filter(node => node.kind === 'slope_block').map(node => [node.config.runRatio, node.config.width]))
                .toEqual(layout.slopes.map(slope => [slope.runRatio, slope.width]))
            expect(layout.connectivity.bossWalkReachable).toBe(true)
            expect(layout.connectivity.exitWalkReachable).toBe(true)
            expect(layout.connectivity.walkReachableCount).toBe(layout.connectivity.totalNodes)

            const reach = verifyDioramaProgression(buildStormveilProgressionGraph(layout))
            expect(reach.ok).toBe(true)
            expect(reach.goalReachable).toBe(true)
            expect(reach.exitReachable).toBe(true)

            const paths = getStormveilVerifiedPaths(TEST_SEED, bp!.size!)
            expect(paths.length).toBeGreaterThan(0)
        }
    })

    it('经公开端口完整物化地形/区域/建筑/斜面块/物理箱/掉落物/交互物，支持导出标准存档并可级联删除', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        const physicsEnv = createPhysicsEnv()
        const velocitySnapshots = createVelocitySnapshots(shared.eventBus, () => physicsEnv.getAllBodies())
        const ownership = createOwnershipStore()
        const fragments = setupFragmentEntities(scene, shared)
        const terrain = setupTerrain(scene, shared, () => [])
        const area = setupAreas(scene, physicsEnv)
        const box = setupBoxes(scene, shared, {fragmentCtx: fragments, velocitySnapshots, physicsEnv})
        const item = setupItemEntities(scene, shared, createItemModel)
        const building = setupBuildingGenerator(scene, shared)
        const interactable = setupInteractables(scene, shared)
        const slopeBlock = setupSlopeBlocks(scene, shared)
        const dioramas = setupDioramas(scene, {terrain, area, box, item, building, ownership, interactable, slopeBlock})

        const bp = createStormveilBlueprint(TEST_SEED, STORMVEIL_SIZE_BOUNDS.min)
        expect(bp.population.some(rule => rule.kind === 'character' && rule.config.isPlayer)).toBe(false)
        const entity = dioramas.add(bp, 0, 0, 0)
        dioramas.select(entity.id)
        dioramas.setPathsVisible(true)
        expect(dioramas.pathsVisible()).toBe(true)
        const overlay = entity.root.getObjectByName('diorama_verified_paths')
        expect(overlay?.children.length).toBeGreaterThan(0)
        dioramas.setPathsVisible(false)
        expect(overlay?.parent).toBeNull()
        dioramas.setPathsVisible(true)
        dioramas.select(undefined)
        expect(dioramas.pathsVisible()).toBe(false)
        expect(entity.diagnostics.filter(d => d.severity === 'error')).toEqual([])
        expect(terrain.getAll().length).toBe(1)
        expect(area.getAll().length).toBe(2)
        expect(building.getAll().length).toBe(bp.nodes.filter(n => n.kind === 'building').length)
        expect(building.getAll().length).toBeGreaterThanOrEqual(7)
        expect(interactable.getAll().length).toBeGreaterThanOrEqual(6)
        expect(slopeBlock.getAll().length).toBeGreaterThanOrEqual(1)
        expect(box.getAll().length).toBeGreaterThanOrEqual(1)
        /* 斜面绑定到语义化流程节点，且不再使用单一 stormveil_castle 节点 */
        const buildingIds = bp.nodes.filter(n => n.kind === 'building').map(n => n.nodeId)
        expect(buildingIds).not.toContain('stormveil_castle')
        for (const slopeNode of bp.nodes) {
            if (slopeNode.kind === 'slope_block') {
                expect(slopeNode.ownerZoneId).toBeDefined()
                expect(buildingIds).toContain(slopeNode.ownerZoneId)
            }
        }
        /* 验证宏格非均匀切分带来的尺寸多样性 */
        const distinctSizes = new Set(building.getAll().map(w => `${w.config.sizeX}x${w.config.sizeZ}`))
        expect(distinctSizes.size).toBeGreaterThanOrEqual(2)

        /* 导出为标准存档并经 parseSaveData 严格校验，同时写入 edit 与 play 相机信息以供双模式导入 */
        const systems = new Map<string, EntityInfoSource>([
            [terrain.type, terrain],
            [area.type, area],
            [box.type, box],
            [item.type, item],
            [building.type, building],
            [interactable.type, interactable],
            [slopeBlock.type, slopeBlock],
            [dioramas.type, dioramas],
        ])
        const exported = collectWorldState(systems, [terrain], 'edit', {x: 10, y: 20, z: 30}, {x: 0, y: 0, z: 0}, undefined, ownership)
        const parsed = parseSaveData(JSON.parse(JSON.stringify(exported)) as unknown)
        expect(parsed.skipped).toEqual([])
        expect(parsed.data.modeInfo?.edit?.cameraInfo).toBeDefined()
        expect(parsed.data.entities.some(e => e.type === 'diorama')).toBe(true)
        expect(parsed.data.entities.some(e => e.type === 'terrain')).toBe(true)
        expect(parsed.data.entities.some(e => e.type === 'area')).toBe(true)

        /* 级联删除后全部子实体清零 */
        dioramas.removeCascade(entity.id)
        expect(terrain.getAll().length).toBe(0)
        expect(area.getAll().length).toBe(0)
        expect(box.getAll().length).toBe(0)
        expect(item.getAll().length).toBe(0)
        expect(building.getAll().length).toBe(0)
        expect(interactable.getAll().length).toBe(0)
        expect(slopeBlock.getAll().length).toBe(0)
    })
})
