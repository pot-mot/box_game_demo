import {Scene, PerspectiveCamera, WebGLRenderer, AmbientLight, DirectionalLight} from 'three'
import type {RenderContext} from '../types/render.ts'
import {
    FOV, NEAR, FAR, CAMERA_Y,
} from './constants.ts'

/** 主场景负责共享画布，展示子场景只同步自己的相机。 */
export const bindViewport = (
    camera: PerspectiveCamera,
    signal: AbortSignal,
    renderer?: Pick<WebGLRenderer, 'setSize'>,
): void => {
    const resize = (): void => {
        const width = Math.max(1, window.innerWidth)
        const height = Math.max(1, window.innerHeight)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        renderer?.setSize(width, height)
    }
    resize()
    window.addEventListener('resize', resize, {signal})
}

/** 创建 Three.js 场景、相机、渲染器 */
export const createRenderContext = (parent: HTMLElement, signal: AbortSignal): RenderContext => {
    const scene = new Scene()
    const camera = new PerspectiveCamera(FOV, 1, NEAR, FAR)
    camera.position.y = CAMERA_Y
    camera.rotation.order = 'YXZ' // 先偏航、后俯仰，避免万向锁
    const renderer = new WebGLRenderer()
    bindViewport(camera, signal, renderer)
    // 避免行内画布在文字基线下方留白，撑出页面滚动条。
    renderer.domElement.style.display = 'block'
    renderer.domElement.tabIndex = 0
    renderer.domElement.style.outline = 'none'
    parent.appendChild(renderer.domElement)

    // 光照（供 MeshStandardMaterial 使用）
    scene.add(new AmbientLight(0xffffff, 0.6))
    const dirLight = new DirectionalLight(0xffffff, 1.2)
    dirLight.position.set(10, 15, 10)
    scene.add(dirLight)
    const fillLight = new DirectionalLight(0xffffff, 0.3)
    fillLight.position.set(-5, 5, -5)
    scene.add(fillLight)

    return {scene, camera, renderer}
}


