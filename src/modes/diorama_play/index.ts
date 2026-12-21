import {reactive} from 'vue'
import type {PerspectiveCamera, Scene, WebGLRenderer} from 'three'
import type {DioramaContext, DioramaSizeSpec} from '../../composition/diorama/types.ts'
import {createDioramaBlueprint, DIORAMA_RECIPE_IDS, findDioramaRecipe} from '../../composition/diorama/recipes/index.ts'
import {getStormveilVerifiedPaths} from '../../composition/diorama/recipes/stormveil/index.ts'
import {STORMVEIL_PLAYER_CONFIG, STORMVEIL_PROTOTYPE_SEED, STORMVEIL_SIZE_BOUNDS} from '../../composition/diorama/recipes/stormveil/constants.ts'
import type {CharacterEntitySystem} from '../../entity/character/physics/world.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {mountVue} from '../../ui/mount.ts'
import {createCameraControl} from '../control/camera_control.ts'
import type {PlayModeController} from '../play/index.ts'
import DioramaPlayPanel, {type DioramaPlayViewMode, type DioramaRecipeOption} from './DioramaPlayPanel.vue'
import {createVerifiedPathOverlay} from './path_overlay.ts'

const RECIPE_LABELS: Record<string, StringLocaleKey> = {
    stormveil: 'diorama.recipe.stormveil',
    dungeon: 'diorama.recipe.dungeon',
    fortress: 'diorama.recipe.fortress',
}

const OVERVIEW_MAX_DISTANCE = 260
const OVERVIEW_INITIAL_YAW = 0.48
const OVERVIEW_INITIAL_PITCH = 0.56

export interface DioramaPlayModeOptions {
    readonly scene: Scene
    readonly camera: PerspectiveCamera
    readonly renderer: WebGLRenderer
    readonly dioramas: DioramaContext
    readonly characterSystem: CharacterEntitySystem
    readonly playMode: PlayModeController
    readonly clearWorld: () => void
    readonly signal?: AbortSignal
    /** 可选初始配方 / 种子 / 尺寸（缺省加载史东薇尔城标准原型） */
    readonly initialRecipeId?: string
    readonly initialSeed?: number
    readonly initialSize?: DioramaSizeSpec
}

export interface DioramaPlayModeController {
    readonly getViewMode: () => DioramaPlayViewMode
    readonly setViewMode: (mode: DioramaPlayViewMode) => void
    readonly getShowPaths: () => boolean
    readonly setShowPaths: (visible: boolean) => void
    readonly getVerifiedPathCount: () => number
    readonly regenerate: (params?: {recipeId?: string; seed?: number; size?: DioramaSizeSpec}) => void
    readonly renderOverview: (dt: number) => void
    readonly dispose: () => void
}

