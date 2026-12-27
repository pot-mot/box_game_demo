import {ref} from 'vue'
import type {PerspectiveCamera, Scene, WebGLRenderer} from 'three'
import type {DioramaContext, DioramaSizeSpec} from '../../composition/diorama/types.ts'
import {createDioramaBlueprint, DIORAMA_RECIPE_IDS, findDioramaRecipe} from '../../composition/diorama/recipes/index.ts'
import {STORMVEIL_PLAYER_CONFIG, STORMVEIL_SIZE_BOUNDS} from '../../composition/diorama/recipes/stormveil/constants.ts'
import type {VerifiedPathSpec} from '../../entity/building_generator/types/index.ts'
import type {CharacterEntitySystem} from '../../entity/character/physics/world.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {mountVue} from '../../ui/mount.ts'
import {createCameraControl} from '../control/camera_control.ts'
import type {PlayModeController} from '../play/index.ts'
import type {HakoniwaSystems} from '../play/hakoniwa.ts'
import DioramaPlayPanel, {type DioramaPlayViewMode, type DioramaRecipeOption} from './DioramaPlayPanel.vue'
import {createVerifiedPathOverlay, type VerifiedPathOverlay} from './path_overlay.ts'
import {parseStrictInt} from './validation.ts'

const OVERVIEW_MAX_DISTANCE = 260
const OVERVIEW_INITIAL_YAW = 0.48
const OVERVIEW_INITIAL_PITCH = 0.56

export interface DioramaPlaySession {
    readonly playMode: PlayModeController
    readonly hakoniwa?: HakoniwaSystems
    readonly dispose: () => void
}

export interface DioramaPlayModeOptions {
    readonly scene: Scene
    readonly camera: PerspectiveCamera
    readonly renderer: WebGLRenderer
    readonly dioramas: DioramaContext
    readonly characterSystem: CharacterEntitySystem
    /** 切入第三人称游玩态时按需创建游玩控制器与箱庭 HUD；切回预览态时立即销毁回收 */
    readonly createPlaySession: () => DioramaPlaySession
    /** 切回预览态或重生时清理瞬态战斗产物（子弹 / 碎裂碎片等） */
    readonly clearTransientEffects?: () => void
    /** 导出当前箱庭世界为标准存档 JSON（供编辑模式 / 游玩模式直接导入使用） */
    readonly onExportSave?: () => void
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
    readonly getPlayMode: () => PlayModeController | undefined
    readonly getHakoniwa: () => HakoniwaSystems | undefined
    readonly exportSave: () => void
    readonly regenerate: (params?: {recipeId?: string; seed?: number; size?: DioramaSizeSpec}) => void
    readonly renderOverview: (dt: number) => void
    readonly dispose: () => void
}

