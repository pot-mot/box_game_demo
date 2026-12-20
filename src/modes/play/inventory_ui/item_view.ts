import {AmbientLight, DirectionalLight, OrthographicCamera, Scene, WebGLRenderer} from 'three'
import type {ItemDef} from '../../../inventory/items.ts'
import {ITEM_CAMERA_Z, ITEM_TURN_SPEED, ITEM_IMAGE_SIZE, ITEM_LIGHT} from './constants.ts'
import {createItemModel} from './silhouette.ts'

type PreviewModel = ReturnType<typeof createItemModel>

/** 静态格子紧贴初始轮廓，详情用覆盖整圈旋转的固定视野，避免转动时缩放跳变。 */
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
    const draw = (model: PreviewModel, canvas: HTMLCanvasElement, yaw: number, rotatable: boolean): void => {
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        model.group.rotation.y = yaw
        const {size} = model
        const extent = Math.max(rotatable ? Math.hypot(size.x, size.z) : size.x, size.y)
        if (extent <= 0) return
        const width = rotatable ? ITEM_IMAGE_SIZE : Math.max(1, Math.ceil(ITEM_IMAGE_SIZE * size.x / extent))
        const height = rotatable ? ITEM_IMAGE_SIZE : Math.max(1, Math.ceil(ITEM_IMAGE_SIZE * size.y / extent))
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        ctx.clearRect(0, 0, width, height)
        camera.position.z = ITEM_CAMERA_Z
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

let rotatePreview: ((delta: number) => void) | undefined

/** 由主渲染循环推进，仅当前悬停的详情需要重绘。 */
export const updateItemPreview = (delta: number): void => {
    rotatePreview?.(delta)
}

export const bindItemView = (canvas: HTMLCanvasElement, def: ItemDef, rotatable = false): (() => void) => {
    let active: PreviewModel | undefined
    let visible = false
    let disposed = false
    let yaw = 0
    users++
    const draw = (): void => {
        if (!visible || typeof WebGL2RenderingContext === 'undefined') return
        studio ??= createStudio()
        active ??= createItemModel(def)
        studio.draw(active, canvas, yaw, rotatable)
    }
    const rotate = (delta: number): void => {
        yaw = (yaw + delta * ITEM_TURN_SPEED) % (2 * Math.PI)
        draw()
    }
    const enter = (): void => {
        rotatePreview = rotate
    }
    const stop = (): void => {
        if (rotatePreview === rotate) rotatePreview = undefined
        yaw = 0
        if (active && visible) draw()
        active?.dispose()
        active = undefined
    }
    const observer = new IntersectionObserver(entries => {
        if (disposed) return
        visible = entries[entries.length - 1].isIntersecting
        if (!visible) {
            stop()
            return
        }
        draw()
        if (rotatable && canvas.matches(':hover')) enter()
        if (rotatePreview !== rotate) {
            active?.dispose()
            active = undefined
        }
    })
    observer.observe(canvas)
    if (rotatable) {
        canvas.addEventListener('pointerenter', enter)
        canvas.addEventListener('pointerleave', stop)
    }
    return () => {
        disposed = true
        visible = false
        observer.disconnect()
        canvas.removeEventListener('pointerenter', enter)
        canvas.removeEventListener('pointerleave', stop)
        stop()
        if (--users === 0) {
            studio?.dispose()
            studio = undefined
        }
    }
}
