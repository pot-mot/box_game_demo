import {describe, it, expect, beforeAll, vi} from 'vitest'
import {nextTick} from 'vue'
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

    it('未显式传入 initialSeed 时每次进入自动抽取随机种子，显式传入时保持确定性', async () => {
        createInputRegistry()
        const createRig = () => {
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
            return {scene, camera, renderer, dioramas, character, clearWorld}
        }

        const rig = createRig()
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValueOnce(0.25).mockReturnValueOnce(0.75)
        try {
            const modeA = setupDioramaPlayMode({
                ...rig,
                characterSystem: rig.character,
                createPlaySession: () => ({
                    playMode: {sampleInput: () => {}, fixedUpdate: () => {}, renderUpdate: () => {}, registerInteractionProvider: () => {}},
                    dispose: () => {},
                }),
                clearWorld: rig.clearWorld,
                initialSize: STORMVEIL_SIZE_BOUNDS.min,
            })
            const seedA = rig.dioramas.getAll()[0].blueprint.seed
            modeA.dispose()

            const modeB = setupDioramaPlayMode({
                ...rig,
                characterSystem: rig.character,
                createPlaySession: () => ({
                    playMode: {sampleInput: () => {}, fixedUpdate: () => {}, renderUpdate: () => {}, registerInteractionProvider: () => {}},
                    dispose: () => {},
                }),
                clearWorld: rig.clearWorld,
                initialSize: STORMVEIL_SIZE_BOUNDS.min,
            })
            const seedB = rig.dioramas.getAll()[0].blueprint.seed
            modeB.dispose()

            expect(seedA).not.toBe(seedB)

            const modeFixed = setupDioramaPlayMode({
                ...rig,
                characterSystem: rig.character,
                createPlaySession: () => ({
                    playMode: {sampleInput: () => {}, fixedUpdate: () => {}, renderUpdate: () => {}, registerInteractionProvider: () => {}},
                    dispose: () => {},
                }),
                clearWorld: rig.clearWorld,
                initialSeed: 12345,
                initialSize: STORMVEIL_SIZE_BOUNDS.min,
            })
            expect(rig.dioramas.getAll()[0].blueprint.seed).toBe(12345)
            /* 无效种子输入不回退默认也不触发随机重生 */
            modeFixed.regenerate({seed: Number.NaN})
            expect(rig.dioramas.getAll()[0].blueprint.seed).toBe(12345)

            /* 面板输入无效种子或尺寸时显示提示并禁用重新生成按钮 */
            document.querySelector<HTMLButtonElement>('#diorama-play-toggle-config')!.click()
            await nextTick()
            const seedInput = document.querySelector<HTMLInputElement>('#diorama-play-seed')!
            const sizeXInput = document.querySelector<HTMLInputElement>('#diorama-play-size-x')!
            const submitBtn = document.querySelector<HTMLButtonElement>('#diorama-play-regenerate')!

            seedInput.value = ''
            seedInput.dispatchEvent(new Event('input'))
            await nextTick()
            expect(document.querySelector('#diorama-play-error')?.textContent?.trim()).toBe('请输入有效的整数种子')
            expect(submitBtn.disabled).toBe(true)

            seedInput.value = '12345'
            seedInput.dispatchEvent(new Event('input'))
            await nextTick()
            expect(document.querySelector('#diorama-play-error')).toBeNull()
            expect(submitBtn.disabled).toBe(false)

            sizeXInput.value = '12.5'
            sizeXInput.dispatchEvent(new Event('input'))
            await nextTick()
            expect(document.querySelector('#diorama-play-error')?.textContent?.trim()).toBe('请输入有效的整数尺寸（X / Y / Z）')
            expect(submitBtn.disabled).toBe(true)

            modeFixed.dispose()
        } finally {
            randomSpy.mockRestore()
        }
    })
})