const isEditableElement = (el: EventTarget | null): boolean => {
    if (!(el instanceof HTMLElement)) return false
    const tag = el.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

interface OverviewSession {
    readonly abort: AbortController
    readonly camera: ReturnType<typeof createCameraControl>
    readonly pathOverlay: VerifiedPathOverlay
}

/**
 * 【箱庭游玩】独立模式：
 * - 默认加载类史东薇尔城开箱即玩原型；
 * - 支持在「全局预览」（`overview`，共享纯摄像机 + 可选 3D 连通路径调试叠加层）与「第三人称游玩」（`play`，与 Play 模式完全一致的第三人称跟踪游玩与背包/战斗/交互 HUD）间一键切换（快捷键 V）；
 * - **严格互斥资产回收**：切入游玩态时彻底销毁预览相机监听与 3D 连通路径几何/材质；切回预览态时彻底销毁游玩 HUD、背包/地图面板、头顶状态条、事件监听并清理子弹/碎片；
 * - 支持按配方、种子与三轴尺寸重新生成，并一键导出标准 v23 存档供编辑模式与游玩模式继续使用。
 */
export const setupDioramaPlayMode = (options: DioramaPlayModeOptions): DioramaPlayModeController => {
    const {
        scene,
        camera,
        renderer,
        dioramas,
        characterSystem,
        createPlaySession,
        clearTransientEffects,
        onExportSave,
        clearWorld,
        signal,
    } = options
    const randomSeed = (): number => (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0
    const initialRecipeId = options.initialRecipeId ?? 'stormveil'
    const initialSeed = options.initialSeed ?? randomSeed()
    const initialBounds = findDioramaRecipe(initialRecipeId)?.sizeBounds ?? STORMVEIL_SIZE_BOUNDS
    const initialSize = options.initialSize ?? initialBounds.defaultSize

    const state = ref<{
        viewMode: DioramaPlayViewMode
        expanded: boolean
        showPaths: boolean
        hasVerifiedPaths: boolean
        canExportSave: boolean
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
        canExportSave: onExportSave !== undefined,
        recipeId: initialRecipeId,
        seed: String(initialSeed),
        sizeX: String(initialSize.sizeX),
        sizeY: String(initialSize.sizeY),
        sizeZ: String(initialSize.sizeZ),
    })

    let currentSpan: DioramaSizeSpec = initialSize
    let currentVerifiedPaths: readonly VerifiedPathSpec[] = []
    let overviewSession: OverviewSession | undefined
    let playSession: DioramaPlaySession | undefined

    const disposeOverviewSession = (): void => {
        if (overviewSession === undefined) return
        overviewSession.camera.setEnabled(false)
        overviewSession.pathOverlay.dispose()
        overviewSession.abort.abort()
        overviewSession = undefined
    }

    const disposePlaySession = (): void => {
        if (playSession === undefined) return
        playSession.dispose()
        playSession = undefined
        characterSystem.setAIEnabled(false)
        clearTransientEffects?.()
    }

    const frameOverview = (session: OverviewSession, size: DioramaSizeSpec): void => {
        const cx = size.sizeX / 2
        const cy = size.sizeY * 0.36
        const cz = size.sizeZ / 2
        const dist = Math.min(OVERVIEW_MAX_DISTANCE, Math.max(38, Math.max(size.sizeX, size.sizeZ) * 1.05))
        session.camera.focusTo(null)
        session.camera.target.set(cx, cy, cz)
        session.camera.setOrientation(OVERVIEW_INITIAL_YAW, OVERVIEW_INITIAL_PITCH)
        session.camera.setDistance(dist)
        session.camera.update(0)
    }

    const enterOverview = (): void => {
        disposePlaySession()
        disposeOverviewSession()
        state.value.viewMode = 'overview'
        const abort = new AbortController()
        const onOuterAbort = (): void => { abort.abort() }
        signal?.addEventListener('abort', onOuterAbort, {once: true})
        abort.signal.addEventListener('abort', () => {
            signal?.removeEventListener('abort', onOuterAbort)
        }, {once: true})

        const overviewCamera = createCameraControl(camera, renderer.domElement, {
            pointerActions: MOUSE_ACTIONS_BY_MODE.showcase,
            maxDistance: OVERVIEW_MAX_DISTANCE,
            signal: abort.signal,
        })
        const pathOverlay = createVerifiedPathOverlay(scene)
        pathOverlay.setPaths(currentVerifiedPaths)
        pathOverlay.setVisible(state.value.showPaths && currentVerifiedPaths.length > 0)

        overviewSession = {abort, camera: overviewCamera, pathOverlay}
        overviewCamera.setEnabled(true)
        frameOverview(overviewSession, currentSpan)
    }

    const enterPlay = (): void => {
        disposeOverviewSession()
        disposePlaySession()
        state.value.viewMode = 'play'
        const session = createPlaySession()
        playSession = session
        /* 直接复用 Play 模式标准第三人称跟踪游玩会话，玩家外观全程可见 */
        const player = characterSystem.getPlayerCharacter()
        if (player !== undefined) player.appearanceGroup.visible = true
        characterSystem.setAIEnabled(true)
        characterSystem.activateAI()
        session.playMode.renderUpdate(0)
    }

    const applyViewMode = (mode: DioramaPlayViewMode): void => {
        if (mode === 'overview') enterOverview()
        else enterPlay()
    }

    const setShowPaths = (visible: boolean): void => {
        state.value.showPaths = visible
        if (overviewSession !== undefined) {
            overviewSession.pathOverlay.setVisible(visible && currentVerifiedPaths.length > 0)
        }
    }

    const parseRequestedSize = (recipeId: string): DioramaSizeSpec | undefined | null => {
        const bounds = findDioramaRecipe(recipeId)?.sizeBounds
        if (bounds === undefined) return undefined
        const sx = parseStrictInt(state.value.sizeX)
        const sy = parseStrictInt(state.value.sizeY)
        const sz = parseStrictInt(state.value.sizeZ)
        if (sx === undefined || sy === undefined || sz === undefined) return null
        return {sizeX: sx, sizeY: sy, sizeZ: sz}
    }

    const regenerate = (params?: {recipeId?: string; seed?: number; size?: DioramaSizeSpec}): void => {
        const recipeId = params?.recipeId ?? state.value.recipeId
        const seed = params?.seed !== undefined
            ? (Number.isSafeInteger(params.seed) ? params.seed : undefined)
            : parseStrictInt(state.value.seed)
        if (seed === undefined) return
        const requestedSize = params?.size !== undefined ? params.size : parseRequestedSize(recipeId)
        if (requestedSize === null) return
        const blueprint = createDioramaBlueprint(recipeId, seed, requestedSize)
        if (blueprint === undefined) return

        const resumeMode = state.value.viewMode
        /* 先完整回收当前模式的运行资产与瞬态产物，再清空并重建世界 */
        disposePlaySession()
        disposeOverviewSession()
        clearTransientEffects?.()
        clearWorld()

        dioramas.add(blueprint, 0, 0, 0, 0)
        if (characterSystem.getPlayerCharacter() === undefined) {
            characterSystem.add(STORMVEIL_PLAYER_CONFIG, 4, 2, 4)
        }

        const recipe = findDioramaRecipe(blueprint.recipeId)
        currentVerifiedPaths = recipe?.getVerifiedPaths?.(blueprint.seed, blueprint.size) ?? []
        state.value.hasVerifiedPaths = currentVerifiedPaths.length > 0

        state.value.recipeId = blueprint.recipeId
        state.value.seed = String(blueprint.seed)
        if (blueprint.size !== undefined) {
            currentSpan = blueprint.size
            state.value.sizeX = String(blueprint.size.sizeX)
            state.value.sizeY = String(blueprint.size.sizeY)
            state.value.sizeZ = String(blueprint.size.sizeZ)
        } else {
            currentSpan = {sizeX: 48, sizeY: 20, sizeZ: 48}
        }
        applyViewMode(resumeMode)
    }

    const onSelectRecipe = (recipeId: string): void => {
        state.value.recipeId = recipeId
        const bounds = findDioramaRecipe(recipeId)?.sizeBounds
        if (bounds !== undefined) {
            state.value.sizeX = String(bounds.defaultSize.sizeX)
            state.value.sizeY = String(bounds.defaultSize.sizeY)
            state.value.sizeZ = String(bounds.defaultSize.sizeZ)
        }
    }

    const onApplyPreset = (preset: 'compact' | 'default' | 'grand'): void => {
        const bounds = findDioramaRecipe(state.value.recipeId)?.sizeBounds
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
        state.value.sizeX = String(target.sizeX)
        state.value.sizeY = String(target.sizeY)
        state.value.sizeZ = String(target.sizeZ)
    }

    const onRandomRegenerate = (): void => {
        const nextSeed = randomSeed()
        state.value.seed = String(nextSeed)
        regenerate({seed: nextSeed})
    }

    const exportSave = (): void => {
        onExportSave?.()
    }

    /* 快捷键 V 快速切换全局预览 ↔ 第三人称游玩 */
    const onKeyDown = (e: KeyboardEvent): void => {
        if (e.code !== 'KeyV' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
        if (isEditableElement(e.target)) return
        applyViewMode(state.value.viewMode === 'overview' ? 'play' : 'overview')
    }
    window.addEventListener('keydown', onKeyDown, {signal})

    const recipeOptions: DioramaRecipeOption[] = [
        ...DIORAMA_RECIPE_IDS.filter(id => id === 'stormveil'),
        ...DIORAMA_RECIPE_IDS.filter(id => id !== 'stormveil'),
    ].map(id => {
        const recipe = findDioramaRecipe(id)
        return {
            id,
            labelKey: recipe?.labelKey ?? 'diorama.recipe.fortress',
            sizeBounds: recipe?.sizeBounds,
        }
    })

    const host = document.createElement('div')
    document.body.appendChild(host)
    const panelHandle = mountVue(DioramaPlayPanel, {
        recipes: recipeOptions,
        state: state.value,
        onSetViewMode: applyViewMode,
        onToggleShowPaths: () => setShowPaths(!state.value.showPaths),
        onExportSave: exportSave,
        onSelectRecipe,
        onApplyPreset,
        onRegenerate: () => regenerate(),
        onRandomRegenerate,
    }, host)

    /* 初始生成类史东薇尔城原型并切入全局预览视角 */
    regenerate({recipeId: initialRecipeId, seed: initialSeed, size: initialSize})

    return {
        getViewMode: () => state.value.viewMode,
        setViewMode: applyViewMode,
        getShowPaths: () => state.value.showPaths,
        setShowPaths,
        getVerifiedPathCount: () => overviewSession?.pathOverlay.getLineCount() ?? currentVerifiedPaths.length,
        getPlayMode: () => playSession?.playMode,
        getHakoniwa: () => playSession?.hakoniwa,
        exportSave,
        regenerate,
        renderOverview: (dt: number) => {
            if (state.value.viewMode === 'overview') overviewSession?.camera.update(dt)
        },
        dispose: () => {
            window.removeEventListener('keydown', onKeyDown)
            disposePlaySession()
            disposeOverviewSession()
            panelHandle.unmount()
            host.remove()
        },
    }
}
