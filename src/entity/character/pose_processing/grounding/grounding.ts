import {Quaternion, Vector3} from 'three'
import type {CharacterEntity} from '../../../../character/types.ts'
import type {CreatureModel} from '../../appearance/types.ts'
import type {SupportDefinition} from '../../body_form/common/support.ts'
import type {SharedWorld} from '../../../../physics/world.ts'
import {createRapierRayCaster} from '../../../../physics/raycast.ts'
import {COLLISION_CATEGORY_BIT as bit} from '../../../../physics/collision_category.ts'
import type {RuntimeLimbChain} from '../../../../skeleton/runtime_ik/types.ts'
import {
    ANCHOR_HOLD_DISTANCE, ANCHOR_RELEASE_DISTANCE, BODY_RESPONSE, CONTACT_MARGIN, CONTACT_WIDTH, MAX_BODY_SHIFT, MAX_REACH_RATIO, MAX_TILT,
    IDLE_HOLD_RATIO, IDLE_RELEASE_STEPS, MAX_TWIST, MIN_NORMAL, PROBE_HEIGHT, RECHECK_INTERVAL, SUPPORT_ENTER, SUPPORT_EXIT,
    SWING_HEIGHT, SWING_LOOKAHEAD, STATIC_RECHECK_STEPS, STATIC_REUSE_DISTANCE,
} from '../constants.ts'

const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value))

/** 锚点以支撑刚体局部坐标保存。逻辑采样只依赖基础姿态，不读取视觉锁定。 */
export const createGrounding = (
    entity: CharacterEntity, model: CreatureModel, shared: SharedWorld, chains: readonly RuntimeLimbChain[],
    definitions: readonly SupportDefinition[] = [],
) => {
    const state = entity.state.support
    const scale = entity.state.config.scale
    const ray = createRapierRayCaster(shared)
    const filter = {includeMask: bit.ground | bit.terrain | bit.box | bit.building | bit.interactable,
        excludeMask: 0, excludeBodies: [entity.body.handle]}
    const body = model.jointGroups.get('body')
    const pelvis = ['leftLegHip', 'rightLegHip', 'spine'].map(id => model.jointGroups.get(id))
    const point = new Vector3(), local = new Vector3(), root = new Vector3(), target = new Vector3()
    const visualNormal = new Vector3()
    const rotation = new Quaternion(), inverse = new Quaternion(), offset = new Vector3()
    const samples = chains.map((_, i) => ({
        holdDistance: definitions[i]?.holdDistance ?? ANCHOR_HOLD_DISTANCE,
        replant: definitions[i]?.replant,
        position: new Vector3(), normal: new Vector3(), handle: -1, valid: false,
        anchorNormal: new Vector3(), clearance: 0,
    }))
    const height = PROBE_HEIGHT * scale
    const probe = (p: Vector3) => ray.castOne(p.x, p.y + height, p.z, 0, -1, 0, height * 2, filter)
    let tick = 0
    const updateBody = (dt: number, weights: Float32Array): void => {
        tick++
        model.group.getWorldPosition(root)
        model.group.getWorldQuaternion(inverse).invert()
        let sum = 0, x = 0, z = 0, y = 0, xx = 0, zz = 0, xz = 0, xy = 0, zy = 0
        let limit = MAX_BODY_SHIFT
        for (let i = 0; i < chains.length; i++) {
            const chain = chains[i], sample = samples[i], w = weights[i]
            if (!(w > 0)) {
                sample.valid = false
                sample.clearance = 0
                continue
            }
            chain.end.localToWorld(point.copy(chain.contactOffset))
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
            local.subVectors(sample.position, root).applyQuaternion(inverse).divideScalar(scale)
            const dx = local.x, dz = local.z, dy = local.y
            sum += w
            x += dx * w
            z += dz * w
            y += dy * w
            xx += dx * dx * w
            zz += dz * dz * w
            xz += dx * dz * w
            xy += dx * dy * w
            zy += dz * dy * w
            chain.joints[0].getWorldPosition(local)
            const horizontal = (local.x - point.x) ** 2 + (local.z - point.z) ** 2
            const reach = Math.sqrt(Math.max(0, chain.reachableLength ** 2 - horizontal))
            limit = Math.min(limit, (sample.position.y + reach - local.y) / scale - chain.contactOffset.y)
        }
        let pitch = 0, roll = 0
        if (body && sum > 0) {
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
                roll = Math.atan(xy / trace)
                pitch = -Math.atan(zy / trace)
            }
        }
        const response = 1 - Math.exp(-dt * BODY_RESPONSE)
        const shift = sum > 0 ? Math.min(y / sum, limit) : 0
        state.bodyHeight += (clamp(shift, MAX_BODY_SHIFT) - state.bodyHeight) * response
        state.bodyPitch += (clamp(pitch, MAX_TILT) - state.bodyPitch) * response
        state.bodyRoll += (clamp(roll, MAX_TILT) - state.bodyRoll) * response
        if (body) {
            body.position.y += state.bodyHeight
            body.rotateX(state.bodyPitch)
            body.rotateZ(state.bodyRoll)
        } else {
            for (const node of pelvis) if (node) node.position.y += state.bodyHeight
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
            if (swing[i] > 0 && quality < 2) {
                chain.end.localToWorld(point.copy(chain.contactOffset))
                const velocity = entity.body.linvel()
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
            if ((tick + i) % RECHECK_INTERVAL[quality] === 0) {
                offset.set(0, 0, CONTACT_WIDTH * scale).applyQuaternion(model.group.quaternion)
                let clearance = 0
                for (let sign = -1; sign <= 1; sign += 2) {
                    local.copy(target).addScaledVector(offset, sign)
                    const hit = probe(local)
                    if (hit && hit.normalY >= MIN_NORMAL) {
                        const error = hit.pointY - target.y + sign * offset.dot(normal) / normal.y
                        if (error > CONTACT_MARGIN * scale && error < height) clearance = Math.max(clearance, error)
                    }
                }
                sample.clearance = clearance
            }
            target.y += sample.clearance
            chain.solve(target, normal, w)
        }
    }
    return {updateBody, updateVisual}
}
