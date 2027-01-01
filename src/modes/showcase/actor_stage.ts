import {pushEscapeHandler} from '../../ui/escape_stack.ts'
import {FOCUS_FLOOR} from './constants.ts'
import {createFloorBody, placeFloor} from './floor.ts'
import {
    BoxGeometry,
    DoubleSide,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Raycaster,
    RingGeometry,
    Scene,
    Vector2,
} from 'three'
import type {Object3D, WebGLRenderer} from 'three'
import {createActorFraming, type StageFrame} from './actor_framing.ts'
import {setupShowcaseScene} from './scene.ts'
import type {ShowcaseScene} from './scene.ts'
import type {ShowcaseActorHandle} from './actor_handle.ts'
import type {EquipmentState} from '../../character/equipment/types.ts'
import {SHOWCASE_DEBUG_KINDS, defaultShowcaseDebugState, type ShowcaseDebugKind} from './actor_debug.ts'
import {createPanel} from './panel.ts'
import type {PanelOptions, PanelRowInfo, PanelTab} from './panel.ts'
import type {ShowcaseModuleRuntime} from './module.ts'
import {onLocaleChange, type StringLocaleKey} from '../../i18n/index.ts'
import {getInputRegistry, isFocusInteractive} from '../../input/registry.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {createSharedWorld} from '../../physics/world.ts'
import {createFixedStepClock, createFixedStepStepper} from '../../physics/fixed_step.ts'
import {FIXED_TIME_STEP} from '../../physics/constants.ts'
import {
    CLICK_SLOP_PX,
    FOCUS_RING_COLOR,
    FOCUS_RING_INNER,
    FOCUS_RING_OUTER,
    FOCUS_RING_PULSE_FREQ,
    SPEED_OPTIONS,
} from './constants.ts'

/** 展示舞台的一个 Tab：一组展示角色 + 面板行信息 */
export interface ActorStageTab<Actor extends ShowcaseActorHandle = ShowcaseActorHandle> {
    readonly key: string
    readonly labelKey: StringLocaleKey
    /** 填充该 Tab 的展示角色：`register(actor, info)` 登记角色 + 面板行 */
    readonly populate: (scene: Scene, register: (actor: Actor, info: PanelRowInfo) => void) => void
}

/**
 * 模型与动作展台配置。
 * `tabs` 提供一组 Tab（单 Tab 时不显示 Tab 栏）；每个 Tab 的 `populate` 在场景就绪后同步调用。
 */
export interface ActorStageOptions<Actor extends ShowcaseActorHandle> {
    readonly titleKey: StringLocaleKey
    readonly subtitleKey: StringLocaleKey
    readonly tabs: readonly ActorStageTab<Actor>[]
    /** 演示环境选择对全部体形页签生效。 */
    readonly actionPicker: {
        readonly select: NonNullable<PanelOptions['actionSelect']>
        readonly apply: (actor: Actor, value: string) => void
    }
}

/**
 * 展示角色舞台：把「独立场景 + 键盘相机 + 多展示角色 + 多 Tab + 聚焦环 + 拾取 + 暂停/单步/变速 +
 * 调试箱开关 + 信息面板」集中在同一舞台。
 *
 * 与生产代码的关系：角色动画仍由各 `ShowcaseActorHandle` 驱动器镜像 `world.ts` 注入，
 * 舞台只负责编排（时间倍率、Tab 切换、聚焦、调试箱开关、渲染、面板刷新），不含任何角色动画逻辑。
 */
