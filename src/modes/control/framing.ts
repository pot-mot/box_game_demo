import {MathUtils, Vector3, type PerspectiveCamera} from 'three'
import {FRAMING as F} from './constants.ts'

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))

/** 按站姿参考高度换算，不随角色蹲伏、翻滚或镜头俯仰抽动。 */
export const framingDistance = (height: number, fov: number, ratio: number, referencePitch = 0): number => {
    const slope = Math.cos(referencePitch) / (Math.tan(MathUtils.degToRad(fov) / 2) * ratio)
    return height * (slope + Math.hypot(slope, 2 * Math.sin(referencePitch))) / 4
}

/** 平移视窗，不移动环绕轨迹，也不改变投影比例。 */
export const createPlayerView = (camera: PerspectiveCamera) => {
    let applied = 0
    const set = (amount: number): void => {
        if (amount === applied) return
        applied = amount
        if (amount === 0) camera.clearViewOffset()
        else {
            const width = camera.aspect
            camera.setViewOffset(width, 1, -F.offsetX * width * amount, -F.offsetY * amount, width, 1)
        }
    }
    return {
        update: (focused: boolean, blend: number): void => {
            const goal = focused ? 0 : 1
            const next = MathUtils.lerp(applied, goal, blend)
            set(Math.abs(goal - next) < F.projectionEpsilon ? goal : next)
        },
        reset: () => set(0),
    }
}

export const createFraming = () => {
    let exploration: number = F.exploration
    let ratio = exploration
    let from = ratio
    let to = ratio
    let elapsed = 0
    let combatFraming = false
    let manualAt = -Infinity
    let previousForward = 0, previousSide = 0
    let heading: number | undefined
    const delta = new Vector3()
    const orbit = {yaw: 0, pitch: 0, distance: 0}
    const rightAxis = new Vector3()
    const upAxis = new Vector3()
    const backAxis = new Vector3()

    /** 锁定时只纠正玩家越出死区的分量，保留其他方向的跟随缓动。 */
    const constrainFollow = (camera: PerspectiveCamera, center: Vector3, target: Vector3,
        yaw: number, pitch: number, distance: number): void => {
        const m = camera.projectionMatrix.elements
        rightAxis.set(Math.cos(yaw), 0, -Math.sin(yaw))
        backAxis.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
        upAxis.crossVectors(backAxis, rightAxis)
        delta.subVectors(target, center)
        const depth = distance - delta.dot(backAxis)
        if (depth <= 0) {
            center.copy(target)
            return
        }
        const x = delta.dot(rightAxis)
        const y = delta.dot(upAxis)
        const maxX = depth / m[0]
        const maxY = depth / m[5]
        center.addScaledVector(rightAxis, x - MathUtils.clamp(x, (m[8] - F.width) * maxX, (m[8] + F.width) * maxX))
        center.addScaledVector(upAxis, y - MathUtils.clamp(y, (m[9] - F.height) * maxY, (m[9] + F.height) * maxY))
    }

    const zoom = (factor: number): void => {
        ratio = to = MathUtils.clamp(ratio / factor, F.min, F.max)
        from = ratio
        if (!combatFraming) exploration = ratio
    }
    const advance = (dt: number, engaged: boolean): number => {
        if (combatFraming !== engaged) {
            combatFraming = engaged
            from = ratio
            to = engaged ? F.combat : exploration
            elapsed = 0
        }
        elapsed = Math.min(F.transition, elapsed + dt)
        ratio = MathUtils.lerp(from, to, MathUtils.smoothstep(elapsed, 0, F.transition))
        return ratio
    }
    const manual = (now: number): void => {
        manualAt = now
        heading = undefined
    }
    /** 只在输入边沿记录世界方向，避免自动转动改变下一帧的移动目标。 */
    const steer = (forward: number, side: number, yaw: number, now: number): number | undefined => {
        if (forward !== previousForward || side !== previousSide) {
            previousForward = forward
            previousSide = side
            heading = forward > 0 && forward >= F.assistCos * Math.hypot(forward, side)
                && now - manualAt >= F.manualGrace ? yaw - Math.atan2(side, forward) : undefined
        }
        return heading
    }
    const follow = (center: Vector3, target: Vector3, height: number, airborne: boolean, dt: number): void => {
        if (center.distanceToSquared(target) > (height * F.snapHeights) ** 2) {
            center.copy(target)
            return
        }
        const band = airborne ? height * F.jumpBand : 0
        const y = MathUtils.clamp(center.y, target.y - band, target.y + band)
        const nextY = MathUtils.damp(center.y, y, F.verticalRate, dt)
        center.lerp(target, 1 - Math.exp(-F.followRate * dt))
        center.y = nextY
    }

    /** 投影到环绕相机的右、上、深度轴。仅修正越界轴，玩家始终是轨道中心。 */
    const frame = (camera: PerspectiveCamera, center: Vector3, aim: Vector3 | undefined,
        yaw: number, pitch: number, distance: number, dt: number): typeof orbit => {
        orbit.yaw = yaw
        orbit.pitch = pitch
        orbit.distance = distance
        if (!aim) {
            const step = F.assistSpeed * dt
            if (heading !== undefined) orbit.yaw += MathUtils.clamp(wrap(heading - yaw), -step, step)
            return orbit
        }
        heading = undefined
        delta.subVectors(aim, center)
        const radial = delta.x * Math.sin(yaw) + delta.z * Math.cos(yaw)
        const right = delta.x * Math.cos(yaw) - delta.z * Math.sin(yaw)
        const up = delta.y * Math.cos(pitch) - radial * Math.sin(pitch)
        const along = radial * Math.cos(pitch) + delta.y * Math.sin(pitch)
        /* 投影平移后左右、上下可用空间不相等。玩家位于下边界时，向下越界只能靠转动修正。 */
        const m = camera.projectionMatrix.elements
        const width = Math.max(0, F.width + Math.sign(right) * m[8]) / m[0]
        const height = Math.max(0, F.height + Math.sign(up) * m[9]) / m[5]
        const required = along + Math.max(
            width > F.projectionEpsilon ? Math.abs(right) / width : 0,
            height > F.projectionEpsilon ? Math.abs(up) / height : 0,
        )
        orbit.distance = MathUtils.clamp(required, distance, distance * F.maxPull)
        const depth = orbit.distance - along
        const k = 1 - Math.exp(-F.lockRate * dt)
        if (depth <= 0) {
            /* 目标已在相机后方，投影不可用。先沿最短弧绕至同侧。 */
            const horizontal = Math.hypot(delta.x, delta.z)
            if (horizontal > 0) orbit.yaw += wrap(Math.atan2(-delta.x, -delta.z) - yaw) * k
            const goal = MathUtils.clamp(Math.atan2(-delta.y, horizontal), -F.maxPitch, F.maxPitch)
            orbit.pitch = MathUtils.lerp(pitch, goal, k)
            return orbit
        }
        if (Math.abs(right) > width * depth) {
            const desired = Math.atan2(-delta.x, -delta.z)
            const excess = Math.atan2(Math.abs(right), depth) - Math.atan(width)
            const turn = wrap(desired - yaw)
            orbit.yaw += Math.sign(turn) * Math.min(Math.abs(turn), excess) * k
        }
        if (Math.abs(up) > height * depth) {
            const excess = Math.atan2(Math.abs(up), depth) - Math.atan(height)
            orbit.pitch = MathUtils.clamp(pitch - Math.sign(up) * excess * k, -F.maxPitch, F.maxPitch)
        }
        return orbit
    }
    return {zoom, advance, manual, steer, follow, constrainFollow, frame}
}
