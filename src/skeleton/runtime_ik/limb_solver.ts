import {Quaternion, Vector3, type Group} from 'three'
import type {RuntimeLimbChain} from './types.ts'
import {IK_EPSILON, IK_ITERATIONS, IK_TOLERANCE_SQ, MAX_CONTACT_TILT} from './constants.ts'

/** 目标是接触中心的世界位置。只旋转关节，保留作者骨长和扭转。 */
export const createRuntimeLimbChain = (
    id: string, joints: readonly Group[], end: Group, contactOffset: Vector3, bendSign = 1,
): RuntimeLimbChain => {
    const last = joints.length - 1
    if (last < 2 || joints[last] !== end) throw new Error(`支撑链末端无效：${id}`)
    const points = joints.map(node => node.getWorldPosition(new Vector3()))
    const lengths = joints.slice(1).map((node, i) => {
        if (node.parent !== joints[i]) throw new Error(`支撑链断开：${id}`)
        const length = points[i].distanceTo(points[i + 1])
        if (!(length > IK_EPSILON)) throw new Error(`支撑链骨长无效：${id}`)
        return length
    })
    const reachableLength = lengths.reduce((a, b) => a + b, 0)
    const from = new Vector3(), to = new Vector3(), pole = new Vector3(), axis = new Vector3()
    const base = new Vector3(), target = new Vector3(), up = new Vector3(0, 1, 0)
    const local = new Quaternion(), parent = new Quaternion(), foot = new Quaternion()
    const initial = joints.map(j => j.quaternion.clone())
    const scale = end.getWorldScale(new Vector3()).x
    // 三段支撑链优先保持最末骨段相对足底的静止方向，防止近距离落地时腕、跗反折。
    const alignLast = (): boolean => {
        const [a, b, c] = lengths
        from.copy(end.position).normalize().applyQuaternion(foot)
        // 短末节伸展接近极限时逐渐顺着整条腿展开，避免球节固定朝下导致膝盖突然翻到另一侧。
        if (b > a) {
            // 长前臂收拢时，腕部逐渐向肘的外侧让开，避免两段距离小于骨长差后切换求解分支。
            const distance = base.distanceTo(target)
            const fold = Math.max(0, Math.min(1, (b - a + 1.6 * c - distance) / (1.6 * c)))
            pole.subVectors(points[1], base)
            pole.addScaledVector(axis, -pole.dot(axis))
            if (pole.lengthSq() < IK_EPSILON) pole.set(1, 0, 0).cross(axis)
            if (pole.lengthSq() < IK_EPSILON) pole.crossVectors(axis, up)
            pole.normalize()
            from.lerp(pole.negate(), fold * fold * (3 - 2 * fold)).normalize()
        } else {
            const distance = base.distanceTo(target)
            const cosine = (distance * distance + c * c - (a + b) ** 2) / (2 * distance * c)
            if (cosine > 0) {
                const tilt = 1 - from.dot(axis)
                const margin = Math.max(0, 1 - cosine)
                const factor = Math.sqrt(margin / (margin + tilt + IK_EPSILON))
                from.lerp(axis, 1 - factor).normalize()
            }
        }
        to.copy(target).addScaledVector(from, -c)
        const d = base.distanceTo(to)
        if (d < Math.abs(a - b) + IK_EPSILON || d > a + b) return false
        axis.subVectors(to, base).divideScalar(d)
        const along = (a * a - b * b + d * d) / (2 * d)
        // 长前臂保留肘部外展方向，短末肢按配置的弯曲半平面屈膝。
        if (b > a) pole.subVectors(points[1], base)
        else pole.set(0, 0, bendSign).applyQuaternion(foot)
        pole.addScaledVector(axis, -pole.dot(axis))
        if (pole.lengthSq() < IK_EPSILON) pole.set(1, 0, 0).cross(axis)
        if (pole.lengthSq() < IK_EPSILON) pole.crossVectors(axis, up)
        points[1].copy(base).addScaledVector(axis, along).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, a * a - along * along)))
        points[2].copy(to)
        points[3].copy(target)
        return true
    }
    const solve = (worldTarget: Vector3, worldNormal: Vector3, weight: number, alignDistal = false): void => {
        if (!(weight > 0) || !Number.isFinite(worldTarget.lengthSq() + worldNormal.lengthSq())) return
        const amount = Math.min(1, weight)
        // 连续父子链从末端刷新一次即可读取所有关节矩阵。
        end.updateWorldMatrix(true, false)
        for (let i = 0; i <= last; i++) {
            points[i].setFromMatrixPosition(joints[i].matrixWorld)
            if (amount < 1) initial[i].copy(joints[i].quaternion)
        }
        const rootParent = joints[0].parent
        if (rootParent) rootParent.matrixWorld.decompose(from, parent, to)
        else parent.identity()
        base.copy(points[0])
        // 将末端前向投影到水平面，保留偏航，再叠加坡度。
        end.matrixWorld.decompose(from, foot, to)
        from.set(0, 1, 0).applyQuaternion(foot)
        foot.premultiply(local.setFromUnitVectors(from, up))
        to.copy(worldNormal).normalize()
        if (to.y < Math.cos(MAX_CONTACT_TILT)) to.copy(up)
        foot.premultiply(local.setFromUnitVectors(up, to))
        target.copy(worldTarget).sub(from.copy(contactOffset).multiplyScalar(scale).applyQuaternion(foot))
        axis.subVectors(target, base)
        const distance = axis.length()
        if (distance < IK_EPSILON) return
        axis.divideScalar(distance)
        if (last === 2) {
            const [a, b] = lengths
            const d = Math.min(a + b, Math.max(Math.abs(a - b) + IK_EPSILON, distance))
            const along = (a * a - b * b + d * d) / (2 * d)
            // 用父节点的前向固定弯曲半平面，直腿过渡时不会翻膝。
            pole.set(0, 0, bendSign)
            pole.applyQuaternion(parent)
            pole.addScaledVector(axis, -pole.dot(axis))
            if (pole.lengthSq() < IK_EPSILON) pole.crossVectors(axis, up)
            if (pole.lengthSq() < IK_EPSILON) pole.set(1, 0, 0)
            points[1].copy(base).addScaledVector(axis, along).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, a * a - along * along)))
            points[2].copy(base).addScaledVector(axis, d)
        } else if (distance >= reachableLength) {
            for (let i = 1; i <= last; i++) points[i].copy(points[i - 1]).addScaledVector(axis, lengths[i - 1])
        } else if (!(alignDistal && last === 3 && alignLast())) {
            // 从原动作出发反向、正向交替保持各骨段长度。
            for (let pass = 0; pass < IK_ITERATIONS; pass++) {
                points[last].copy(target)
                for (let i = last - 1; i >= 0; i--) {
                    from.subVectors(points[i], points[i + 1]).normalize()
                    points[i].copy(points[i + 1]).addScaledVector(from, lengths[i])
                }
                points[0].copy(base)
                for (let i = 1; i <= last; i++) {
                    from.subVectors(points[i], points[i - 1]).normalize()
                    points[i].copy(points[i - 1]).addScaledVector(from, lengths[i - 1])
                }
                if (points[last].distanceToSquared(target) < IK_TOLERANCE_SQ) break
            }
            // 迭代预算耗尽时将三段链分为一段与末两段，在可达区间内解析闭合。
            if (last === 3 && points[last].distanceToSquared(target) > IK_TOLERANCE_SQ) {
                const a = lengths[0], b = lengths[1], c = lengths[2]
                const min = Math.max(Math.abs(b - c), Math.abs(distance - a), IK_EPSILON)
                const max = Math.min(b + c, distance + a)
                if (min <= max) {
                    const span = Math.max(min, Math.min(max, points[1].distanceTo(target)))
                    const x = (a * a + distance * distance - span * span) / (2 * distance)
                    pole.subVectors(points[1], base)
                    pole.addScaledVector(axis, -pole.dot(axis))
                    if (pole.lengthSq() < IK_EPSILON) pole.crossVectors(axis, up)
                    if (pole.lengthSq() < IK_EPSILON) pole.set(1, 0, 0)
                    points[1].copy(base).addScaledVector(axis, x).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, a * a - x * x)))
                    axis.subVectors(target, points[1]).normalize()
                    const y = (b * b + span * span - c * c) / (2 * span)
                    pole.subVectors(points[2], points[1])
                    pole.addScaledVector(axis, -pole.dot(axis))
                    if (pole.lengthSq() < IK_EPSILON) pole.crossVectors(axis, up)
                    if (pole.lengthSq() < IK_EPSILON) pole.set(1, 0, 0)
                    points[2].copy(points[1]).addScaledVector(axis, y).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, b * b - y * y)))
                    points[3].copy(target)
                }
            }
        }
        for (let i = 0; i < last; i++) {
            const joint = joints[i]
            from.copy(joints[i + 1].position).normalize().applyQuaternion(joint.quaternion)
            to.subVectors(points[i + 1], points[i]).normalize().applyQuaternion(local.copy(parent).invert())
            joint.quaternion.premultiply(local.setFromUnitVectors(from, to)).normalize()
            parent.multiply(joint.quaternion)
        }
        end.quaternion.copy(parent.invert().multiply(foot))
        if (amount < 1) {
            for (let i = 0; i <= last; i++) joints[i].quaternion.slerp(initial[i], 1 - amount)
        }
    }
    return {id, joints, end, contactOffset, reachableLength, solve}
}
