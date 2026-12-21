import {describe, it, expect, beforeAll} from 'vitest'
import {PerspectiveCamera, Scene, type WebGLRenderer} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../physics/world.ts'
import {createOwnershipStore} from '../../types/ownership_store.ts'
import {createInputRegistry} from '../../input/registry.ts'
import {setupBuildingGenerator} from '../../entity/building_generator/world.ts'
import {setupInteractables} from '../../entity/interactable/index.ts'
import {setupSlopeBlocks} from '../../entity/slope_block/physics/world.ts'
import {setupCharacterEntities} from '../../entity/character/physics/world.ts'
import {setupDioramas} from '../../composition/diorama/world.ts'
import {STORMVEIL_SIZE_BOUNDS} from '../../composition/diorama/recipes/stormveil/constants.ts'
import {setupDioramaPlayMode} from './index.ts'

describe('箱庭游玩模式（diorama_play）', () => {
    beforeAll(async () => {
        await RAPIER.init()
    })

    it('启动即生成类史东薇尔城原型，支持第三人称全局浏览 ↔ 第一人称游玩切换、3D 连通路径调试叠加与按尺寸重新生成', () => {
        createInputRegistry()
        const scene = new Scene()
        const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 500)
        const domElement = document.createElement('canvas')
        const renderer = {domElement} as unknown as WebGLRenderer
        const shared = createSharedWorld()
        const ownership = createOwnershipStore()
        const building = setupBuildingGenerator(scene, shared)
        const interactable = setupInteractables(scene, shared)
        const slopeBlock = setupSlopeBlocks(scene, shared)
        const character = setupCharacterEntities(scene, shared)
        const dioramas = setupDioramas(scene, {building, ownership, interactable, slopeBlock, character})

        const clearWorld = (): void => {
            for (const d of [...dioramas.getAll()]) dioramas.removeCascade(d.id)
            for (const c of [...character.getAll()]) character.remove(c.state.identity.id)
            ownership.clear()
        }

        let controlEnabled = true
        let firstPerson = false
        let deathResetCount = 0
        const abort = new AbortController()
        const mode = setupDioramaPlayMode({
            scene,
            camera,
            renderer,
            dioramas,
            characterSystem: character,
            playMode: {
                sampleInput: () => {},
                fixedUpdate: () => {},
                renderUpdate: () => {},
                registerInteractionProvider: () => {},
                setControlEnabled: (v) => { controlEnabled = v },
                setFirstPerson: (v) => { firstPerson = v },
                resetDeathState: () => { deathResetCount++ },
            },
            clearWorld,
            signal: abort.signal,
            initialSize: STORMVEIL_SIZE_BOUNDS.min,
        })

        /* 默认处于第三人称全局浏览态，玩家实体已就位且外观可见 */
        expect(mode.getViewMode()).toBe('overview')
        expect(controlEnabled).toBe(false)
        expect(firstPerson).toBe(false)
        const initialPlayer = character.getPlayerCharacter()
        expect(initialPlayer).toBeDefined()
        expect(initialPlayer!.appearanceGroup.visible).toBe(true)
        expect(dioramas.getAll().length).toBe(1)
        expect(dioramas.getAll()[0].blueprint.recipeId).toBe('stormveil')

        /* 真实 3D 连通路径调试叠加层：默认隐藏，开启后在全局浏览可见，切入第一人称自动隐藏 */
        const overlayGroup = scene.getObjectByName('diorama_verified_paths')
        expect(overlayGroup).toBeDefined()
        expect(mode.getVerifiedPathCount()).toBeGreaterThan(0)
        expect(mode.getShowPaths()).toBe(false)
        expect(overlayGroup!.visible).toBe(false)

        mode.setShowPaths(true)
        expect(mode.getShowPaths()).toBe(true)
        expect(overlayGroup!.visible).toBe(true)

        /* 切换第一人称游玩：开启玩家主控与第一人称相机，隐藏自身模型与路径叠加层防止穿模与视觉干扰 */
        mode.setViewMode('first_person')
        expect(mode.getViewMode()).toBe('first_person')
        expect(controlEnabled).toBe(true)
        expect(firstPerson).toBe(true)
        expect(initialPlayer!.appearanceGroup.visible).toBe(false)
        expect(overlayGroup!.visible).toBe(false)

        /* 重新生成（超小尺寸自动钳位到最小限制）：清空旧世界并保持第一人称视角 */
        expect(building.getAll().length).toBe(1)
        mode.regenerate({recipeId: 'stormveil', seed: 99, size: {sizeX: 10, sizeY: 10, sizeZ: 10}})
        expect(deathResetCount).toBeGreaterThanOrEqual(2)
        expect(dioramas.getAll().length).toBe(1)
        expect(dioramas.getAll()[0].blueprint.size).toEqual(STORMVEIL_SIZE_BOUNDS.min)
        expect(mode.getVerifiedPathCount()).toBeGreaterThan(0)
        const nextPlayer = character.getPlayerCharacter()
        expect(nextPlayer).toBeDefined()
        expect(nextPlayer!.appearanceGroup.visible).toBe(false)

        /* 切回全局浏览后恢复玩家外观可见与连通路径叠加层显示 */
        mode.setViewMode('overview')
        expect(nextPlayer!.appearanceGroup.visible).toBe(true)
        expect(overlayGroup!.visible).toBe(true)

        abort.abort()
        mode.dispose()
        expect(scene.getObjectByName('diorama_verified_paths')).toBeUndefined()
    })
})
