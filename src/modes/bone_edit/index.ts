import {ref} from 'vue'
import {Box3, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer, type Object3D} from 'three'
import {
    setupSkeletonEntities,
    type SkeletonEntitiesContext,
    type SkeletonEntity,
    type SkeletonPresetSource,
} from '../../entity/skeleton/world.ts'
import {createCameraControl} from '../control/camera_control.ts'
import {setupBoneEditHistory, type BoneEditHistory} from './history.ts'
import {setupTimelinePanel, type TimelinePanel} from './timeline.ts'
import {
    BONE_EDIT_FORM_PROFILES,
    DEFAULT_BONE_EDIT_FORM_ID,
    boneEditFormProfileOf,
} from './form_catalog.ts'
import {createFormAnimationStores} from './form_store.ts'
import {setupBoneEditPointer} from './pointer.ts'
import {setupBoneGizmoPointer} from './gizmo_pointer.ts'
import {createDragCoordinator} from './drag_state.ts'
import {setupBoneViewPanel} from './view_panel.ts'
import {mountVue} from '../../ui/mount.ts'
import BoneEditTouch from './BoneEditTouch.vue'
import {createTransformGizmo} from '../edit/transform_gizmo.ts'
import {GIZMO_SCALE_FACTOR, VIEW_ELEVATION, VIEW_FIT_MARGIN, VIEW_MIN_DISTANCE, VIEW_MIN_VISIBLE_RATIO, VIEW_YAW} from './constants.ts'
import {skeletonToDefinition, clipToJSON, type SkeletonDefinition, type ClipJSON} from '../../skeleton/anim/serialization.ts'
import {getCurrentPanel} from '../../ui/entity_control_panel.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'

/** 骨骼动画编辑模式控制器 */
export interface BoneEditModeController {
    updater: (dt: number) => void
    setCameraOrientation: (yaw: number, pitch: number) => void
    exit: () => void
}

/** 编辑快照：体形 + 聚焦骨架定义 + 该体形动画库 JSON + 当前动画名 */
interface ModeSnapshot {
    readonly formId: string
    readonly skeleton: SkeletonDefinition
    readonly clips: readonly ClipJSON[]
    readonly currentClipName: string | undefined
}

/**
 * 骨骼动画编辑模式（启动屏第 4 按钮）：
 * 上方渲染视窗（轨道相机 + 键盘相机 + 指针交互），下方动画关键帧轨道面板；
 * 物理世界冻结；不注册存档快捷键（独立资产 JSON 导入导出）。
 */
