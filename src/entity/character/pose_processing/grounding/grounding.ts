import {Quaternion, Vector3} from 'three'
import {type PoseSubject, poseVelocity} from '../subject.ts'
import type {CreatureModel} from '../../appearance/types.ts'
import type {SupportDefinition} from '../../body_form/common/support.ts'
import type {SharedWorld} from '../../../../physics/world.ts'
import {createSupportProbe} from '../../../../physics/raycast.ts'
import type {RuntimeLimbChain} from '../../../../skeleton/runtime_ik/types.ts'
import {
    ANCHOR_HOLD_DISTANCE, ANCHOR_RELEASE_DISTANCE, BODY_RESPONSE, CONTACT_MARGIN, CONTACT_WIDTH, MAX_BODY_SHIFT, MAX_REACH_RATIO, MAX_TILT,
    IDLE_HOLD_RATIO, IDLE_RELEASE_STEPS, MAX_TWIST, MIN_NORMAL, PROBE_HEIGHT, RECHECK_INTERVAL, SUPPORT_ENTER, SUPPORT_EXIT,
    SWING_HEIGHT, SWING_LOOKAHEAD, STATIC_RECHECK_STEPS, STATIC_REUSE_DISTANCE,
} from '../constants.ts'

/** 步态足端目标：水平坐标为世界空间位置，lift 为相对地面的抬高量。 */
export interface GaitFootPath {
    x: number
    z: number
    lift: number
}

const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value))