export const setupActorStage = <Actor extends ShowcaseActorHandle>(renderer: WebGLRenderer, options: ActorStageOptions<Actor>): ShowcaseModuleRuntime => {
    const sceneCtx: ShowcaseScene = setupShowcaseScene(renderer)

    const anchorToActor = new Map<Object3D, ShowcaseActorHandle>()
    interface TabData {
        readonly key: string
        readonly actors: Actor[]
        readonly infos: PanelRowInfo[]
    }
    const tabDatas: TabData[] = options.tabs.map(tab => {
        const actors: Actor[] = []
        const infos: PanelRowInfo[] = []
        tab.populate(sceneCtx.scene, (actor, info) => {
            actors.push(actor)
            infos.push(info)
            anchorToActor.set(actor.anchor, actor)
        })
        return {key: tab.key, actors, infos}
    })
    const allActors = tabDatas.flatMap(tab => tab.actors)
    let activeTab = 0

    /* —— 调试状态（角色/武器/特效默认开；调试箱/骨骼/地面向量默认关） —— */
    let debugState: Record<ShowcaseDebugKind, boolean> = defaultShowcaseDebugState()
    const applyDebugTo = (actors: readonly ShowcaseActorHandle[]): void => {
        for (const actor of actors) {
            for (const kind of SHOWCASE_DEBUG_KINDS) actor.setDebugVisible?.(kind, debugState[kind])
        }
    }
    const clearDebug = (actors: readonly ShowcaseActorHandle[]): void => {
        for (const actor of actors) {
            for (const kind of SHOWCASE_DEBUG_KINDS) actor.setDebugVisible?.(kind, false)
        }
    }

    /* 非激活 Tab 的角色隐藏 */
    for (let i = 1; i < tabDatas.length; i++) {
        for (const actor of tabDatas[i].actors) actor.anchor.visible = false
    }

    /* 聚焦高亮环（脚下呼吸光环） */
    const ringGeometry = new RingGeometry(FOCUS_RING_INNER, FOCUS_RING_OUTER, 48)
    ringGeometry.rotateX(-Math.PI / 2)
    const ringMaterial = new MeshBasicMaterial({
        color: FOCUS_RING_COLOR,
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
    })
    const focusRing = new Mesh(ringGeometry, ringMaterial)
    focusRing.visible = false
    sceneCtx.scene.add(focusRing)

    /* 聚焦单角色脚下 2×2 可调角度地板（视觉网格 + 实际 Rapier 碰撞体同步） */
    const {size: FLOOR_SIZE, thickness: FLOOR_THICKNESS} = FOCUS_FLOOR
    const floorWorld = createSharedWorld()
    const stepFloorWorld = createFixedStepStepper(floorWorld, [])
    const syncBody = createFloorBody(floorWorld, FLOOR_SIZE)
    const floorGeo = new BoxGeometry(FLOOR_SIZE, FLOOR_THICKNESS, FLOOR_SIZE)
    const floorMat = new MeshStandardMaterial(FOCUS_FLOOR.surface)
    const focusFloor = new Mesh(floorGeo, floorMat)
    focusFloor.receiveShadow = true
    focusFloor.visible = false
    focusFloor.rotation.order = 'YXZ'
    sceneCtx.scene.add(focusFloor)
    let floorTiltDeg = 0
    let floorYawDeg = 0
    const formEquipment = new Map<string, EquipmentState>()
    const currentFormKey = (): string => tabDatas[activeTab]?.key ?? 'humanoid'
    const getActiveEquipment = (): EquipmentState =>
        formEquipment.get(currentFormKey()) ?? focusActor?.getEquipment?.() ?? {weapon: {}, armor: {}, limb: {}}
    const syncFocusFloor = (): void => {
        if (focusActor === null) {
            focusFloor.visible = false
            return
        }
        focusFloor.visible = true
        const x = focusActor.anchor.position.x
        const z = focusActor.anchor.position.z
        placeFloor(focusFloor, floorTiltDeg, floorYawDeg, x, z)
        syncBody(focusFloor)
        stepFloorWorld(FIXED_TIME_STEP, 0)
    }

    /* 播放控制状态 */
    let previewOpen = false
    let previewTick: ((dt: number) => void) | undefined
    let bonesOpen = false
    let playing = true
    let speed: number = SPEED_OPTIONS[SPEED_OPTIONS.length - 1]
    let playbackClock = createFixedStepClock()
    let focusActor: ShowcaseActorHandle | null = null

    const pauseAtSample = (): void => {
        playing = false
        playbackClock = createFixedStepClock()
    }

    const advance = (steps: number): void => {
        if (!steps) return
        const actors = tabDatas[activeTab]?.actors ?? []
        if (focusActor) {
            for (let step = 0; step < steps; step++) focusActor.update(FIXED_TIME_STEP)
            focusActor.debugTick?.()
            return
        }
        for (let step = 0; step < steps; step++) {
            for (const actor of actors) actor.update(FIXED_TIME_STEP)
        }
        for (const actor of actors) actor.debugTick?.()
    }

    const framing = createActorFraming(sceneCtx.camera)
    let frame: StageFrame
    const fitActor = (actor: ShowcaseActorHandle) => {
        const {center, distance} = framing.fit(actor.anchor, frame)
        sceneCtx.orbit.focusTo(center, distance)
    }
    let releaseFocus: (() => void) | undefined
    const setFocus = (next: ShowcaseActorHandle | null): void => {
        if (focusActor === next) return
        bonesOpen = false
        focusActor?.setGroundingWorld?.(undefined)
        releaseFocus?.()
        releaseFocus = next ? pushEscapeHandler(() => setFocus(null)) : undefined
        focusActor = next
        framing.reset()
        const activeActors = tabDatas[activeTab]?.actors ?? []
        for (const actor of activeActors) {
            const visible = next === null || actor === next
            actor.anchor.visible = visible
            actor.setLabelVisible?.(next === null)
            actor.setDimmed(false)
            if (!visible) {
                actor.clearProjectiles?.()
                actor.clearEffects?.()
                for (const kind of SHOWCASE_DEBUG_KINDS) actor.setDebugVisible?.(kind, false)
            }
        }
        if (next !== null) {
            sceneCtx.setGridVisible(false)
            applyDebugTo([next])
            syncFocusFloor()
            next.setGroundingWorld?.(floorWorld)
            fitActor(next)
            focusRing.visible = false
        } else {
            sceneCtx.setGridVisible(true)
            applyDebugTo(activeActors)
            sceneCtx.orbit.focusTo(null)
            focusRing.visible = false
            focusFloor.visible = false
        }
        refreshPanel()
    }

    const refreshPanel = (): void => {
        panel.refresh(
            focusActor?.status?.(),
            playing,
            speed,
            focusActor?.id ?? null,
            debugState,
            floorTiltDeg,
            floorYawDeg,
            focusActor?.getAction?.(),
            focusActor !== null ? getActiveEquipment() : undefined,
        )
    }

    const panelTabs: PanelTab[] = options.tabs.map(tab => ({key: tab.key, labelKey: tab.labelKey}))
    const switchTab = (index: number): void => {
        if (index < 0 || index === activeTab) return
        const wasFocused = focusActor !== null
        clearDebug(tabDatas[activeTab]?.actors ?? [])
        for (const actor of tabDatas[activeTab]?.actors ?? []) {
            actor.clearProjectiles?.()
            actor.clearEffects?.()
            actor.anchor.visible = false
        }
        activeTab = index
        setFocus(null)
        const tab = tabDatas[activeTab]
        for (const actor of tab.actors) actor.anchor.visible = true
        panel.setInfos(tab.infos, tab.key)
        applyDebugTo(tab.actors)
        if (wasFocused && tab.actors.length > 0) {
            setFocus(tab.actors[0])
        }
        refreshPanel()
    }

    const {select, apply} = options.actionPicker
    const applyAction = (value: string): void => {
        framing.reset()
        for (const actor of allActors) apply(actor, value)
    }
    const togglePause = (): void => {
        playing = !playing
        refreshPanel()
    }
    const panel = createPanel(tabDatas[0]?.infos ?? [], {
        onLayout: area => {
            frame = area
            if (focusActor !== null) fitActor(focusActor)
        },
        bindPreviewTick: tick => { previewTick = tick },
        onPreview: open => { previewOpen = open },
        onBones: open => {
            bonesOpen = open && focusActor !== null
        },
        onBoneSeek: time => {
            if (!bonesOpen || !focusActor) return
            pauseAtSample()
            focusActor.seekAction?.(time)
            refreshPanel()
        },
        onTogglePause: togglePause,
        onStep: () => {
            pauseAtSample()
            advance(1)
            refreshPanel()
        },
        onSpeed: next => {
            speed = next
            refreshPanel()
        },
        onFocus: (actorId: number | null) => {
            if (actorId === null) {
                setFocus(null)
                return
            }
            /* 只在当前 Tab 内反查：各 Tab 的角色 id 必须全局唯一，
             * 但仍按活动 Tab 收窄，避免跨 Tab 同号角色把相机聚焦到隐藏模型上。 */
            setFocus(tabDatas[activeTab]?.actors.find(actor => actor.id === actorId) ?? null)
        },
        onDebugToggle: (kind: ShowcaseDebugKind, on: boolean) => {
            debugState = {...debugState, [kind]: on}
            const actors = focusActor !== null ? [focusActor] : (tabDatas[activeTab]?.actors ?? [])
            for (const actor of actors) {
                actor.setDebugVisible?.(kind, on)
                actor.debugTick?.()
            }
            refreshPanel()
        },
        onTab: (key: string) => switchTab(tabDatas.findIndex(tab => tab.key === key)),
        onAction: (value: string) => {
            applyAction(value)
            refreshPanel()
        },
        onDetailAction: (action) => {
            focusActor?.setAction?.(action)
            refreshPanel()
        },
        onFloorAngleChange: (tiltDeg, yawDeg) => {
            floorTiltDeg = tiltDeg
            floorYawDeg = yawDeg
            syncFocusFloor()
            focusActor?.setGroundingWorld?.(floorWorld)
            focusActor?.debugTick?.()
            refreshPanel()
        },
        onEquipmentApply: (eq) => {
            const key = currentFormKey()
            formEquipment.set(key, eq)
            for (const actor of tabDatas[activeTab]?.actors ?? []) {
                actor.setEquipment?.(eq)
            }
            refreshPanel()
        },
        getFocusedEquipment: getActiveEquipment,
    }, {
        titleKey: options.titleKey,
        subtitleKey: options.subtitleKey,
        tabs: panelTabs,
        actionSelect: select,
    })
    panel.setInfos(tabDatas[0]?.infos ?? [], tabDatas[0]?.key)

    applyAction(select.initialValue)
    const unsubscribeLocale = onLocaleChange(refreshPanel)

    /* 点击拾取：按下位移小于阈值视为点击（区分拖拽旋转），命中子网格向上回溯到角色锚点 */
    const raycaster = new Raycaster()
    const pointerNdc = new Vector2()
    let downX = 0
    let downY = 0

    const events = new AbortController()
    const input = getInputRegistry()
    renderer.domElement.addEventListener('mousedown', (e: MouseEvent) => {
        if (previewOpen || bonesOpen) return
        downX = e.clientX
        downY = e.clientY
    }, {signal: events.signal})
    renderer.domElement.addEventListener('mouseup', (e: MouseEvent) => {
        if (previewOpen || bonesOpen) return
        if (!input.matchesMouseButton('showcase_focus', e.button)) return
        if (input.isMouseButtonOverridden(e.button, MOUSE_ACTIONS_BY_MODE.showcase, 'showcase_focus')) return
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > CLICK_SLOP_PX) return

        pointerNdc.set(
            (e.clientX / window.innerWidth) * 2 - 1,
            -(e.clientY / window.innerHeight) * 2 + 1,
        )
        raycaster.setFromCamera(pointerNdc, sceneCtx.camera)
        const hits = raycaster.intersectObjects([...tabDatas[activeTab]?.actors.map(a => a.anchor) ?? []], true)
        for (const hit of hits) {
            let node: Object3D | null = hit.object
            while (node !== null && !anchorToActor.has(node)) {
                node = node.parent
            }
            if (node !== null) {
                setFocus(anchorToActor.get(node) ?? null)
                return
            }
        }
        setFocus(null)
    }, {signal: events.signal})

    window.addEventListener('keydown', (e: KeyboardEvent) => {
        if (previewOpen) return
        if (isFocusInteractive(e.target)) return
        if (e.code === 'Space') {
            e.preventDefault()
            if (e.repeat) return
            togglePause()
        }
    }, {signal: events.signal})

    let elapsed = 0
    const updater = (dt: number): void => {
        if (previewOpen) {
            previewTick?.(dt)
            return
        }
        elapsed += dt
        if (playing) {
            const {steps} = playbackClock.advance(dt * speed)
            advance(steps)
            if (steps && focusActor) refreshPanel()
        }

        sceneCtx.followGrid()
        sceneCtx.orbit.update(dt)

        if (focusActor !== null) {
            focusRing.position.set(focusActor.anchor.position.x, 0.02, focusActor.anchor.position.z)
            ringMaterial.opacity = 0.55 + 0.3 * Math.sin(elapsed * FOCUS_RING_PULSE_FREQ * Math.PI * 2)
        }

        renderer.render(sceneCtx.scene, sceneCtx.camera)
    }

    const dispose = (): void => {
        unsubscribeLocale()
        previewTick = undefined
        releaseFocus?.()
        events.abort()
        sceneCtx.dispose()
        for (const actor of allActors) actor.dispose()
        sceneCtx.scene.remove(focusRing)
        sceneCtx.scene.remove(focusFloor)
        floorGeo.dispose()
        floorMat.dispose()
        floorWorld.eventQueue.free()
        floorWorld.world.free()
        ringGeometry.dispose()
        ringMaterial.dispose()
        panel.dispose()
    }

    return {updater, dispose}
}