export const setupBoneEditMode = async (
    camera: PerspectiveCamera,
    renderer: WebGLRenderer,
    scene: Scene,
    excludeFromBackground: (obj: Object3D) => void,
    signal: AbortSignal,
): Promise<BoneEditModeController> => {
    /* 骨架来源：全部体形预设（人形/狼/马/飞龙），骨骼层不依赖具体身体 */
    const presetById = new Map(BONE_EDIT_FORM_PROFILES.map(profile => [profile.formId, profile.preset]))
    const fallbackPreset = boneEditFormProfileOf(DEFAULT_BONE_EDIT_FORM_ID).preset
    const presetSource: SkeletonPresetSource = {
        defaultPresetId: DEFAULT_BONE_EDIT_FORM_ID,
        presetIds: BONE_EDIT_FORM_PROFILES.map(profile => profile.formId),
        presetOf: (presetId) => presetById.get(presetId) ?? fallbackPreset,
    }
    const world: SkeletonEntitiesContext = setupSkeletonEntities(scene, presetSource)
    world.addPreset(DEFAULT_BONE_EDIT_FORM_ID)

    /* 每体形独立动画库；路由 store 让时间轴无感切换 */
    const stores = createFormAnimationStores(
        BONE_EDIT_FORM_PROFILES.map(profile => profile.formId),
        DEFAULT_BONE_EDIT_FORM_ID,
    )

    /* 相机（共享模块：modes/control/camera_control.ts） */
    const cameraControl = createCameraControl(camera, renderer.domElement, {
        signal,
        pointerActions: MOUSE_ACTIONS_BY_MODE.bone_edit,
        keyboardFreeFlight: true,
        panEnabled: true,
        zoomEnabled: true,
    })

    /* 时间轴面板（含 IK 开关状态） */
    let timeline: TimelinePanel

    const focusForm = (formId: string): SkeletonEntity => {
        const profile = boneEditFormProfileOf(formId)
        const current = world.getFocus()
        if (current?.presetId === profile.formId) return current
        const existing = world.getEntityList().find(entity => entity.presetId === profile.formId)
        const entity = existing ?? world.addPreset(profile.formId)
        world.focus(entity.id)
        return entity
    }

    const onFormChange = (formId: string): void => {
        const profile = boneEditFormProfileOf(formId)
        const entity = focusForm(profile.formId)
        stores.setActive(profile.formId)
        timeline.setForm(profile.formId)
        frameFocus(entity)
    }

    /* 撤销/重做：快照 = 体形 + 骨架定义 + 该体形动画库（applyState 在 undo/redo 时执行） */
    const snapshotOf = (): ModeSnapshot => {
        const skeleton = world.getFocus()?.skeleton
        if (skeleton === undefined) {
            return {
                formId: stores.activeFormId,
                skeleton: {joints: [], bones: []},
                clips: [],
                currentClipName: undefined,
            }
        }
        return {
            formId: stores.activeFormId,
            skeleton: skeletonToDefinition(skeleton),
            clips: [...stores.store.clips.values()].map(clipToJSON),
            currentClipName: stores.store.currentName,
        }
    }
    const applySnapshot = (state: ModeSnapshot): void => {
        /* 重建聚焦骨架 + 恢复该体形动画库 */
        stores.setActive(state.formId)
        const focus = world.getFocus()
        if (focus !== undefined) world.remove(focus.id)
        world.addFromDefinition(state.skeleton, undefined, state.formId)
        timeline.setForm(state.formId)
        timeline.applyLibrary(state.clips, state.currentClipName)
        frameFocus(world.getFocus())
    }
    const history: BoneEditHistory = setupBoneEditHistory(snapshotOf, applySnapshot)

    timeline = await setupTimelinePanel(world, stores, history, {onFormChange})

    /** 初始取景：按包围盒把聚焦骨架放到视窗中心。
     *  时间轴面板遮挡画布底部，可见区域中心高于画布中心，故相机需额外下压等同偏移角。 */
    const frameFocus = (entity: SkeletonEntity | undefined): void => {
        if (entity === undefined) return
        const box = new Box3().setFromObject(entity.visuals.rootGroup)
        if (box.isEmpty()) return
        const center = box.getCenter(new Vector3())
        const size = box.getSize(new Vector3())
        const halfTanV = Math.tan((camera.fov * Math.PI) / 360)
        const halfTanH = halfTanV * camera.aspect
        const panelRatio = 1 - timeline.container.getBoundingClientRect().top / window.innerHeight
        const visibleRatio = Math.min(1, Math.max(VIEW_MIN_VISIBLE_RATIO, 1 - panelRatio))
        /** 竖向（身长）为约束轴并扣除面板遮挡，横向按 aspect 兜底（自定义骨架可能宽于高） */
        const dist = Math.max(
            VIEW_MIN_DISTANCE,
            Math.max(size.y / (2 * halfTanV * visibleRatio), size.x / (2 * halfTanH)) * VIEW_FIT_MARGIN,
        )
        camera.position.set(
            center.x,
            center.y + dist * Math.sin(VIEW_ELEVATION),
            center.z + dist * Math.cos(VIEW_ELEVATION),
        )
        /** 共享相机以向下俯视为正，额外下压使骨架落在时间轴上方 */
        cameraControl.setOrientation(VIEW_YAW, VIEW_ELEVATION + Math.atan((1 - visibleRatio) * halfTanV))
    }
    frameFocus(world.getFocus())

    const orientation = window.matchMedia('(orientation: portrait)')
    const reframe = () => frameFocus(world.getFocus())
    orientation.addEventListener('change', reframe)

    /* 变换 Gizmo */
    const gizmo = createTransformGizmo()
    scene.add(gizmo.group)
    /* 折射背景渲染时排除 gizmo，避免水面上出现残影镜像 */
    excludeFromBackground(gizmo.group)

    /* 指针交互：只负责点击选中，变换统一交给 Gizmo */
    const onPicked = (hit: {kind: 'joint' | 'bone'; jointId: string; boneId: string | undefined}): void => {
        if (hit.kind === 'joint') {
            world.select({kind: 'joint', id: hit.jointId})
        } else if (hit.boneId !== undefined) {
            world.select({kind: 'bone', id: hit.boneId})
        }
    }
    /* 拖拽互斥协调器：gizmo 拖拽进行中时骨骼指针跳过 */
    const dragCoordinator = createDragCoordinator()

    /* Gizmo 指针交互（先注册：命中 Gizmo 时优先消费事件） */
    const gizmoPointer = setupBoneGizmoPointer(world, camera, gizmo, history, cameraControl.setEnabled, dragCoordinator)
    renderer.domElement.addEventListener('pointerdown', gizmoPointer.handlePointerDown)
    window.addEventListener('pointermove', gizmoPointer.handlePointerMove)
    window.addEventListener('pointerup', gizmoPointer.handlePointerUp)
    /* pointercancel/失焦兜底：释放事件丢失时结束拖拽 */
    window.addEventListener('pointercancel', gizmoPointer.handlePointerCancel)
    window.addEventListener('blur', gizmoPointer.handlePointerCancel)

    /* 点击选中（画布内、Gizmo 未消费时） */
    const selectionPointer = setupBoneEditPointer(world, camera, renderer.domElement, onPicked, dragCoordinator)

    /* 左侧常驻视图/编辑面板 */
    const viewPanel = setupBoneViewPanel(world)

    /* 移动端底部触控操作条（贴合时间轴上沿，与 EditTouch 模式一致） */
    const touchSelected = ref(false)
    const touchEditEnabled = ref(world.getViewSettings().editEnabled)
    const touchCanUndo = ref(history.canUndo())
    const touchCanRedo = ref(history.canRedo())
    const touchInspectorOpen = ref(false)
    const touchTimelineOffset = ref(Math.round(timeline.container.getBoundingClientRect().height))
    const timelineObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => {
        touchTimelineOffset.value = Math.round(timeline.container.getBoundingClientRect().height)
    })
    timelineObserver?.observe(timeline.container)
    const touchBar = mountVue(BoneEditTouch, {
        selected: touchSelected,
        editEnabled: touchEditEnabled,
        canUndo: touchCanUndo,
        canRedo: touchCanRedo,
        inspectorOpen: touchInspectorOpen,
        timelineOffset: touchTimelineOffset,
        onTogglePlay: () => timeline.togglePlay(),
        onUndo: () => history.undo(),
        onRedo: () => history.redo(),
        onToggleEdit: () => {
            const next = !world.getViewSettings().editEnabled
            world.setViewSettings({editEnabled: next})
            touchEditEnabled.value = next
        },
        onToggleInspector: () => {
            if (!touchSelected.value) return
            touchInspectorOpen.value = !touchInspectorOpen.value
        },
        onClear: () => {
            world.select(undefined)
            touchInspectorOpen.value = false
        },
    })

    /** 退出清理：移除指针监听器 + 释放几何/材质 */
    const exit = (): void => {
        orientation.removeEventListener('change', reframe)
        timelineObserver?.disconnect()
        touchBar.unmount()
        selectionPointer.destroy()
        gizmoPointer.destroy()
        renderer.domElement.removeEventListener('pointerdown', gizmoPointer.handlePointerDown)
        window.removeEventListener('pointermove', gizmoPointer.handlePointerMove)
        window.removeEventListener('pointerup', gizmoPointer.handlePointerUp)
        window.removeEventListener('pointercancel', gizmoPointer.handlePointerCancel)
        window.removeEventListener('blur', gizmoPointer.handlePointerCancel)
        viewPanel.destroy()
        gizmo.dispose()
        timeline.destroy()
        const focus = world.getFocus()
        if (focus) world.remove(focus.id)
    }

    const updater = (dt: number): void => {
        cameraControl.update(dt)
        timeline.updater(dt)
        /* 动画播放器写入关节后，重建翅膜等骨骼驱动部件 */
        world.updater(dt)

        /** 更新 gizmo 位置/旋转跟随选中关节 */
        const selection = world.getSelection()
        const entity = world.getFocus()
        const viewSettings = world.getViewSettings()
        touchSelected.value = selection !== undefined
        if (selection === undefined) touchInspectorOpen.value = false
        touchEditEnabled.value = viewSettings.editEnabled
        touchCanUndo.value = history.canUndo()
        touchCanRedo.value = history.canRedo()
        let hasSelection = false
        if (selection !== undefined && selection.kind === 'joint' && entity !== undefined
            && viewSettings.editEnabled && viewSettings.showJoints) {
            entity.skeleton.updateWorldTransforms()
            const jointWorldPos = entity.skeleton.getWorldPosition(selection.id)
            const jointWorldQuat = entity.skeleton.getWorldRotation(selection.id)
            if (jointWorldPos !== undefined) {
                gizmo.group.position.copy(jointWorldPos)
                /** gizmo 每帧对齐关节当前旋转：圆弧实时反映旋转角度（拖拽中也跟随） */
                if (jointWorldQuat !== undefined) {
                    gizmo.group.quaternion.copy(jointWorldQuat)
                }
                const dist = camera.position.distanceTo(jointWorldPos)
                const scale = dist * GIZMO_SCALE_FACTOR
                gizmo.group.scale.setScalar(scale)
                hasSelection = true
            }
        }
        gizmo.setVisible(hasSelection)
        /** 每帧刷新 hover/选中高亮透明度 */
        gizmo.setHoverPart(gizmoPointer.getHoverPart(camera))
        gizmo.setActivePart(gizmoPointer.getActivePart())

        /** 每帧刷新面板（拖拽中实时同步数值；输入框聚焦时由 refreshValues 焦点保护跳过） */
        const panel = getCurrentPanel()
        panel?.update?.()
    }

    return {
        updater,
        setCameraOrientation: (yaw: number, pitch: number) => cameraControl.setOrientation(yaw, pitch),
        exit,
    }
}