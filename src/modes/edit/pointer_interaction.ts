import {Plane, Raycaster, Vector2, Vector3, Euler, type PerspectiveCamera, type WebGLRenderer, type Object3D} from 'three'
import type {SpawnMode} from '../../types/spawnMode.ts'
import type {EntityInfoSource} from '../../entity/common/types/entity_info.ts'
import {setupEditTouch} from './edit_touch.ts'
import type {Selection} from './touch_transform.ts'
import {GROUND_Y} from '../../physics/constants.ts'
import {SPAWN_DIST, CLICK_THRESHOLD} from './constants.ts'
import {getInputRegistry} from '../../input/registry.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {focusPanel} from '../../ui/entity_control_panel.ts'
import {alignSpawnPosition} from './spawn_alignment.ts'
import type {TransformGizmo, DragState, GizmoPartType} from './transform_gizmo.ts'

/** 命中对象 → 实体：直接匹配，或沿父节点向上匹配（建筑 chunk 网格的实体是父 Group） */
const findEntityByHit = (source: EntityInfoSource, hitObject: Object3D): {id: number} | undefined => {
    const list = source.getEntityList()
    let node: Object3D | null = hitObject
    while (node !== null) {
        const found = list.find(entry => entry.mesh === node)
        if (found) return found
        node = node.parent
    }
    return undefined
}

/**
 * 指针交互（左键选中 + 「生成物体」绑定生成）。
 * 生成键取自操作设置中的「生成物体」绑定（默认 Ctrl+左键，可改为其它鼠标键或键盘键）。
 * 返回 setEnabled 控制开关，用于编辑/游玩模式切换。
 */
