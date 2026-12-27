import {Vector3} from 'three'
import type {CameraDistanceResolver} from '../../physics/camera_collision.ts'
import {CAMERA_ORBIT_CHORD_ERROR, PLAYER_CAMERA_ROTATE_BLOCK_EPS} from './constants.ts'

/** 分轴沿镜头圆弧扫球，首次碰墙即停。只裁剪角度，保持环绕半径。 */
export const createOrbitGuard = (resolve: CameraDistanceResolver) => {
    const start = new Vector3()
    const end = new Vector3()
    const delta = new Vector3()
    const point = (out: Vector3, center: Vector3, radius: number, yaw: number, pitch: number): void => {
        const horizontal = radius * Math.cos(pitch)
        out.set(horizontal * Math.sin(yaw), radius * Math.sin(pitch), horizontal * Math.cos(yaw)).add(center)
    }
    return (center: Vector3, radius: number, yaw: number, pitch: number, axis: 'yaw' | 'pitch', desired: number): number => {
        const from = axis === 'yaw' ? yaw : pitch
        if (from === desired || radius <= 0) return desired
        const arcRadius = axis === 'yaw' ? radius * Math.cos(pitch) : radius
        if (arcRadius <= CAMERA_ORBIT_CHORD_ERROR) return desired
        // 单次输入最多检查一整圈，避免异常大鼠标位移产生无界查询。
        const angle = Math.sign(desired - from) * Math.min(Math.abs(desired - from), Math.PI * 2)
        const maxStep = 2 * Math.acos(1 - CAMERA_ORBIT_CHORD_ERROR / arcRadius)
        const count = Math.ceil(Math.abs(angle) / maxStep)
        const step = angle / count
        point(start, center, radius, yaw, pitch)
        for (let i = 0; i < count; i++) {
            const next = from + (i + 1) * step
            point(end, center, radius, axis === 'yaw' ? next : yaw, axis === 'pitch' ? next : pitch)
            const length = delta.subVectors(end, start).length()
            if (length === 0) continue
            delta.multiplyScalar(1 / length)
            const travel = resolve(start.x, start.y, start.z, delta.x, delta.y, delta.z, length)
            if (travel < length) {
                const fraction = Math.max(0, travel - PLAYER_CAMERA_ROTATE_BLOCK_EPS) / length
                return from + (i + fraction) * step
            }
            start.copy(end)
        }
        return desired
    }
}
