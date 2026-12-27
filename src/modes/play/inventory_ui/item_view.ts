import {AmbientLight, DirectionalLight, OrthographicCamera, Scene, WebGLRenderer} from 'three'
import type {ItemDef} from '../../../inventory/items.ts'
import {ITEM_BATCH_SIDE, ITEM_CAMERA_Z, ITEM_DRAW_BUDGET_MS, ITEM_TURN_SPEED, ITEM_IMAGE_SIZE, ITEM_LIGHT} from './constants.ts'
import {createItemModel} from './silhouette.ts'

type PreviewModel = ReturnType<typeof createItemModel>
interface StaticView {
    readonly canvas: HTMLCanvasElement
    readonly model: PreviewModel
}

/** 静态格子紧贴初始轮廓，详情用覆盖整圈旋转的固定视野，避免转动时缩放跳变。 */
const createStudio = () => {
    const renderer = new WebGLRenderer({alpha: true, antialias: true})
    const side = ITEM_BATCH_SIDE * ITEM_IMAGE_SIZE
    renderer.setSize(side, side, false)
    const scene = new Scene()
    const camera = new OrthographicCamera(-1, 1, 1, -1)
    const key = new DirectionalLight(ITEM_LIGHT.color, ITEM_LIGHT.key.intensity)
    key.position.set(...ITEM_LIGHT.key.position)
    const fill = new DirectionalLight(ITEM_LIGHT.color, ITEM_LIGHT.fill.intensity)
    fill.position.set(...ITEM_LIGHT.fill.position)
    scene.add(key, fill, new AmbientLight(ITEM_LIGHT.color, ITEM_LIGHT.ambient))
    camera.position.z = ITEM_CAMERA_Z
    const copy = (canvas: HTMLCanvasElement, x: number, y: number, width: number, height: number): void => {
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(renderer.domElement, x, y, width, height, 0, 0, width, height)
    }
    const draw = (model: PreviewModel, canvas: HTMLCanvasElement, yaw: number): void => {
        model.group.rotation.y = yaw
        const {size} = model
        const extent = Math.max(Math.hypot(size.x, size.z), size.y)
        if (extent <= 0) return
        renderer.setViewport(0, 0, ITEM_IMAGE_SIZE, ITEM_IMAGE_SIZE)
        camera.zoom = 2 / extent
        camera.updateProjectionMatrix()
        scene.add(model.group)
        try {
            renderer.render(scene, camera)
            copy(canvas, 0, side - ITEM_IMAGE_SIZE, ITEM_IMAGE_SIZE, ITEM_IMAGE_SIZE)
        } finally {
            scene.remove(model.group)
        }
    }

    // 静态图标共用一次正交投影和绘制。只变换图标专用的临时模型，不改变世界模型。
    const batchCamera = new OrthographicCamera(0, ITEM_BATCH_SIDE, ITEM_BATCH_SIDE, 0)
    batchCamera.position.z = ITEM_CAMERA_Z
    const imagePixels = (length: number): number =>
        Math.min(ITEM_IMAGE_SIZE, Math.max(1, Math.ceil(ITEM_IMAGE_SIZE * length)))
    const drawBatch = (views: readonly StaticView[]): void => {
        renderer.setViewport(0, 0, side, side)
        for (let i = 0; i < views.length; i++) {
            const {group, size} = views[i].model
            const extent = Math.max(size.x, size.y)
            if (extent <= 0) continue
            group.scale.setScalar(1 / extent)
            group.position.set(i % ITEM_BATCH_SIDE + 0.5, Math.floor(i / ITEM_BATCH_SIDE) + 0.5, 0)
            scene.add(group)
        }
        try {
            renderer.render(scene, batchCamera)
            for (const {model, canvas} of views) {
                const {size, group} = model
                if (group.parent !== scene) continue
                const width = imagePixels(size.x * group.scale.x)
                const height = imagePixels(size.y * group.scale.y)
                copy(canvas, group.position.x * ITEM_IMAGE_SIZE - width / 2,
                    side - group.position.y * ITEM_IMAGE_SIZE - height / 2, width, height)
            }
        } finally {
            for (const {model} of views) scene.remove(model.group)
        }
    }
    const dispose = (): void => {
        renderer.dispose()
        renderer.forceContextLoss()
    }
    return {draw, drawBatch, dispose}
}

let studio: ReturnType<typeof createStudio> | undefined
let users = 0

let rotatePreview: ((delta: number) => void) | undefined

// 格子挂载时即排队，可见性只决定先后顺序，滚回已画好的格子无需再次建模。
const batch: StaticView[] = []
const pending = new Map<HTMLCanvasElement, ItemDef>()
const priority = new Set<HTMLCanvasElement>()
let visibility: IntersectionObserver | undefined

const dequeue = (canvas: HTMLCanvasElement): void => {
    pending.delete(canvas)
    priority.delete(canvas)
    visibility?.unobserve(canvas)
    if (!pending.size) {
        visibility?.disconnect()
        visibility = undefined
    }
}

const enqueue = (canvas: HTMLCanvasElement, def: ItemDef): void => {
    pending.set(canvas, def)
    visibility ??= new IntersectionObserver(entries => {
        for (const entry of entries) {
            const target = entry.target
            if (!(target instanceof HTMLCanvasElement) || !pending.has(target)) continue
            if (entry.isIntersecting) priority.add(target)
            else priority.delete(target)
        }
    })
    visibility.observe(canvas)
}

/** 主循环优先更新悬停详情，再按预算绘制静态图标。 */
export const updateItemPreview = (delta: number): void => {
    rotatePreview?.(delta)
    if (!pending.size || !studio) return
    const deadline = performance.now() + ITEM_DRAW_BUDGET_MS
    try {
        do {
            const canvas = priority.values().next().value ?? pending.keys().next().value
            if (!canvas) break
            const def = pending.get(canvas)
            dequeue(canvas)
            if (def) batch.push({canvas, model: createItemModel(def)})
        } while (pending.size && batch.length < ITEM_BATCH_SIDE ** 2 && performance.now() < deadline)
        studio.drawBatch(batch)
    } finally {
        for (const {model} of batch) model.dispose()
        batch.length = 0
    }
}

export const bindItemView = (canvas: HTMLCanvasElement, def: ItemDef, rotatable = false): (() => void) => {
    // 创建渲染器会分配画布，只允许在组件绑定时执行。
    if (typeof WebGL2RenderingContext !== 'undefined') studio ??= createStudio()
    users++
    const release = (): void => {
        if (--users === 0) {
            studio?.dispose()
            studio = undefined
        }
    }
    if (!rotatable) {
        if (studio) enqueue(canvas, def)
        return () => {
            if (pending.has(canvas)) dequeue(canvas)
            // 清除上次的像素，避免复用格子等待下一批绘制时短暂显示旧物品。
            else if (studio) canvas.width = 0
            release()
        }
    }

    let active: PreviewModel | undefined
    let visible = false
    let disposed = false
    let yaw = 0
    const draw = (): void => {
        if (!visible || !studio) return
        active ??= createItemModel(def)
        studio.draw(active, canvas, yaw)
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
        if (canvas.matches(':hover')) enter()
        if (rotatePreview !== rotate) {
            active?.dispose()
            active = undefined
        }
    })
    observer.observe(canvas)
    canvas.addEventListener('pointerenter', enter)
    canvas.addEventListener('pointerleave', stop)
    return () => {
        disposed = true
        visible = false
        observer.disconnect()
        canvas.removeEventListener('pointerenter', enter)
        canvas.removeEventListener('pointerleave', stop)
        stop()
        release()
    }
}
