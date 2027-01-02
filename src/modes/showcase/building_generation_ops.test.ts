import {beforeAll, describe, it, expect} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {createSharedWorld} from '../../physics/world.ts'
import {setupBuildingGenerator} from '../../entity/building_generator/world.ts'
import {createOwnershipStore} from '../../types/ownership_store.ts'
import {createDioramaBlueprint} from '../../composition/diorama/recipes/index.ts'
import {STORMVEIL_SIZE_BOUNDS} from '../../composition/diorama/recipes/stormveil/constants.ts'
import {deleteOwnedEntities} from '../../composition/diorama/ownership.ts'
import {
    captureBuildingOps,
    estimateStepGeneration,
    formatStepDuration,
    prepareDioramaStepStream,
} from './building_generation_ops.ts'

const CONFIG = {recipe: 'house', seed: 7, sizeX: 8, sizeY: 5, sizeZ: 8}

describe('建筑生成操作捕获', () => {
    it('返回非空的 set / clear 序列且同配置确定', () => {
        const a = captureBuildingOps(CONFIG)
        const b = captureBuildingOps(CONFIG)
        expect(a.length).toBeGreaterThan(0)
        expect(a).toEqual(b)
        expect(a.some(op => op.material !== undefined)).toBe(true)
        expect(a.some(op => op.material === undefined)).toBe(true)
    })

    it('不同种子生成不同操作序列', () => {
        const a = captureBuildingOps(CONFIG)
        const b = captureBuildingOps({...CONFIG, seed: 8})
        expect(a).not.toEqual(b)
    })
})

describe('逐步生成耗时估算', () => {
    it('按每步块数向上取整并除以每秒步数', () => {
        expect(estimateStepGeneration(0, 16, 8)).toEqual({totalSteps: 0, totalSeconds: 0})
        expect(estimateStepGeneration(100, 30, 4)).toEqual({totalSteps: 4, totalSeconds: 1})
        expect(estimateStepGeneration(10, 0, 0)).toEqual({totalSteps: 10, totalSeconds: 10})
    })

    it('超过 60 秒时格式化为分+秒', () => {
        const labels = {seconds: '秒', minutes: '分'}
        expect(formatStepDuration(12.34, labels)).toBe('12.3 秒')
        expect(formatStepDuration(75.5, labels)).toBe('1 分 15.5 秒')
    })
})

describe('箱庭流式逐步生成规划', () => {
    beforeAll(async () => {
        await RAPIER.init()
    })

    it('fortress 与 dungeon 可按批推进完整流且执行后可级联清理', () => {
        for (const recipeId of ['fortress', 'dungeon'] as const) {
            const blueprint = createDioramaBlueprint(recipeId, 42)
            expect(blueprint).toBeDefined()
            const scene = new Scene()
            const shared = createSharedWorld()
            const building = setupBuildingGenerator(scene, shared)
            const ownership = createOwnershipStore()
            const ports = {building, ownership}
            const dioramaId = `test-${recipeId}`
            const plan = prepareDioramaStepStream(blueprint!, ports, dioramaId)
            expect(plan.stream.total).toBeGreaterThan(0)
            expect(plan.bounds).toBeDefined()
            let done = 0
            while (done < plan.stream.total) {
                const step = plan.stream.advance(256)
                expect(step).toBeGreaterThan(0)
                done += step
            }
            expect(done).toBe(plan.stream.total)
            expect(building.getAll().length).toBeGreaterThan(0)
            deleteOwnedEntities(ownership, ports, dioramaId)
            expect(building.getAll().length).toBe(0)
        }
    })

    it('stormveil 最小尺寸可过滤海床包围盒、按批推进完整流并级联清理', () => {
        const minSize = STORMVEIL_SIZE_BOUNDS.min
        const blueprint = createDioramaBlueprint('stormveil', 42, minSize)
        expect(blueprint).toBeDefined()
        const scene = new Scene()
        const shared = createSharedWorld()
        const building = setupBuildingGenerator(scene, shared)
        const ownership = createOwnershipStore()
        const ports = {building, ownership}
        const dioramaId = 'test-stormveil'
        const plan = prepareDioramaStepStream(blueprint!, ports, dioramaId)
        expect(plan.stream.total).toBeGreaterThan(0)
        expect(plan.bounds).toBeDefined()
        expect(plan.bounds!.maxX - plan.bounds!.minX).toBeLessThanOrEqual(minSize.sizeX)
        let done = 0
        while (done < plan.stream.total) {
            const step = plan.stream.advance(1024)
            expect(step).toBeGreaterThan(0)
            done += step
        }
        expect(done).toBe(plan.stream.total)
        expect(building.getAll().length).toBeGreaterThan(0)
        expect(building.getAll().some(w => w.props.length > 0)).toBe(true)
        deleteOwnedEntities(ownership, ports, dioramaId)
        expect(building.getAll().length).toBe(0)
    })
})
