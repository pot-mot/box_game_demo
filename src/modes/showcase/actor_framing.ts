import {Box3, Matrix4, Mesh, Vector3, type Object3D, type PerspectiveCamera} from 'three'

/** 场景在当前面板之间的可见矩形，单位为 CSS 像素。 */
export interface StageFrame {
    left: number
    top: number
    width: number
    height: number
    viewportWidth: number
    viewportHeight: number
}

export const stageFrame = (width: number, height: number, controls: DOMRect, detail: DOMRect,
    safe: Pick<DOMRect, 'top' | 'right' | 'bottom'>): StageFrame => {
    const portrait = height > width
    const showDetail = detail.width > 0
    const stacked = showDetail && detail.left < controls.right
    const left = portrait ? controls.left : Math.max(controls.right, stacked ? detail.right : 0)
    const right = !portrait && showDetail && !stacked ? detail.left : width - safe.right
    const top = portrait ? controls.bottom : safe.top
    const bottom = portrait && showDetail ? detail.top : height - safe.bottom
    return {left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top),
        viewportWidth: width, viewportHeight: height}
}

/** 只测量当前角色模型。排除名字精灵、场景特效和其它角色。 */
export const createActorFraming = (camera: PerspectiveCamera) => {
    const envelope = new Box3(), meshBox = new Box3(), viewBox = new Box3()
    const center = new Vector3(), half = new Vector3()
    const rotation = new Matrix4()
    let frame: StageFrame | undefined
    const include = (node: Object3D) => {
        if (!(node instanceof Mesh) || !node.layers.test(camera.layers)) return
        const geometry = node.geometry
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        envelope.union(meshBox.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld))
    }
    const reset = () => {
        envelope.makeEmpty()
        frame = undefined
        camera.clearViewOffset()
    }
    const fit = (model: Object3D, area: StageFrame) => {
        if (frame !== area) {
            frame = area
            const {left, top, width, height, viewportWidth: w, viewportHeight: h} = area
            camera.setViewOffset(w, h, (w - width) / 2 - left, (h - height) / 2 - top, w, h)
        }
        // 保留本次动作已达到的外沿，避免随呼吸、收翼或收招反复推拉镜头。
        model.updateWorldMatrix(true, true)
        model.traverseVisible(include)
        envelope.getCenter(center)
        rotation.makeRotationFromQuaternion(camera.quaternion).transpose()
        viewBox.copy(envelope).applyMatrix4(rotation).getSize(half).multiplyScalar(0.5)
        const tan = Math.tan(camera.getEffectiveFOV() * Math.PI / 360)
        // 在最近的包围盒面上也要容纳宽高，并留出动作边缘的余量。
        const distance = half.z + 1.1 * area.viewportHeight / tan * Math.max(half.x / area.width, half.y / area.height)
        return {center, distance}
    }
    return {fit, reset}
}
