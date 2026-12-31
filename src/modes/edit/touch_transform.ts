import {Euler, MathUtils, Quaternion, Vector3, type PerspectiveCamera} from 'three'
import type {EntityInfoSource} from '../../entity/common/types/entity_info.ts'

export type Axis = 'x' | 'y' | 'z'
export type Transform = {mode: 'move'; axis: Axis | 'free'} | {mode: 'rotate'; axis: Axis}

export interface Selection {
    source: EntityInfoSource
    id: number
}

/** 在触点深度平行于屏幕拖动，始终从按下位置计算，取消时恢复原始变换。 */
export const beginTouchTransform = (
    target: {source: Pick<EntityInfoSource, 'getEntityList' | 'setTransform'>; id: number},
    point: Vector3, camera: PerspectiveCamera, viewport: Pick<DOMRect, 'width' | 'height'>, tool: Transform,
) => {
    const {source, id} = target
    const mesh = source.getEntityList().find(entry => entry.id === id)?.mesh
    if (!mesh) return
    const origin = mesh.position.clone()
    const rotation = mesh.quaternion.clone()
    const depth = -point.clone().applyMatrix4(camera.matrixWorldInverse).z
    const unit = 2 * depth * Math.tan(MathUtils.degToRad(camera.getEffectiveFOV()) / 2) / viewport.height
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
    const axis = new Vector3()
    if (tool.axis !== 'free') {
        axis[tool.axis] = 1
        axis.applyQuaternion(rotation)
    }
    const apply = (position: Vector3, orientation: Quaternion) => {
        const angles = new Euler().setFromQuaternion(orientation)
        source.setTransform(id, position, {
            x: MathUtils.radToDeg(angles.x), y: MathUtils.radToDeg(angles.y), z: MathUtils.radToDeg(angles.z),
        })
    }
    return {
        update(dx: number, dy: number) {
            if (tool.mode === 'rotate') {
                const angle = dx * Math.PI * 2 / Math.min(viewport.width, viewport.height)
                apply(origin, new Quaternion().setFromAxisAngle(axis, angle).multiply(rotation))
            } else {
                const offset = new Vector3()
                if (tool.axis === 'free') {
                    offset.addScaledVector(right, dx).addScaledVector(up, -dy)
                } else {
                    const x = axis.dot(right), y = axis.dot(up)
                    const length = Math.hypot(x, y)
                    // 轴几乎正对镜头时改用上下滑动，避免微小横向偏移放大。
                    offset.copy(axis).multiplyScalar(length < 0.1 ? -dy : (dx * x - dy * y) / length)
                }
                apply(offset.multiplyScalar(unit).add(origin), rotation)
            }
        },
        restore() { apply(origin, rotation) },
    }
}
