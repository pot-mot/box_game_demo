import {shallowRef} from 'vue'
import {type PerspectiveCamera} from 'three'
import {translate} from '../i18n/index.ts'
import {mountVue} from './mount.ts'
import CameraInfo, {type CameraInfoSnapshot} from './CameraInfo.vue'

const toDeg = (v: number): string => (v * 180 / Math.PI).toFixed(1)

export const setupCameraInfo = (camera: PerspectiveCamera): (() => void) => {
    const info = shallowRef<CameraInfoSnapshot>({pos: '', rot: '', zoom: ''})
    mountVue(CameraInfo, {info})

    return () => {
        const pos = translate({key: 'camera.pos', args: [camera.position.x.toFixed(2), camera.position.y.toFixed(2), camera.position.z.toFixed(2)]})
        const rot = translate({key: 'camera.rot', args: [toDeg(camera.rotation.x), toDeg(camera.rotation.y), toDeg(camera.rotation.z)]})
        const zoom = translate({key: 'camera.zoom', args: [camera.zoom.toFixed(2)]})
        const prev = info.value
        if (prev.pos !== pos || prev.rot !== rot || prev.zoom !== zoom) {
            info.value = {pos, rot, zoom}
        }
    }
}
