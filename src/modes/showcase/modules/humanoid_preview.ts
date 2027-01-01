import {Box3, Mesh, Vector3} from 'three'
import {ref} from 'vue'
import {mountVue} from '../../../ui/mount.ts'
import {V2_FRAMING} from '../constants.ts'
import type {ShowcaseModule} from '../module.ts'
import {setupShowcaseScene} from '../scene.ts'
import HumanoidPreview from './HumanoidPreview.vue'
import type {createPreviewBody, PreviewPose} from './preview_body.ts'

export const humanoidPreviewModule: ShowcaseModule = {
    id: 'humanoid_v2',
    title: 'showcase.module.humanoid_v2.title',
    description: 'showcase.module.humanoid_v2.desc',
    setup: ({renderer}) => {
        const stage = setupShowcaseScene(renderer, false)
        const {camera, orbit, scene} = stage
        const status = ref<'loading' | 'ready' | 'error'>('loading')
        let body: ReturnType<typeof createPreviewBody> | undefined
        let height = 0
        const frame = (preset: keyof typeof V2_FRAMING) => {
            orbit.setOrientation(0, 0)
            orbit.setDistance(height / (2 * V2_FRAMING[preset] * Math.tan(camera.fov * Math.PI / 360)))
        }
        const select = (pose: PreviewPose, elbow?: number) => body?.apply(pose, elbow)
        const panel = mountVue(HumanoidPreview, {status, frame, select})
        void import('./preview_body.ts').then(({createPreviewBody}) => {
            if (stage.signal.aborted) return
            body = createPreviewBody()
            scene.add(body.root)
            body.root.updateMatrixWorld(true)
            const box = new Box3()
            body.root.traverseVisible(node => {
                if (node instanceof Mesh) box.expandByObject(node, true)
            })
            height = box.max.y - box.min.y
            const center = box.getCenter(new Vector3())
            orbit.target.copy(center)
            orbit.setFollow(center)
            frame('explore')
            status.value = 'ready'
        }).catch(() => {
            if (!stage.signal.aborted) status.value = 'error'
        })
        return {
            isLoading: () => status.value === 'loading',
            updater: dt => {
                orbit.update(dt)
                stage.followGrid()
                renderer.render(scene, camera)
            },
            dispose: () => {
                stage.dispose()
                panel.unmount()
                body?.dispose()
            },
        }
    },
}
