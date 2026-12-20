import {Box3, Mesh, OrthographicCamera, Vector3} from 'three'
import {expect, it} from 'vitest'
import {BODY_FORMS, HUMANOID_BODY_FORM_ID} from '../../../entity/character/body_form/index.ts'
import {framePreview, previewZoom} from './preview.ts'
import {
    PREVIEW_CAMERA_DISTANCE, PREVIEW_CREATURE_YAW, PREVIEW_HEIGHT, PREVIEW_HEIGHT_FILL,
    PREVIEW_HUMANOID_YAW, PREVIEW_WIDTH, PREVIEW_WIDTH_FILL, SLOT_WIDTH,
} from './constants.ts'

it('连续滚轮缩放严格限制在 0.5 到 1.5', () => {
    let zoom = 1
    for (let i = 0; i < 20; i++) zoom = previewZoom(zoom, 1)
    expect(zoom).toBe(0.5)
    for (let i = 0; i < 20; i++) zoom = previewZoom(zoom, -1)
    expect(zoom).toBe(1.5)
})

it('各体形初始化缩放为 1，人形留出上下空间，其他体形充分利用栏间宽度', () => {
    const camera = new OrthographicCamera()
    const center = new Vector3()
    for (const form of Object.values(BODY_FORMS)) {
        const model = form.createModel({speed: 3, jumpHeight: 2, scale: 1}, 0)
        try {
            for (const mesh of model.colliderMeshes) mesh.visible = false
            const human = form.id === HUMANOID_BODY_FORM_ID
            const yaw = human ? PREVIEW_HUMANOID_YAW : PREVIEW_CREATURE_YAW
            camera.zoom = 1.5
            framePreview(model.group, yaw, camera, center)
            expect(camera.zoom).toBe(1)
            camera.position.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(PREVIEW_CAMERA_DISTANCE).add(center)
            camera.lookAt(center)
            camera.updateMatrixWorld()
            const bounds = new Box3()
            const vertex = new Vector3()
            model.group.traverseVisible(node => {
                if (!(node instanceof Mesh)) return
                const positions = node.geometry.getAttribute('position')
                for (let i = 0; i < positions.count; i++) {
                    bounds.expandByPoint(vertex.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld).project(camera))
                }
            })
            expect(bounds.min.x).toBeCloseTo(-bounds.max.x)
            expect(bounds.min.y).toBeCloseTo(-bounds.max.y)
            if (human) expect(bounds.max.y * PREVIEW_HEIGHT).toBeCloseTo(PREVIEW_HEIGHT_FILL * PREVIEW_HEIGHT)
            else expect(bounds.max.x * PREVIEW_WIDTH, form.id).toBeCloseTo((PREVIEW_WIDTH - 2 * SLOT_WIDTH) * PREVIEW_WIDTH_FILL)
        } finally {
            model.dispose()
        }
    }
})
