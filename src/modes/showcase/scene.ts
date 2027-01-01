import {Scene, PerspectiveCamera} from 'three'
import type {WebGLRenderer} from 'three'
import {setupInfiniteGrid} from '../../render/grid.ts'
import {setupLighting} from '../../render/lighting.ts'
import {bindViewport} from '../../render/setup.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {createCameraControl, type CameraControl} from '../control/camera_control.ts'
import {CAMERA_FAR, CAMERA_FOV, CAMERA_NEAR} from './constants.ts'

/** 展示舞台基础件：独立场景 + 相机 + 灯光 + 无限网格 + 释放信号（不含相机控制，供玩家主控模块自持相机） */
export interface ShowcaseStage {
    readonly scene: Scene
    readonly camera: PerspectiveCamera
    /** 每帧调用：无限网格跟随相机（复用主场景 grid.ts） */
    readonly followGrid: () => void
    /** 控制默认无限网格地面显隐（聚焦单角色时隐藏，改用 1×1 验证地板） */
    readonly setGridVisible: (visible: boolean) => void
    /** 释放窗口级监听（resize） */
    readonly signal: AbortSignal
    readonly dispose: () => void
}

export interface ShowcaseScene extends ShowcaseStage {
    readonly orbit: CameraControl
}

/**
 * 展示舞台：自建独立 Three 场景 + 灯光（复用 render/lighting.ts）+ 无限网格地面，
 * 复用主页共享渲染器（同一 WebGL 上下文，不自启第二个渲染循环）。
 * 角色全部面向 +Z，默认相机位于 +Z 侧上方，即从正面观察攻击动作。
 */
export const setupShowcaseStage = (renderer: WebGLRenderer): ShowcaseStage => {
    const scene = new Scene()

    const camera = new PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR)

    const events = new AbortController()
    const updateLighting = setupLighting(scene, camera, renderer, events.signal)
    const updateGrid = setupInfiniteGrid(scene, camera, renderer, events.signal)
    const followGrid = (): void => {
        updateGrid()
        updateLighting()
    }

    bindViewport(camera, events.signal)

    const dispose = (): void => {
        events.abort()
    }

    return {scene, camera, followGrid, setGridVisible: updateGrid.setVisible, signal: events.signal, dispose}
}

/**
 * 展示场景：舞台 + **纯摄像机**控制器（`modes/control/camera_control.ts`），供相机类子模块使用。
 *
 * `keyboardFreeFlight` 控制 WASDZX 是否驱动相机自由飞行（缺省 true）；需要 WASD 驱动玩家的子模块
 * 应改用 `setupShowcaseStage` 并配合 `modes/control/player_control.ts`。
 */
export const setupShowcaseScene = (renderer: WebGLRenderer, keyboardFreeFlight = true): ShowcaseScene => {
    const stage = setupShowcaseStage(renderer)
    const orbit = createCameraControl(stage.camera, renderer.domElement, {
        pointerActions: MOUSE_ACTIONS_BY_MODE.showcase,
        keyboardFreeFlight,
        panEnabled: true,
        zoomEnabled: true,
        signal: stage.signal,
    })
    orbit.update(0)
    return {...stage, orbit}
}
