import {ACTOR_JUMP_HEIGHT} from './constants.ts'
import {Color, DirectionalLight, GridHelper, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer} from 'three'

/** 两个正交视角共用一个场景与 WebGL 上下文。 */
export const createPreviewStage = (canvas: HTMLCanvasElement, form: string | undefined) => {
    const renderer = new WebGLRenderer({canvas, antialias: true})
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const scene = new Scene()
    scene.background = new Color(0x39434b)
    const key = new DirectionalLight(0xffeed5, 2.3)
    key.position.set(-4, 7, 5)
    const grid = new GridHelper(6, 12, 0x897a64, 0x49545c)
    scene.add(grid, key, new HemisphereLight(0xeaf4ff, 0xb4aa98, 1.9))
    const single = new Scene()
    single.background = scene.background
    single.add(grid.clone(), key.clone(), new HemisphereLight(0xeaf4ff, 0xb4aa98, 1.9))
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 80)
    const height = form === 'wyvern' ? 4.6 : form === 'horse' ? 3.2 : form === 'wolf' ? 2.5 : 2.35
    const baseY = form === 'wyvern' ? 1.1 : form === 'horse' ? 0.85 : form === 'wolf' ? 0.51 : 0.76
    const draw = (view: 'front' | 'angle' | 'side', zoom: number, compare: boolean, distance: number, jumping = false) => {
        const lift = jumping ? ACTOR_JUMP_HEIGHT : 0
        const y = baseY + lift / 2
        const w = canvas.clientWidth, h = canvas.clientHeight
        if (!w || !h) return
        const half = Math.floor(w / 2)
        const ratio = half / h
        const center = distance ? distance * 0.5 : 0.2
        const width = distance ? distance + (form === 'wyvern' ? 3.6 : 2.1) : 0
        camera.top = Math.max(height + lift, height * 1.08 / ratio, width / ratio) / (2 * zoom)
        camera.bottom = -camera.top
        camera.right = camera.top * ratio
        camera.left = -camera.right
        camera.updateProjectionMatrix()
        renderer.setScissorTest(true)
        for (let i = 0; i < 2; i++) {
            renderer.setScissor(i * half, 0, i ? w - half : half, h)
            renderer.setViewport(i * half, 0, i ? w - half : half, h)
            const side = i && !compare ? view !== 'side' : view === 'side'
            const angle = !side && view === 'angle'
            if (side) camera.position.set(-7, y + 0.28, center)
            else camera.position.set(angle ? -5 : 0, y + (angle ? 2.5 : 0.5), center + 7 + distance / 2)
            camera.lookAt(0, y, center)
            renderer.render(compare && !i ? single : scene, camera)
        }
    }
    const resize = () => renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    const dispose = () => {
        grid.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
    }
    return {scene, single, resize, draw, dispose}
}
