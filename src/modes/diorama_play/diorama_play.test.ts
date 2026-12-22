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

    it('启动即生成类史东薇尔城原型，支持全局预览 ↔ 第三人称游玩切换、切换严格回收资产与导出存档', () => {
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

        let playCreated = 0
        let playDisposed = 0
        let transientClears = 0
        let exportCount = 0
        const abort = new AbortController()
        const mode = setupDioramaPlayMode({
            scene,
            camera,
            renderer,
            dioramas,
            characterSystem: character,
            createPlaySession: () => {
                playCreated++
                let disposed = false
                return {
                    playMode: {
                        sampleInput: () => {},
                        fixedUpdate: () => {},
                        renderUpdate: () => {},
                        registerInteractionProvider: () => {},
                    },
                    dispose: () => {
                        if (!disposed) {
                            disposed = true
                            playDisposed++
                        }
                    },
                }
            },
            clearTransientEffects: () => { transientClears++ },
            onExportSave: () => { exportCount++ },
            clearWorld,
            signal: abort.signal,
            initialSize: STORMVEIL_SIZE_BOUNDS.min,
        })

        /* 默认处于全局预览态：未创建游玩会话，3D 连通路径叠加层就绪且默认关闭 */
        expect(mode.getViewMode()).toBe('overview')
        expect(playCreated).toBe(0)
        expect(mode.getPlayMode()).toBeUndefined()
        const initialPlayer = character.getPlayerCharacter()
        expect(initialPlayer).toBeDefined()
        expect(initialPlayer!.appearanceGroup.visible).toBe(true)
        expect(dioramas.getAll().length).toBe(1)
        expect(dioramas.getAll()[0].blueprint.recipeId).toBe('stormveil')

        const overlayBefore = scene.getObjectByName('diorama_verified_paths')
        expect(overlayBefore).toBeDefined()
        expect(mode.getVerifiedPathCount()).toBeGreaterThan(0)
        expect(overlayBefore!.visible).toBe(false)
        mode.setShowPaths(true)
        expect(overlayBefore!.visible).toBe(true)

        /* 切入第三人称游玩：彻底释放预览路径叠加层，创建第三人称游玩会话并保持玩家外观可见 */
        mode.setViewMode('play')
        expect(mode.getViewMode()).toBe('play')
        expect(playCreated).toBe(1)
        expect(playDisposed).toBe(0)
        expect(initialPlayer!.appearanceGroup.visible).toBe(true)
        expect(scene.getObjectByName('diorama_verified_paths')).toBeUndefined()

        /* 切回全局预览：立即销毁游玩会话并清理瞬态战斗产物，重建预览叠加层且保留开启偏好 */
        mode.setViewMode('overview')
        expect(mode.getViewMode()).toBe('overview')
        expect(playDisposed).toBe(1)
        expect(mode.getPlayMode()).toBeUndefined()
        expect(transientClears).toBeGreaterThanOrEqual(2)
        const overlayAfterReturn = scene.getObjectByName('diorama_verified_paths')
        expect(overlayAfterReturn).toBeDefined()
        expect(overlayAfterReturn!.visible).toBe(true)

        /* 导出存档按钮回调与游玩态重新生成（超小尺寸钳位） */
        mode.exportSave()
        expect(exportCount).toBe(1)

        mode.setViewMode('play')
        expect(playCreated).toBe(2)
        mode.regenerate({recipeId: 'stormveil', seed: 99, size: {sizeX: 10, sizeY: 10, sizeZ: 10}})
        expect(playDisposed).toBe(2)
        expect(playCreated).toBe(3)
        expect(dioramas.getAll()[0].blueprint.size).toEqual(STORMVEIL_SIZE_BOUNDS.min)
        expect(character.getPlayerCharacter()!.appearanceGroup.visible).toBe(true)

        abort.abort()
        mode.dispose()
        expect(playDisposed).toBe(3)
        expect(scene.getObjectByName('diorama_verified_paths')).toBeUndefined()
    })
})