const isEditableElement = (el: EventTarget | null): boolean => {
    if (!(el instanceof HTMLElement)) return false
    const tag = el.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

/**
 * 【箱庭游玩】独立模式：
 * - 默认加载类史东薇尔城开箱即玩原型；
 * - 支持在「第三人称全局浏览」（共享纯摄像机 `createCameraControl`）与「第一人称游玩」（共享玩家主控 `createPlayerControl`）之间一键切换（快捷键 V）；
 * - 支持全局浏览时叠加真实 3D 体素验证通过的连通路径折线（主步行 / 屋顶跑酷 / 锁钥 / 捷径）；
 * - 支持按配方、种子与三轴尺寸（含最小限制校验）随时重新生成完整箱庭并立即游玩。
 */
export const setupDioramaPlayMode = (options: DioramaPlayModeOptions): DioramaPlayModeController => {
    const {scene, camera, renderer, dioramas, characterSystem, playMode, clearWorld, signal} = options
    const initialRecipeId = options.initialRecipeId ?? 'stormveil'
    const initialSeed = options.initialSeed ?? STORMVEIL_PROTOTYPE_SEED
    const initialBounds = findDioramaRecipe(initialRecipeId)?.sizeBounds ?? STORMVEIL_SIZE_BOUNDS
    const initialSize = options.initialSize ?? initialBounds.defaultSize

    /* 共享纯摄像机：用于第三人称全局鸟瞰浏览整座城堡箱庭 */
    const overviewCamera = createCameraControl(camera, renderer.domElement, {
        pointerActions: MOUSE_ACTIONS_BY_MODE.showcase,
        maxDistance: OVERVIEW_MAX_DISTANCE,
        signal,
    })

    const pathOverlay = createVerifiedPathOverlay(scene)

    const state = reactive<{
        viewMode: DioramaPlayViewMode
        expanded: boolean
        showPaths: boolean
        hasVerifiedPaths: boolean
        recipeId: string
        seed: string
        sizeX: string
        sizeY: string
        sizeZ: string
    }>({
        viewMode: 'overview',
        expanded: false,
        showPaths: false,
        hasVerifiedPaths: false,
        recipeId: initialRecipeId,
        seed: String(initialSeed),
        sizeX: String(initialSize.sizeX),
        sizeY: String(initialSize.sizeY),
        sizeZ: String(initialSize.sizeZ),
    })

    let currentSpan: DioramaSizeSpec = initialSize

    const syncPlayerVisibility = (hideSelf: boolean): void => {
        const player = characterSystem.getPlayerCharacter()
        if (player !== undefined) player.appearanceGroup.visible = !hideSelf
    }

    const syncPathOverlayVisibility = (): void => {
        pathOverlay.setVisible(state.showPaths && state.hasVerifiedPaths && state.viewMode === 'overview')
    }

    const setShowPaths = (visible: boolean): void => {
        state.showPaths = visible
        syncPathOverlayVisibility()
    }

    const frameOverview = (size: DioramaSizeSpec): void => {
        const cx = size.sizeX / 2
        const cy = size.sizeY * 0.36
        const cz = size.sizeZ / 2
        const dist = Math.min(OVERVIEW_MAX_DISTANCE, Math.max(38, Math.max(size.sizeX, size.sizeZ) * 1.05))
        overviewCamera.focusTo(null)
        overviewCamera.target.set(cx, cy, cz)
        overviewCamera.setOrientation(OVERVIEW_INITIAL_YAW, OVERVIEW_INITIAL_PITCH)
        overviewCamera.setDistance(dist)
        overviewCamera.update(0)
    }

    const applyViewMode = (mode: DioramaPlayViewMode): void => {
        state.viewMode = mode
        if (mode === 'overview') {
            playMode.setControlEnabled?.(false)
            playMode.setFirstPerson?.(false)
            overviewCamera.setEnabled(true)
            syncPlayerVisibility(false)
            frameOverview(currentSpan)
        } else {
            overviewCamera.setEnabled(false)
            playMode.setFirstPerson?.(true)
            playMode.setControlEnabled?.(true)
            syncPlayerVisibility(true)
            /* 立即刷新一帧相机，避免切换瞬间保留全局鸟瞰视角 */
            playMode.renderUpdate(0)
        }
        syncPathOverlayVisibility()
    }

    const parseRequestedSize = (recipeId: string): DioramaSizeSpec | undefined => {
        const bounds = findDioramaRecipe(recipeId)?.sizeBounds
        if (bounds === undefined) return undefined
        const sx = Number.parseInt(state.sizeX, 10)
        const sy = Number.parseInt(state.sizeY, 10)
        const sz = Number.parseInt(state.sizeZ, 10)
        return {
            sizeX: Number.isFinite(sx) ? sx : bounds.defaultSize.sizeX,
            sizeY: Number.isFinite(sy) ? sy : bounds.defaultSize.sizeY,
            sizeZ: Number.isFinite(sz) ? sz : bounds.defaultSize.sizeZ,
        }
    }

    const regenerate = (params?: {recipeId?: string; seed?: number; size?: DioramaSizeSpec}): void => {
        const recipeId = params?.recipeId ?? state.recipeId
        const parsedSeed = Number.parseInt(state.seed, 10)
        const seed = params?.seed ?? (Number.isFinite(parsedSeed) ? parsedSeed : STORMVEIL_PROTOTYPE_SEED)
        const requestedSize = params?.size ?? parseRequestedSize(recipeId)
        const blueprint = createDioramaBlueprint(recipeId, seed, requestedSize)
        if (blueprint === undefined) return

        clearWorld()
        playMode.resetDeathState?.()

        dioramas.add(blueprint, 0, 0, 0, 0)
        /* 若所选配方（如要塞/地牢）本身未带玩家角色，在箱庭入口兜底生成玩家以便第一人称游玩 */
        if (characterSystem.getPlayerCharacter() === undefined) {
            characterSystem.add(STORMVEIL_PLAYER_CONFIG, 4, 2, 4)
        }
        characterSystem.setAIEnabled(true)
        characterSystem.activateAI()

        /* 重建真实体素连通路径 3D 调试叠加层 */
        if (blueprint.recipeId === 'stormveil') {
            const verifiedPaths = getStormveilVerifiedPaths(blueprint.seed, blueprint.size)
            pathOverlay.setPaths(verifiedPaths)
            state.hasVerifiedPaths = verifiedPaths.length > 0
        } else {
            pathOverlay.setPaths([])
            state.hasVerifiedPaths = false
        }

        state.recipeId = blueprint.recipeId
        state.seed = String(blueprint.seed)
        if (blueprint.size !== undefined) {
            currentSpan = blueprint.size
            state.sizeX = String(blueprint.size.sizeX)
            state.sizeY = String(blueprint.size.sizeY)
            state.sizeZ = String(blueprint.size.sizeZ)
        } else {
            currentSpan = {sizeX: 48, sizeY: 20, sizeZ: 48}
        }
        applyViewMode(state.viewMode)
    }

    const onSelectRecipe = (recipeId: string): void => {
        state.recipeId = recipeId
        const bounds = findDioramaRecipe(recipeId)?.sizeBounds
        if (bounds !== undefined) {
            state.sizeX = String(bounds.defaultSize.sizeX)
            state.sizeY = String(bounds.defaultSize.sizeY)
            state.sizeZ = String(bounds.defaultSize.sizeZ)
        }
    }

    const onApplyPreset = (preset: 'compact' | 'default' | 'grand'): void => {
        const bounds = findDioramaRecipe(state.recipeId)?.sizeBounds
        if (bounds === undefined) return
        const target = preset === 'compact'
            ? bounds.min
            : preset === 'grand'
                ? {
                    sizeX: Math.min(bounds.max.sizeX, 160),
                    sizeY: Math.min(bounds.max.sizeY, 72),
                    sizeZ: Math.min(bounds.max.sizeZ, 160),
                }
                : bounds.defaultSize
        state.sizeX = String(target.sizeX)
        state.sizeY = String(target.sizeY)
        state.sizeZ = String(target.sizeZ)
    }

    const onRandomRegenerate = (): void => {
        const nextSeed = (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0
        state.seed = String(nextSeed)
        regenerate({seed: nextSeed})
    }

    /* 快捷键 V 快速切换全局浏览 ↔ 第一人称游玩 */
    const onKeyDown = (e: KeyboardEvent): void => {
        if (e.code !== 'KeyV' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
        if (isEditableElement(e.target)) return
        applyViewMode(state.viewMode === 'overview' ? 'first_person' : 'overview')
    }
    window.addEventListener('keydown', onKeyDown, {signal})

    const recipeOptions: DioramaRecipeOption[] = [
        ...DIORAMA_RECIPE_IDS.filter(id => id === 'stormveil'),
        ...DIORAMA_RECIPE_IDS.filter(id => id !== 'stormveil'),
    ].map(id => ({
        id,
        labelKey: RECIPE_LABELS[id] ?? 'diorama.recipe.fortress',
        sizeBounds: findDioramaRecipe(id)?.sizeBounds,
    }))

    const host = document.createElement('div')
    document.body.appendChild(host)
    const panelHandle = mountVue(DioramaPlayPanel, {
        recipes: recipeOptions,
        state,
        onSetViewMode: applyViewMode,
        onToggleShowPaths: () => setShowPaths(!state.showPaths),
        onSelectRecipe,
        onApplyPreset,
        onRegenerate: () => regenerate(),
        onRandomRegenerate,
    }, host)

    /* 初始生成类史东薇尔城原型并切入全局浏览视角 */
    regenerate({recipeId: initialRecipeId, seed: initialSeed, size: initialSize})

    return {
        getViewMode: () => state.viewMode,
        setViewMode: applyViewMode,
        getShowPaths: () => state.showPaths,
        setShowPaths,
        getVerifiedPathCount: () => pathOverlay.getLineCount(),
        regenerate,
        renderOverview: (dt: number) => {
            if (state.viewMode === 'overview') overviewCamera.update(dt)
        },
        dispose: () => {
            window.removeEventListener('keydown', onKeyDown)
            syncPlayerVisibility(false)
            overviewCamera.setEnabled(false)
            pathOverlay.dispose()
            panelHandle.unmount()
            host.remove()
        },
    }
}