/** 锚点以支撑刚体局部坐标保存。逻辑采样只依赖基础姿态，不读取视觉锁定。 */
export const createGrounding = (
    entity: PoseSubject, model: CreatureModel, shared: SharedWorld, chains: readonly RuntimeLimbChain[],
    definitions: readonly SupportDefinition[] = [], reachMargin = 0.006,
) => {
    const state = entity.state.support
    const scale = entity.state.config.scale
    const ray = createSupportProbe(shared, entity.body)
    const body = model.jointGroups.get('body')
    const pelvis = [model.jointGroups.get('pelvis')]
    const point = new Vector3(), local = new Vector3(), root = new Vector3(), target = new Vector3()
    const visualNormal = new Vector3()
    const rotation = new Quaternion(), inverse = new Quaternion(), offset = new Vector3()
    const samples = chains.map((_, i) => ({
        sole: definitions[i]?.sole, solved: false, lift: 0,
        holdDistance: definitions[i]?.holdDistance ?? ANCHOR_HOLD_DISTANCE,
        replant: definitions[i]?.replant,
        position: new Vector3(), normal: new Vector3(), handle: -1, valid: false,
        anchorNormal: new Vector3(), clearance: 0,
    }))
    const height = PROBE_HEIGHT * scale
    const probe = (p: Vector3) => ray(p.x, p.y + height, p.z, height * 2)
    const soleClearance = (i: number, center: Vector3, normal: Vector3): number => {
        const sample = samples[i]
        let clearance = 0
        for (let sign = -1; sign <= 1; sign += 2) {
            const span = sample.sole ? sample.sole[sign < 0 ? 0 : 1] : CONTACT_WIDTH
            offset.set(0, 0, span * scale).applyQuaternion(model.group.quaternion)
            local.copy(center).addScaledVector(offset, sign)
            const hit = probe(local)
            if (hit && hit.normalY >= MIN_NORMAL) {
                const error = hit.pointY - center.y + sign * offset.dot(normal) / normal.y
                if (error > CONTACT_MARGIN * scale && error < height) clearance = Math.max(clearance, error)
            }
        }
        return clearance
    }
    let tick = 0
    const updateBody = (dt: number, weights: Float32Array, groundedAttack = false, swing?: Float32Array, paths?: readonly GaitFootPath[], strikes?: Uint8Array): void => {
        tick++
        model.group.getWorldPosition(root)
        model.group.getWorldQuaternion(inverse).invert()
        let sum = 0, x = 0, z = 0, y = 0, xx = 0, zz = 0, xz = 0, xy = 0, zy = 0
        let slopeX = 0, slopeZ = 0, supports = 0
        let limit = MAX_BODY_SHIFT
        for (let i = 0; i < chains.length; i++) {
            const chain = chains[i], sample = samples[i]
            // 攻击肢下方地形只补充躯干坡度，不能成为承重锚点或限制抬腿。
            const striking = groundedAttack && (strikes ? !!strikes[i] : weights[i] === 0) && !!sample.sole
            const w = striking ? 1 : weights[i]
            sample.solved = false
            sample.lift = 0
            if (!(w > 0) && !paths) {
                sample.valid = false
                sample.clearance = 0
                continue
            }
            if (paths && !striking) point.set(paths[i].x, root.y, paths[i].z)
            else chain.end.localToWorld(point.copy(chain.contactOffset))
            if (striking) point.y = root.y
            // 仅复用默认静态地面。可破坏建筑、箱子、地形与平台逐步复检。
            const reuse = sample.valid && sample.handle === shared.groundBody.handle
                && (tick + i + entity.state.identity.id) % STATIC_RECHECK_STEPS !== 0
                && Math.abs(point.x - sample.position.x) < STATIC_REUSE_DISTANCE * scale
                && Math.abs(point.z - sample.position.z) < STATIC_REUSE_DISTANCE * scale
                && Math.abs(point.y - sample.position.y) < height
            if (reuse) {
                sample.position.x = point.x
                sample.position.z = point.z
            } else {
                const hit = probe(point)
                sample.valid = hit !== undefined && hit.normalY >= MIN_NORMAL
                if (!sample.valid || !hit) continue
                sample.position.set(hit.pointX, hit.pointY, hit.pointZ)
                sample.normal.set(hit.normalX, hit.normalY, hit.normalZ)
                sample.handle = hit.bodyHandle
            }
            if (paths && !striking) {
                // 在落脚前按骨长预留支撑高度。只平滑回升，向下延迟会使直腿够不到地面。
                chain.joints[0].getWorldPosition(local)
                offset.copy(chain.contactOffset).multiplyScalar(scale).applyQuaternion(model.group.quaternion)
                const horizontal = (local.x - point.x + offset.x) ** 2 + (local.z - point.z + offset.z) ** 2
                const reach = Math.sqrt(Math.max(0, chain.reachableLength ** 2 - horizontal))
                const clearance = sample.position.y + paths[i].lift - offset.y + reach - local.y
                limit = Math.min(limit, clearance / scale - reachMargin)
            }
            if (!(w > 0)) continue
            local.subVectors(sample.position, root).applyQuaternion(inverse).divideScalar(scale)
            const dx = local.x, dz = local.z, dy = local.y
            if (groundedAttack && sample.sole) {
                local.copy(sample.normal).applyQuaternion(inverse)
                if (Math.abs(local.y) > MIN_NORMAL) {
                    slopeX -= local.x / local.y * w
                    slopeZ -= local.z / local.y * w
                }
            }
            if (striking) {
                sample.valid = false
                continue
            }
            sum += w
            x += dx * w
            z += dz * w
            y += dy * w
            xx += dx * dx * w
            zz += dz * dz * w
            xz += dx * dz * w
            xy += dx * dy * w
            zy += dz * dy * w
            supports++
            if (paths) continue
            chain.joints[0].getWorldPosition(local)
            const horizontal = (local.x - point.x) ** 2 + (local.z - point.z) ** 2
            const reach = Math.sqrt(Math.max(0, chain.reachableLength ** 2 - horizontal))
            limit = Math.min(limit, (sample.position.y + reach - local.y) / scale - chain.contactOffset.y)
        }
        let pitch = 0, roll = 0
        if (body && supports > 0) {
            xx -= x * x / sum
            zz -= z * z / sum
            xz -= x * z / sum
            xy -= x * y / sum
            zy -= z * y / sum
            const det = xx * zz - xz * xz
            const trace = xx + zz
            if (det > Number.EPSILON * Math.max(1, trace)) {
                roll = Math.atan((xy * zz - zy * xz) / det)
                pitch = -Math.atan((zy * xx - xy * xz) / det)
            } else if (trace > Number.EPSILON) {
                // 前踢、后踹只剩一排支点，沿支撑线用高度差，垂直方向用地面法线补足。
                const sx = slopeX / sum, sz = slopeZ / sum
                roll = Math.atan((xy + zz * sx - xz * sz) / trace)
                pitch = -Math.atan((zy + xx * sz - xz * sx) / trace)
            }
        }
        const response = 1 - Math.exp(-dt * BODY_RESPONSE)
        const shift = supports > 0 ? Math.min((y - x * Math.tan(roll) + z * Math.tan(pitch)) / sum, limit) : 0
        state.bodyHeight += (clamp(shift, MAX_BODY_SHIFT) - state.bodyHeight) * response
        if (paths) state.bodyHeight = Math.min(state.bodyHeight, Math.max(-MAX_BODY_SHIFT, limit))
        state.bodyPitch += (clamp(pitch, MAX_TILT) - state.bodyPitch) * response
        state.bodyRoll += (clamp(roll, MAX_TILT) - state.bodyRoll) * response
        if (body) {
            body.position.y += state.bodyHeight
            // 地形斜率在角色根坐标中求出，旋身攻击时不能跟随躯干偏航再转一次。
            rotation.setFromAxisAngle(offset.set(1, 0, 0), state.bodyPitch)
            rotation.multiply(inverse.setFromAxisAngle(offset.set(0, 0, 1), state.bodyRoll))
            body.quaternion.premultiply(rotation)
        } else {
            for (const node of pelvis) if (node) node.position.y += state.bodyHeight
        }
        // 地形支撑参与受击检定，平台锚点和视觉分级不反向影响判定。
        for (let i = 0; i < chains.length; i++) {
            const chain = chains[i], sample = samples[i]
            if (paths && sample.valid) {
                // 支撑和摆动全程使用同一条足迹，避免松锁时瞬间切回原动画的足端。
                target.copy(sample.position)
                sample.clearance = 0
                sample.lift = soleClearance(i, target, sample.normal)
                target.y += sample.lift + paths[i].lift
                if (swing && swing[i] > 0) {
                    const velocity = poseVelocity(entity)
                    local.set(target.x + velocity.x * SWING_LOOKAHEAD, target.y, target.z + velocity.z * SWING_LOOKAHEAD)
                    const ahead = probe(local)
                    if (ahead && ahead.normalY >= MIN_NORMAL) {
                        const rise = ahead.pointY - sample.position.y
                        if (rise > 0 && rise < SWING_HEIGHT * scale) target.y += rise * swing[i]
                    }
                }
                chain.solve(target, sample.normal, 1, true)
                sample.solved = true
                continue
            }
            if (!sample.sole) continue
            if (weights[i] === 1 && sample.valid) {
                sample.clearance = 0
                target.copy(sample.position)
                sample.lift = soleClearance(i, target, sample.normal)
                target.y += sample.lift
                chain.solve(target, sample.normal, 1, true)
                sample.solved = true
            } else if (!groundedAttack && swing && (swing[i] > 0 || weights[i] > 0)) {
                // 摆动相先保住当前足底，再按步态提前越过下一级。实际穿透不能乘渐变权重。
                chain.end.localToWorld(point.copy(chain.contactOffset))
                const hit = probe(point)
                if (!hit || hit.normalY < MIN_NORMAL) continue
                const normal = visualNormal.set(hit.normalX, hit.normalY, hit.normalZ)
                target.set(point.x, hit.pointY, point.z)
                // 射线结果复用工作区，下一次探测前保存当前台面的高度。
                if (target.y - point.y > SWING_HEIGHT * scale) continue
                target.y += soleClearance(i, target, normal)
                const phase = swing[i]
                if (phase > 0) {
                    const velocity = poseVelocity(entity)
                    local.set(point.x + velocity.x * SWING_LOOKAHEAD, point.y, point.z + velocity.z * SWING_LOOKAHEAD)
                    const ahead = probe(local)
                    if (ahead && ahead.normalY >= MIN_NORMAL) {
                        const rise = ahead.pointY - point.y
                        if (rise > 0 && rise < SWING_HEIGHT * scale) target.y = Math.max(target.y, point.y + rise * phase)
                    }
                }
                target.y += phase * CONTACT_MARGIN * scale
                const weight = target.y >= point.y ? 1 : weights[i]
                if (weight > 0) {
                    chain.solve(target, normal, weight, true)
                    sample.solved = true
                }
            } else if (groundedAttack && weights[i] === 0) {
                // 攻击肢体不锁脚，只在触地时消除下穿。深踏时从根部高度以上发射探针。
                chain.end.localToWorld(point.copy(chain.contactOffset))
                local.copy(point)
                local.y = Math.max(root.y, local.y)
                const hit = probe(local)
                if (!hit || hit.normalY < MIN_NORMAL) continue
                const normal = visualNormal.set(hit.normalX, hit.normalY, hit.normalZ)
                target.set(point.x, hit.pointY, point.z)
                const approach = sample.sole[1] * scale
                if (point.y > target.y + approach) continue
                target.y += soleClearance(i, target, normal)
                // 仅在接近表面时渐进调平，保留主动抬起的高度。
                const amount = Math.min(1, 1 - (point.y - target.y) / approach)
                target.y = Math.max(point.y, target.y)
                chain.solve(target, normal, amount * amount, true)
            }
        }
    }
    const updateVisual = (weights: Float32Array, swing: Float32Array, quality: 0 | 1 | 2 | 3): void => {
        if (quality === 3) {
            state.locked.fill(0)
            state.release.fill(0)
            state.surface.fill(-1)
            return
        }
        const yaw = entity.mesh.rotation.y
        const idle = entity.stateMachine.currentState === 'idle'
        for (let i = 0; i < chains.length; i++) {
            const chain = chains[i], sample = samples[i], w = weights[i]
            const normal = visualNormal.copy(sample.normal)
            if (w <= SUPPORT_EXIT || !sample.valid || state.surface[i] !== sample.handle) {
                state.locked[i] = 0
                state.release[i] = 0
                state.surface[i] = -1
            }
            if (sample.solved && w < 1) continue
            if (swing[i] > 0 && quality < 2) {
                chain.end.localToWorld(point.copy(chain.contactOffset))
                const velocity = poseVelocity(entity)
                local.copy(point)
                local.x += velocity.x * SWING_LOOKAHEAD
                local.z += velocity.z * SWING_LOOKAHEAD
                const hit = probe(local)
                const lift = hit && hit.normalY >= MIN_NORMAL ? hit.pointY - point.y + CONTACT_MARGIN * scale : 0
                if (lift > 0 && lift <= SWING_HEIGHT * scale) {
                    point.y += lift * swing[i]
                    chain.solve(point, normal.set(0, 1, 0), swing[i])
                }
                continue
            }
            if (!sample.valid) continue
            // 旋身、踏击跨台阶时，旧锚点不能再把脚拉回上一级。
            if (sample.solved && entity.stateMachine.currentState === 'attacking') {
                state.locked[i] = 0
                state.surface[i] = -1
                state.release[i] = 0
                continue
            }
            const isGround = sample.handle === shared.groundBody.handle
            const platform = sample.handle < 0 || isGround ? undefined : shared.world.getRigidBody(sample.handle)
            if (sample.handle >= 0 && !isGround && !platform) {
                state.locked[i] = 0
                continue
            }
            const q = platform?.rotation(), p = platform?.translation()
            if (q) rotation.set(q.x, q.y, q.z, q.w)
            else rotation.identity()
            const platformYaw = Math.atan2(2 * (rotation.w * rotation.y + rotation.x * rotation.z),
                1 - 2 * (rotation.y ** 2 + rotation.x ** 2))
            const relativeYaw = yaw - platformYaw
            // 急停后可能不再经过摆动期，旧锚点完全退出后才允许在站姿重新踩实。
            if ((idle || sample.replant) && state.release[i] === 1) state.release[i] = 0
            if (!state.locked[i] && state.release[i] === 0 && w >= SUPPORT_ENTER) {
                local.copy(sample.position)
                if (p) local.sub(p)
                local.applyQuaternion(inverse.copy(rotation).invert())
                state.anchorX[i] = local.x
                state.anchorY[i] = local.y
                state.anchorZ[i] = local.z
                state.yaw[i] = relativeYaw
                sample.anchorNormal.copy(normal).applyQuaternion(inverse)
                state.surface[i] = sample.handle
                state.locked[i] = 1
            }
            target.copy(sample.position)
            if (state.locked[i] || (state.release[i] > 0 && state.release[i] < 1)) {
                target.set(state.anchorX[i], state.anchorY[i], state.anchorZ[i]).applyQuaternion(rotation)
                if (p) target.add(p)
                chain.joints[0].getWorldPosition(point)
                const twist = relativeYaw - state.yaw[i]
                // 在平台变换后比较原动作与锚点。释放只向前推进，避免同一支撑期反复吸回旧落点。
                const drift = Math.hypot(target.x - sample.position.x, target.z - sample.position.z) / scale
                if (idle && state.release[i] > 0) state.release[i] = Math.min(1, state.release[i] + 1 / IDLE_RELEASE_STEPS)
                const hold = idle ? sample.holdDistance * IDLE_HOLD_RATIO : sample.holdDistance
                if (drift > hold) {
                    const t = Math.min(1, (drift - hold) / ANCHOR_RELEASE_DISTANCE)
                    state.release[i] = Math.max(state.release[i], t * t * (3 - 2 * t))
                }
                if (point.distanceTo(target) > chain.reachableLength * MAX_REACH_RATIO + chain.contactOffset.length() * scale
                    || Math.abs(Math.atan2(Math.sin(twist), Math.cos(twist))) > MAX_TWIST) {
                    state.release[i] = 1
                }
                const release = state.release[i]
                if (release > 0) state.locked[i] = 0
                target.lerp(sample.position, release)
                normal.copy(sample.anchorNormal).applyQuaternion(rotation).lerp(sample.normal, release).normalize()
            }
            // 趾、跟分采样只检查穿透，不将两级台阶拟合成斜面。
            if (sample.solved && target.distanceToSquared(sample.position) <= 1e-10
                && normal.distanceToSquared(sample.normal) <= 1e-10) continue
            if ((tick + i) % RECHECK_INTERVAL[quality] === 0) {
                sample.clearance = soleClearance(i, target, normal)
            }
            // 旧锚点跨过台阶边缘时切回本步解，避免再次抬高或把脚压回下一级。
            if (sample.solved && Math.abs(sample.clearance - sample.lift) > CONTACT_MARGIN * scale) {
                state.release[i] = 1
                state.locked[i] = 0
                continue
            }
            target.y += sample.clearance
            chain.solve(target, normal, w, !!sample.sole)
        }
    }
    // 下降末帧脚掌可能先于角色碰撞体触地。只消除穿透，不提前锁脚或改变身体高度。
    const clearLandingFeet = () => {
        for (let i = 0; i < chains.length; i++) {
            const chain = chains[i]
            chain.end.localToWorld(point.copy(chain.contactOffset))
            if (point.y > root.y + SWING_HEIGHT * scale) continue
            local.copy(point)
            local.y = Math.max(root.y, point.y)
            const hit = probe(local)
            if (!hit || hit.normalY < MIN_NORMAL) continue
            target.set(point.x, hit.pointY, point.z)
            visualNormal.set(hit.normalX, hit.normalY, hit.normalZ)
            // 脚踝仍在下一级时，前掌可能已经触及上一级。
            target.y += soleClearance(i, target, visualNormal)
            if (target.y - point.y > SWING_HEIGHT * scale) continue
            if (target.y <= point.y) {
                const sole = samples[i].sole
                if (!sole || point.y - target.y > Math.max(...sole) * scale) continue
                // 下降时脚尖先着地，按当前足轴在地面法线上的投影判断，不能只比较踝高。
                chain.end.getWorldQuaternion(rotation)
                const slope = offset.set(0, 0, scale).applyQuaternion(rotation).dot(visualNormal) / visualNormal.y
                if (point.y - target.y >= Math.max(sole[0] * slope, -sole[1] * slope)) continue
                target.y = point.y
            }
            chain.solve(target, visualNormal, 1, true)
        }
    }
    // 仅在调试视图读取时整理当前有效采样，复用支撑点和法线。
    const contacts: Array<{position: Vector3; normal: Vector3}> = []
    return {updateBody, updateVisual, clearLandingFeet, contacts: () => {
        contacts.length = 0
        for (const sample of samples) if (sample.valid) contacts.push(sample)
        return contacts
    }}
}
