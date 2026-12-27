import {beforeAll, describe, expect, it} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../physics/world.ts'
import {createOwnershipStore} from '../../types/ownership_store.ts'
import {setupBuildingGenerator} from '../../entity/building_generator/world.ts'
import {CLOSE_INTERACTION_REACH} from '../../entity/interactable/constants.ts'
import {setupInteractables} from '../../entity/interactable/index.ts'
import {setupSlopeBlocks} from '../../entity/slope_block/physics/world.ts'
import {setupCharacterEntities} from '../../entity/character/physics/world.ts'
import {setupDioramas} from './world.ts'
import {createStormveilBlueprint, solveStormveilCompositeLayout} from './recipes/stormveil/index.ts'
import {STORMVEIL_SIZE_BOUNDS} from './recipes/stormveil/constants.ts'

const TEST_SEED = 20260501

describe('箱庭梯子朝向与净空回归', () => {
    beforeAll(async () => {
        await RAPIER.init()
    })

    it('史东薇尔物化后每架梯子的局部 +Z 均与 PlacedLadderSpec.facingDir 一致（不再翻转 180° 进墙）', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        const ownership = createOwnershipStore()
        const building = setupBuildingGenerator(scene, shared)
        const interactable = setupInteractables(scene, shared)
        const slopeBlock = setupSlopeBlocks(scene, shared)
        const character = setupCharacterEntities(scene, shared)
        const dioramas = setupDioramas(scene, {building, ownership, interactable, slopeBlock, character})

        const bp = createStormveilBlueprint(TEST_SEED, STORMVEIL_SIZE_BOUNDS.min)
        const layout = solveStormveilCompositeLayout(TEST_SEED, STORMVEIL_SIZE_BOUNDS.min)
        dioramas.add(bp, 0, 0, 0, 0)

        const ladders = interactable.getAll().filter(e => e.config.kind === 'ladder')
        expect(ladders.length).toBeGreaterThan(0)
        expect(ladders.length).toBe(layout.ladders.length)

        for (let i = 0; i < layout.ladders.length; i++) {
            const spec = layout.ladders[i]
            const entity = ladders[i]
            const yaw = entity.group.rotation.y
            const frontX = Math.round(Math.sin(yaw)) || 0
            const frontZ = Math.round(Math.cos(yaw)) || 0
            const expectedX = spec.facingDir === '+x' ? 1 : spec.facingDir === '-x' ? -1 : 0
            const expectedZ = spec.facingDir === '+z' ? 1 : spec.facingDir === '-z' ? -1 : 0
            expect(frontX).toBe(expectedX)
            expect(frontZ).toBe(expectedZ)

            /* 锚点向梯背靠拢 0.35m，梯身贴墙、梯前净空落在梯井内 */
            expect(entity.base.x).toBeCloseTo(spec.x + 0.5 - expectedX * 0.35, 3)
            expect(entity.base.z).toBeCloseTo(spec.z + 0.5 - expectedZ * 0.35, 3)
        }

        /* 隔墙交互过滤：从梯子底端后侧（局部 -Z）不可触发梯子交互 */
        const sample = ladders[0]
        const yaw = sample.group.rotation.y
        const fx = Math.sin(yaw)
        const fz = Math.cos(yaw)
        const targetsBack: import('../../character/interaction/types.ts').InteractionTarget[] = []
        interactable.collectInteractionTargets(
            sample.base.x - fx * (CLOSE_INTERACTION_REACH / 2),
            sample.base.y,
            sample.base.z - fz * (CLOSE_INTERACTION_REACH / 2),
            targetsBack,
        )
        expect(targetsBack.some(t => t.key === `interactable:${sample.id}:bottom`)).toBe(false)

        /* 从梯前开放侧（localZ > 0）可以触发底端交互 */
        const targetsFront: import('../../character/interaction/types.ts').InteractionTarget[] = []
        interactable.collectInteractionTargets(
            sample.base.x + fx * (CLOSE_INTERACTION_REACH / 2),
            sample.base.y,
            sample.base.z + fz * (CLOSE_INTERACTION_REACH / 2),
            targetsFront,
        )
        expect(targetsFront.some(t => t.key === `interactable:${sample.id}:bottom`)).toBe(true)

        const outside = sample.config.size[2] / 2 + CLOSE_INTERACTION_REACH * 2
        const targetsFar: import('../../character/interaction/types.ts').InteractionTarget[] = []
        interactable.collectInteractionTargets(sample.base.x + fx * outside, sample.base.y, sample.base.z + fz * outside, targetsFar)
        expect(targetsFar.some(t => t.key === `interactable:${sample.id}:bottom`)).toBe(false)
    })
})
