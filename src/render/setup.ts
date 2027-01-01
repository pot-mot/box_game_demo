import {Scene, PerspectiveCamera, WebGLRenderer} from 'three'
import {setupEffectPrograms} from './effect_programs.ts'
import {retainGrid} from './grid.ts'
import {selectLighting} from './lighting.ts'
import type {RenderContext} from '../types/render.ts'
import {
    FOV, NEAR, FAR, CAMERA_Y,
} from './constants.ts'

/** 主场景负责共享画布，展示子场景只同步自己的相机。 */
export const bindViewport = (
    camera: PerspectiveCamera,
    signal: AbortSignal,
    renderer?: Pick<WebGLRenderer, 'setSize'> & {setPixelRatio?: (value: number) => void},
): void => {
    const resize = (): void => {
        const width = Math.max(1, window.innerWidth)
        const height = Math.max(1, window.innerHeight)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        renderer?.setPixelRatio?.(Math.min(window.devicePixelRatio || 1, 2))
        renderer?.setSize(width, height)
    }
    resize()
    window.addEventListener('resize', resize, {signal})
}

/** 页面级宿主持有主画布与程序缓存。模式只借用渲染器，各自管理场景与相机。 */
export const createRenderHost = (parent: HTMLElement) => {
    const renderer = new WebGLRenderer({powerPreference: 'high-performance'})
    const lifetime = new AbortController()
    const prepareEffects = setupEffectPrograms(renderer, lifetime.signal)
    retainGrid(renderer, lifetime.signal)
    const canvas = renderer.domElement
    // Three r185 在最后一个材质释放时移除程序。换场景前为每个内建程序保留一份页面引用，
    // 不持有材质、场景或贴图。自定义着色器的编号随源码释放而失效，交由其材质维护。
    const retained = new Set<NonNullable<typeof renderer.info.programs>[number]>()
    const retainPrograms = (): void => {
        for (const program of renderer.info.programs ?? []) {
            if (retained.has(program) || /^\d+,/.test(program.cacheKey)) continue
            program.usedTimes++
            retained.add(program)
        }
    }
    canvas.addEventListener('webglcontextrestored', () => retained.clear(), {signal: lifetime.signal})
    canvas.tabIndex = 0
    canvas.style.outline = 'none'
    canvas.style.display = 'block'

    const open = (signal: AbortSignal): RenderContext => {
        selectLighting(renderer, 'sunny')
        parent.appendChild(canvas)
        signal.addEventListener('abort', () => {
            renderer.setRenderTarget(null)
            renderer.setScissorTest(false)
            renderer.renderLists.dispose()
            canvas.remove()
        }, {once: true})
        return createRenderContext(renderer, signal)
    }

    const dispose = (): void => {
        lifetime.abort()
        for (const program of retained) {
            if (--program.usedTimes === 0) program.destroy()
        }
        retained.clear()
        renderer.dispose()
    }
    return {open, prepareEffects, retainPrograms, dispose}
}

const createRenderContext = (renderer: WebGLRenderer, signal: AbortSignal): RenderContext => {
    const scene = new Scene()
    const camera = new PerspectiveCamera(FOV, 1, NEAR, FAR)
    camera.position.y = CAMERA_Y
    camera.rotation.order = 'YXZ' // 先偏航、后俯仰，避免万向锁
    bindViewport(camera, signal, renderer)

    return {scene, camera, renderer}
}