export const setupPointerInteraction = (
    camera: PerspectiveCamera,
    renderer: WebGLRenderer,
    sources: EntityInfoSource[],
    getSpawnMode: () => SpawnMode,
    gizmo?: TransformGizmo,
    setOrbitEnabled?: (v: boolean) => void,
    signal?: AbortSignal,
    onGeneratorTrigger?: (mode: 'diorama_generator' | 'brawl_generator', position: Vector3) => void,
): {
    setEnabled: (v: boolean) => void
    syncSelection: (source?: EntityInfoSource, id?: number) => void
    isDragging: () => boolean
    getHoverPart: (camera: PerspectiveCamera) => GizmoPartType | undefined
    getActivePart: () => GizmoPartType | undefined
    destroy: () => void
} => {
    const sourcesByType = new Map(sources.map(s => [s.type, s]))
    const input = getInputRegistry()
    const raycaster = new Raycaster()
    const groundPlane = new Plane(new Vector3(0, 1, 0), -GROUND_Y)
    const pointer = new Vector2()
    let pointerDownPos = {x: 0, y: 0}
    /** 最近一次 pointerdown 是否发生在 canvas 内（window 上的 pointerup 据此过滤外部点击） */
    let downInside = false
    /** 最近一次 pointerdown 是否被本模式其它指针动作占用（用于 pointerup 跳过选中/清空流程） */
    let actionPointerDown = false
    /** 最近一次指针屏幕坐标（hover 检测用，无拖拽时也更新） */
    let lastPointer = {x: NaN, y: NaN}
    let enabled = true
    let dragState: DragState | undefined
    const dragRaycaster = new Raycaster()

    /** 中断拖拽：pointercancel / 窗口失焦时兜底清理，防止 dragState 残留 */
    const cancelDrag = (): void => {
        if (dragState === undefined) return
        dragState = undefined
        setOrbitEnabled?.(true)
    }

    const handlePointerDown = (e: PointerEvent) => {
        if (!enabled) return
        if (e.pointerType === 'touch') return
        renderer.domElement.focus()
        /** 被本模式「修饰键+鼠标」的其它动作覆盖的按键（如「生成物体」= Ctrl+左键）不参与选中/清空流程 */
        if (input.isMouseButtonOverridden(e.button, MOUSE_ACTIONS_BY_MODE.edit)) {
            actionPointerDown = true
            downInside = false
            return
        }
        actionPointerDown = false
        /** 仅左键按下标记 canvas 内起点（右键/中键不参与选中流程） */
        downInside = e.button === 0
        if (e.button === 0) {
            pointerDownPos = {x: e.clientX, y: e.clientY}
            /** 检查是否点击了 gizmo 部件 */
            if (gizmo) {
                pointer.set(
                    (e.clientX / window.innerWidth) * 2 - 1,
                    -(e.clientY / window.innerHeight) * 2 + 1,
                )
                dragRaycaster.setFromCamera(pointer, camera)
                const partType = gizmo.hitTest(dragRaycaster)
                if (partType) {
                    /** 找到当前选中的实体 */
                    for (const source of sources) {
                        const selId = source.getSelectedId()
                        if (selId !== undefined) {
                            const entity = source.getEntityList().find(e => e.id === selId)
                            if (entity) {
                                const worldPos = entity.mesh.position.clone()
                                const worldQuat = entity.mesh.quaternion.clone()
                                dragState = gizmo.startDrag(
                                    partType, worldPos, worldQuat,
                                    {
                                        onTranslate: (newPos) => {
                                            const rot = entity.mesh.rotation
                                            source.setTransform(selId,
                                                {x: newPos.x, y: newPos.y, z: newPos.z},
                                                {x: rot.x * 180 / Math.PI, y: rot.y * 180 / Math.PI, z: rot.z * 180 / Math.PI},
                                            )
                                        },
                                        onRotate: (newQuat) => {
                                            const euler = new Euler().setFromQuaternion(newQuat, 'XYZ')
                                            /** 实时读取当前位置（避免捕获过期快照） */
                                            const curPos = entity.mesh.position
                                            source.setTransform(selId,
                                                {x: curPos.x, y: curPos.y, z: curPos.z},
                                                {x: euler.x * 180 / Math.PI, y: euler.y * 180 / Math.PI, z: euler.z * 180 / Math.PI},
                                            )
                                        },
                                    },
                                    camera, dragRaycaster,
                                )
                                if (dragState) {
                                    setOrbitEnabled?.(false)
                                    return
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    const handlePointerUp = (e: PointerEvent) => {
        if (e.pointerType === 'touch') return
        if (!enabled) return
        /** 指针动作按键的抬起不参与选中/清空（动作已在 pointerdown 完成） */
        if (actionPointerDown) {
            actionPointerDown = false
            downInside = false
            return
        }
        if (e.button !== 0) return
        /* canvas 外的点击（面板按钮等）不参与选中/清空逻辑 */
        if (!downInside) {
            downInside = false
            return
        }
        downInside = false
        /** 如果正在拖拽 gizmo，结束拖拽 */
        if (dragState) {
            dragState = undefined
            setOrbitEnabled?.(true)
            return
        }
        const dx = e.clientX - pointerDownPos.x
        const dy = e.clientY - pointerDownPos.y
        if (Math.sqrt(dx * dx + dy * dy) > CLICK_THRESHOLD) return

        select(pick(e.clientX, e.clientY))
    }

    const hitsAt = (x: number, y: number) => {
        const bounds = renderer.domElement.getBoundingClientRect()
        pointer.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2)
        raycaster.setFromCamera(pointer, camera)
        return raycaster.intersectObjects(sources.flatMap(source => source.getMeshes()), false)
    }

    const pick = (x: number, y: number) => {
        const hit = hitsAt(x, y)[0]
        if (!hit) return
        for (const source of sources) {
            const entity = findEntityByHit(source, hit.object)
            if (entity) return {source, id: entity.id, point: hit.point}
        }
    }

    const select = (target?: Selection) => {
        sources.forEach(source => source.select(undefined))
        if (target) target.source.select(target.id)
        focusPanel(target?.source.panel)
        touch.syncSelection(target?.source, target?.id)
    }

    /** 在给定屏幕坐标处生成一个当前类型的实体（或触发生成器对话框） */
    const spawnAtScreen = (clientX: number, clientY: number, selectNew = false): void => {
        const mode = getSpawnMode()
        const isGenerator = mode === 'diorama_generator' || mode === 'brawl_generator'
        const source = isGenerator ? undefined : sourcesByType.get(mode)
        if (!isGenerator && !source) return

        const hits = hitsAt(clientX, clientY)
        let spawnPos: Vector3

        if (isGenerator) {
            // 生成器以点击处为原点。空场景的网格没有拾取网格体，按真实地面求交。
            spawnPos = hits[0]?.point ?? raycaster.ray.intersectPlane(groundPlane, new Vector3())
                ?? raycaster.ray.at(SPAWN_DIST, new Vector3())
        } else if (hits.length > 0 && hits[0].distance <= SPAWN_DIST) {
            spawnPos = hits[0].point
        } else {
            spawnPos = new Vector3()
            raycaster.ray.at(SPAWN_DIST, spawnPos)
        }

        /* 生成坐标按模式对齐：角色 / 交互物 0.5 格，其余 1 格；命中与射线远点共用此路径 */
        const [x, y, z] = alignSpawnPosition(mode, spawnPos.x, spawnPos.y, spawnPos.z)
        if (isGenerator) {
            onGeneratorTrigger?.(mode, new Vector3(x, y, z))
            return
        }
        if (!source) return
        const previous = selectNew ? new Set(source.getEntityList().map(entry => entry.id)) : undefined
        source.spawnAt(x, y, z)
        if (previous) {
            const created = source.getEntityList().find(entry => !previous.has(entry.id))
            if (created) select({source, id: created.id})
        }
    }

    const touch = setupEditTouch(renderer.domElement, camera, {
        pick, select, orbit: setOrbitEnabled,
        place: (x, y) => spawnAtScreen(x, y, true),
    }, signal)

    /** 「生成物体」绑定为鼠标键：在指针处生成（gizmo 拖拽中屏蔽，避免拖拽过程意外创建实体） */
    const handleSpawnPointerDown = (e: PointerEvent) => {
        if (!enabled || dragState) return
        if (e.pointerType === 'touch' || !input.matchesMouseButton('spawn_entity', e.button)) return
        e.preventDefault()
        spawnAtScreen(e.clientX, e.clientY)
    }

    /** 「生成物体」绑定为键盘键：在最后记录的指针位置生成（指针从未进入画布时取屏幕中心） */
    const handleSpawnKey = () => {
        if (!enabled || dragState) return
        if (Number.isNaN(lastPointer.x)) {
            spawnAtScreen(window.innerWidth / 2, window.innerHeight / 2)
        } else {
            spawnAtScreen(lastPointer.x, lastPointer.y)
        }
    }

    /** 屏蔽画布右键菜单（生成改由「生成物体」绑定在 pointerdown 触发） */
    const handleContextMenu = (e: MouseEvent) => {
        if (!enabled) return
        e.preventDefault()
    }

    const handlePointerMove = (e: PointerEvent) => {
        if (e.pointerType === 'touch') return
        /** 始终记录指针位置供 hover 检测 */
        lastPointer = {x: e.clientX, y: e.clientY}
        if (!dragState || !gizmo) return
        e.preventDefault()
        pointer.set(
            (e.clientX / window.innerWidth) * 2 - 1,
            -(e.clientY / window.innerHeight) * 2 + 1,
        )
        dragRaycaster.setFromCamera(pointer, camera)
        gizmo.updateDrag(dragState, camera, dragRaycaster)
    }

    /** 每帧调用：检测鼠标悬停的 gizmo 部件（拖拽中不检测） */
    const getHoverPart = (cam: PerspectiveCamera): GizmoPartType | undefined => {
        /* 鼠标从未移动时不检测，避免屏幕中心哨兵射线误命中 */
        if (!gizmo || dragState || Number.isNaN(lastPointer.x)) return undefined
        pointer.set(
            (lastPointer.x / window.innerWidth) * 2 - 1,
            -(lastPointer.y / window.innerHeight) * 2 + 1,
        )
        dragRaycaster.setFromCamera(pointer, cam)
        return gizmo.hitTest(dragRaycaster)
    }

    /** 每帧调用：当前拖拽中的部件 */
    const getActivePart = (): GizmoPartType | undefined => dragState?.partType

    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointerdown', handleSpawnPointerDown)
    /* move/up 注册到 window：拖拽拖出 canvas 后仍能跟踪与结束 */
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointermove', handlePointerMove)
    /* pointercancel/失焦兜底：释放事件丢失时结束拖拽，防止幽灵拖拽与相机锁死 */
    window.addEventListener('pointercancel', cancelDrag)
    window.addEventListener('blur', cancelDrag)
    renderer.domElement.addEventListener('contextmenu', handleContextMenu)
    /* 键盘绑定「生成物体」时按动作回调触发 */
    input.onActionDown('spawn_entity', handleSpawnKey)

    return {
        setEnabled: (v: boolean) => {
            enabled = v
            touch.setEnabled(v)
            if (!v) {
                downInside = actionPointerDown = false
                cancelDrag()
            }
        },
        syncSelection: touch.syncSelection,
        isDragging: () => dragState !== undefined || touch.isDragging(),
        getHoverPart,
        getActivePart,
        destroy: () => {
            cancelDrag()
            touch.destroy()
            renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
            renderer.domElement.removeEventListener('pointerdown', handleSpawnPointerDown)
            window.removeEventListener('pointerup', handlePointerUp)
            window.removeEventListener('pointermove', handlePointerMove)
            window.removeEventListener('pointercancel', cancelDrag)
            window.removeEventListener('blur', cancelDrag)
            renderer.domElement.removeEventListener('contextmenu', handleContextMenu)
        },
    }
}
