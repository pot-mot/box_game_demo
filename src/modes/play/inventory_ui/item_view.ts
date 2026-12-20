import {AmbientLight, Box3, DirectionalLight, OrthographicCamera, Scene, Vector3, WebGLRenderer} from 'three'
import type {ItemDef} from '../../../inventory/items.ts'
import {ITEM_CAMERA_Z, ITEM_HOVER_ANGLE, ITEM_IMAGE_SIZE, ITEM_LIGHT} from './constants.ts'
import {createItemModel, type ItemModel} from './silhouette.ts'

/** 所有格子共享离屏场景，按可见性和鼠标事件重绘，不启动独立帧循环。 */
const createStudio = () => {
    const renderer = new WebGLRenderer({alpha: true, antialias: true})
    renderer.setSize(ITEM_IMAGE_SIZE, ITEM_IMAGE_SIZE, false)
    const scene = new Scene()
    const camera = new OrthographicCamera(-1, 1, 1, -1)
    const key = new DirectionalLight(ITEM_LIGHT.color, ITEM_LIGHT.key)
    key.position.set(-3, 5, 4)
    const fill = new DirectionalLight(ITEM_LIGHT.color, ITEM_LIGHT.fill)
    fill.position.set(4, 1, -2)
    scene.add(key, fill, new AmbientLight(ITEM_LIGHT.color, ITEM_LIGHT.ambient))
    const bounds = new Box3()
    const size = new Vector3()
    const draw = (model: ItemModel, canvas: HTMLCanvasElement, yaw: number): void => {
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        model.group.rotation.y = yaw
        bounds.setFromObject(model.group, true).getSize(size)
        const extent = Math.max(size.x, size.y)
        if (extent <= 0) return
        const width = Math.max(1, Math.ceil(ITEM_IMAGE_SIZE * size.x / extent))
        const height = Math.max(1, Math.ceil(ITEM_IMAGE_SIZE * size.y / extent))
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        ctx.clearRect(0, 0, width, height)
        bounds.getCenter(camera.position)
        camera.position.z += ITEM_CAMERA_Z
        camera.zoom = 2 / extent
        camera.updateProjectionMatrix()
        scene.add(model.group)
        try {
            renderer.render(scene, camera)
            ctx.drawImage(renderer.domElement, (ITEM_IMAGE_SIZE - width) / 2, (ITEM_IMAGE_SIZE - height) / 2,
                width, height, 0, 0, width, height)
        } finally {
            scene.remove(model.group)
        }
    }
    return {draw, dispose: () => {
        renderer.dispose()
        renderer.forceContextLoss()
    }}
}

let studio: ReturnType<typeof createStudio> | undefined
let users = 0

/** 仅悬停时保留可旋转的模型，静止格子只保留最近一次渲染结果。 */
export const bindItemView = (canvas: HTMLCanvasElement, def: ItemDef): (() => void) => {
    const host = canvas.closest('.grid-piece, .sch-cat-cell') ?? canvas.parentElement
    const events = new AbortController()
    const {signal} = events
    let active: ItemModel | undefined
    let visible = false
    let disposed = false
    users++
    const draw = (yaw = 0): void => {
        if (!visible || typeof WebGL2RenderingContext === 'undefined') return
        studio ??= createStudio()
        active ??= createItemModel(def)
        studio.draw(active, canvas, yaw)
    }
    const release = (): void => {
        active?.dispose()
        active = undefined
    }
    const observer = new IntersectionObserver(entries => {
        if (disposed) return
        visible = entries[entries.length - 1].isIntersecting
        if (visible) draw()
        release()
    })
    observer.observe(canvas)
    host?.addEventListener('pointermove', event => {
        if (!(event instanceof PointerEvent) || event.buttons !== 0 || !visible) return
        const rect = host.getBoundingClientRect()
        if (rect.width > 0) draw(((event.clientX - rect.left) / rect.width - 0.5) * ITEM_HOVER_ANGLE)
    }, {signal})
    host?.addEventListener('pointerleave', () => {
        if (active) draw()
        release()
    }, {signal})
    return () => {
        disposed = true
        observer.disconnect()
        events.abort()
        release()
        if (--users === 0) {
            studio?.dispose()
            studio = undefined
        }
    }
}
