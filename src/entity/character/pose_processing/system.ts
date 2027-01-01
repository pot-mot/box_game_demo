import {type PoseSubject, poseVelocity} from './subject.ts'
import {attackMoveWeight, runningAttack} from '../body_form/common/support.ts'
import {Vector3} from 'three'
import type {CharacterEntity} from '../../../character/types.ts'
import {createCharacterSupportState} from '../../../character/state/support.ts'
import {createRuntimeLimbChain} from '../../../skeleton/runtime_ik/limb_solver.ts'
import type {SharedWorld} from '../../../physics/world.ts'
import type {CreatureModel} from '../appearance/types.ts'
import {bodyFormOf} from '../body_form/index.ts'
import {createGrounding, type GaitFootPath} from './grounding/grounding.ts'
import {compilePoseTasks} from './tasks.ts'
import {
    GAIT_FOOT_CURL_OFFSET, GAIT_HUMANOID_LIFT_BASE, GAIT_HUMANOID_LIFT_SLOPE,
    GAIT_HUMANOID_PITCH_OFFSET, GAIT_HUMANOID_PITCH_SPRINT, GAIT_HUMANOID_PITCH_WALK,
    GAIT_PELVIS_DEPTH_BOB, GAIT_PELVIS_SPRINT_DROP_BASE, GAIT_PELVIS_SPRINT_DROP_SWING,
    GAIT_PELVIS_SPRINT_SWAY, GAIT_PELVIS_WALK_DROP_BASE, GAIT_PELVIS_WALK_DROP_SWING,
    GAIT_PELVIS_WALK_SWAY, GAIT_RELEASE_DURATION, GAIT_SWING_ADVANCE_WEIGHT,
    GAIT_SWING_LIFT_BASE, GAIT_SWING_LIFT_SWING_SCALE, GAIT_TRANSITION_DURATION,
    GAIT_WALK_PROFILE_INTENSITY, LEVEL_DISTANCE, LOD_BLEND_STEPS, LOD_HYSTERESIS,
    VISUAL_CHAIN_BUDGET,
} from './constants.ts'
import {groundStride} from '../body_form/common/skeleton_animation/locomotion_progress.ts'
import {sampleSupport} from './support_curve.ts'

export const createPoseProcessor = (entity: PoseSubject, model: CreatureModel, shared: SharedWorld) => {
    const form = bodyFormOf(entity.state.config.bodyFormId)
    const tasks = compilePoseTasks((form.skeleton.support ?? []).map(def => ({
        id: def.joints[def.joints.length - 1], scope: 'visual' as const, priority: 0, writes: def.joints, def,
    })))
    const chains = tasks.map(({def, id}) => {
        const joints = def.joints.map(name => {
            const joint = model.jointGroups.get(name)
            if (!joint) throw new Error(`${form.id} 支撑链 ${id} 缺少关节 ${name}`)
            return joint
        })
        return createRuntimeLimbChain(id, joints, joints[joints.length - 1], new Vector3(...(def.contact ?? [0, 0, 0])), def.bend)
    })
    // 同一腕部的翼指保留原动作方向，避免爪掌贴地时把整片翼膜翻到台阶下方。
    const branches = tasks.flatMap(({def}, i) => {
        if (!def.preserveBranches?.length) return []
        const parent = chains[i].end.parent!
        const children = def.preserveBranches.map(id => {
            const child = model.jointGroups.get(id)
            if (!child || child.parent !== parent) throw new Error('支撑旁支挂点错误 ' + id)
            return child
        })
        return [{parent, children, before: parent.quaternion.clone(), delta: parent.quaternion.clone(), limb: i}]
    })
    const captureBranches = (): void => {
        for (const entry of branches) entry.parent.getWorldQuaternion(entry.before)
    }
    const restoreBranches = (): void => {
        for (const {parent, children, before, delta} of branches) {
            parent.getWorldQuaternion(delta).invert().multiply(before)
            for (const child of children) child.quaternion.premultiply(delta)
        }
    }
    const support = createCharacterSupportState(chains.length)
    entity.state.support = support
    const swing = new Float32Array(chains.length)
    const striking = new Uint8Array(chains.length)
    const releaseTime = new Float32Array(chains.length)
    const footPitch = new Float32Array(chains.length)
    // 以骨架原始站距为基准，避免把上一帧的锁足修正带入下一步。
    const centers = chains.map(chain => {
        const center = model.group.worldToLocal(chain.joints[0].getWorldPosition(new Vector3()))
        for (let i = 1; i < chain.joints.length; i++) center.add(chain.joints[i].position)
        center.add(chain.contactOffset)
        center.y = 0
        return center
    })
    const paths: GaitFootPath[] = chains.map(() => ({x: 0, z: 0, lift: 0}))
    const pathWork = chains.map(() => new Vector3())
    const lastStep = chains.map(() => new Vector3())
    const stepDelta = chains.map(() => new Vector3())
    let previousGait: 'walking' | 'sprinting' | undefined
    let transition = 0
    let airborneStrike = false
    const travel = new Vector3()
    const step = {fixedHeight: 0, weight: 0, forward: 0, rear: 0, rearLift: 0, lift: 0, left: false}
    const pelvis = [model.jointGroups.get('pelvis')]
    const shift = new Vector3()
    const ground = createGrounding(entity, model, shared, chains, tasks.map(task => task.def), form.skeleton.gait?.reachMargin)
    const nodes = new Set([...chains.flatMap(chain => chain.joints), ...branches.flatMap(entry => entry.children)])
    const inertia = (form.skeleton.visualInertia ?? []).map(({joint, drive, landing}) => {
        const node = model.jointGroups.get(joint)
        if (!node) throw new Error(`${form.id} 视觉惯性缺少关节 ${joint}`)
        nodes.add(node)
        return {node, drive, landing}
    })
    for (const id of ['body', 'pelvis', 'spine']) {
        const joint = model.jointGroups.get(id)
        if (joint) nodes.add(joint)
    }
    const poses = Array.from(nodes, node => ({
        node, limb: branches.find(entry => entry.children.includes(node))?.limb ?? chains.findIndex(chain => chain.joints.includes(node)), base: node.position.clone(), rotation: node.quaternion.clone(),
        game: node.position.clone(), gameRotation: node.quaternion.clone(),
        prev: node.position.clone(), from: node.quaternion.clone(),
        current: node.position.clone(), to: node.quaternion.clone(),
    }))
    let captured = false
    let sampled = false
    const restore = (): void => {
        if (!sampled) return
        for (const p of poses) {
            p.node.position.copy(p.base)
            p.node.quaternion.copy(p.rotation)
        }
    }
    const updateBody = (dt: number, progress: number | undefined): void => {
        for (const p of poses) {
            p.base.copy(p.node.position)
            p.rotation.copy(p.node.quaternion)
        }
        sampled = true
        const state = entity.stateMachine.currentState
        const attacking = state === 'attacking' || (state === 'air_attacking' && form.skeleton.gait?.pelvis === true)
        const active = entity.state.physics.isOnGround && (state === 'idle' || state === 'walking'
            || state === 'sprinting' || attacking || state === 'blocking' || state === 'guard_broken'
            || state === 'flinching' || state === 'interacting' || state === 'getting_up')
        const mounts = attacking ? entity.state.combat.activeSegment?.hitMountJointIds : undefined
        const segment = active && attacking && !support.preview ? entity.state.combat.activeSegment : undefined
        const stepping = segment && form.skeleton.gait?.attackStep?.(segment.poseId, entity.state.animation.params.attackTotalProgress ?? 0, step)
        const motionSpeed = entity.state.animation.params.horizontalSpeed
        const sprint = state === 'sprinting' || (attacking && form.skeleton.gait?.pelvis === true
            && runningAttack(motionSpeed, entity.state.config.speed))
        const gait = active && progress !== undefined && !support.preview && (state === 'walking' || sprint || attacking)
            ? form.skeleton.gait : undefined
        const stanceWeight = stepping && gait ? 1 - attackMoveWeight(motionSpeed) : 1
        const nextGait = gait ? (sprint ? 'sprinting' : 'walking') : undefined
        const switching = nextGait !== previousGait
        if (switching) {
            transition = nextGait && (previousGait || airborneStrike) ? 1 : 0
            previousGait = nextGait
        }
        airborneStrike = state === 'air_attacking' && !active && form.skeleton.gait?.pelvis === true
        let lift = 0
        if (gait) {
            const velocity = poseVelocity(entity)
            const speed = Math.hypot(velocity.x, velocity.z)
            const scale = entity.state.config.scale
            const stride = groundStride(gait, sprint, speed, scale)
            const reverse = form.editor.handedness && (entity.state.animation.params.forwardSpeed ?? 0) < 0
            travel.set(velocity.x, 0, velocity.z).normalize().multiplyScalar(reverse ? -stride : stride)
            const step = sprint ? gait.sprinting : gait.walking
            lift = step.lift * stride / step.stride
        }
        const mirror = form.editor.handedness && entity.state.animation.params.handedness === 'left'
        // 普通走跑的骨盆轨迹由基础动作提供。移动攻击只混合腿部，需单独叠加承重偏移。
        if (attacking && gait?.pelvis && progress !== undefined) {
            const angle = (progress + (mirror ? 0.5 : 0)) * Math.PI * 2
            const support = Math.cos(angle)
            const extension = travel.length() / (entity.state.config.scale * (sprint ? gait.sprinting : gait.walking).stride)
            const drop = sprint
                ? GAIT_PELVIS_SPRINT_DROP_BASE + GAIT_PELVIS_SPRINT_DROP_SWING * support ** 2
                : GAIT_PELVIS_WALK_DROP_BASE + GAIT_PELVIS_WALK_DROP_SWING * (1 - support ** 2)
            shift.set(
                -support * (sprint ? GAIT_PELVIS_SPRINT_SWAY : GAIT_PELVIS_WALK_SWAY),
                -drop * extension * (stepping ? 1 - step.fixedHeight : 1),
                -Math.sin(2 * angle) * GAIT_PELVIS_DEPTH_BOB,
            )
            for (const node of pelvis) if (node) node.position.add(shift)
        }
        for (let i = 0; i < tasks.length; i++) {
            const def = tasks[i].def
            if (airborneStrike) {
                // 记录空袭末端相对身体的位置。触地后的首步从落点过渡，避免直接切到周期中段。
                chains[i].end.localToWorld(lastStep[i].copy(chains[i].contactOffset))
                model.group.localToWorld(pathWork[i].copy(centers[i]))
                lastStep[i].sub(pathWork[i])
                lastStep[i].y = 0
            }
            swing[i] = 0
            footPitch[i] = 0
            let weight = active ? 1 : 0
            if (mounts) for (const id of mounts) if (def.joints.includes(id)) weight = 0
            // 攻击占用支撑肢时，从刚刚解算过的姿态卸力，避免直接跳回未贴地的抬手帧。
            if (active && !weight) {
                if (!striking[i] && captured) releaseTime[i] = GAIT_RELEASE_DURATION
                striking[i] = 1
            } else {
                if (striking[i] && gait) {
                    chains[i].end.localToWorld(lastStep[i].copy(chains[i].contactOffset))
                    model.group.localToWorld(pathWork[i].copy(centers[i]))
                    lastStep[i].sub(pathWork[i])
                    stepDelta[i].copy(lastStep[i])
                    releaseTime[i] = GAIT_RELEASE_DURATION
                }
                striking[i] = 0
            }
            if (weight && progress !== undefined) {
                const preview = support.preview?.index === i ? support.preview : undefined
                const stance = preview?.stance ?? (sprint ? def.sprintStance ?? def.stance : def.stance)
                const offset = preview?.phase ?? (sprint ? def.run : def.walk)
                const phase = (progress + offset + (mirror ? 0.5 : 0)) % 1
                if (phase >= stance) {
                    weight = 0
                    swing[i] = Math.sin(Math.PI * (phase - stance) / (1 - stance)) ** 2
                } else weight = sampleSupport(phase, stance)
                if (gait) {
                    // 支撑时抵消根位移。摆动用三次曲线前送，起落点世界速度均为零。
                    const u = Math.max(0, (phase - stance) / (1 - stance))
                    const profile = def.swingProfile
                    const intensity = sprint ? 1 : GAIT_WALK_PROFILE_INTENSITY
                    // 人形在摆动中段收脚，避免离地与落地前过度伸腿，把骨盆向下拉。
                    const recovery = profile || gait.pelvis
                        ? swing[i] * intensity * ((profile?.advance ?? 0) + GAIT_SWING_ADVANCE_WEIGHT * (1 - 2 * u)) : 0
                    const advance = recovery + stance / 2 - phase + u * u * (3 - 2 * u)
                    const path = pathWork[i].copy(travel).multiplyScalar(advance)
                    // 摆动前半段先收腿，后半段再放下，脚尖在落地前回正。
                    path.y = lift * swing[i]
                    if (profile) {
                        // 收腿先抬高，向前探出时逐渐展平。起落点的附加位移及速度均为零。
                        path.y *= profile.height * (1 + profile.bias * (1 - 2 * u)) * (GAIT_SWING_LIFT_BASE - GAIT_SWING_LIFT_SWING_SCALE * swing[i])
                        footPitch[i] = profile.curl * intensity * swing[i] * (GAIT_FOOT_CURL_OFFSET + Math.cos(Math.PI * u))
                    } else if (gait.pelvis) {
                        // 先提踵再送脚，保留起落点的零垂直速度。末段延后放低，避免脚跟提前触地。
                        const clearance = 1 - (1 - swing[i]) ** 3
                        path.y = lift * clearance * (GAIT_HUMANOID_LIFT_BASE - GAIT_HUMANOID_LIFT_SLOPE * u)
                        // 蹬离时提踵，落脚前脚尖微抬。角度随净空收敛，承重期由地形法线定向。
                        footPitch[i] = swing[i] * (sprint ? GAIT_HUMANOID_PITCH_SPRINT : GAIT_HUMANOID_PITCH_WALK) * (GAIT_HUMANOID_PITCH_OFFSET + Math.cos(Math.PI * u))
                    }
                    // 走跑换拍时保留上一帧的足端偏移，再逐步交给新相位。
                    if (transition > 0) {
                        if (switching) stepDelta[i].subVectors(lastStep[i], path)
                        path.addScaledVector(stepDelta[i], transition * transition * (3 - 2 * transition))
                    }
                    if (releaseTime[i] > 0) {
                        const amount = Math.min(1, releaseTime[i] / GAIT_RELEASE_DURATION)
                        path.lerp(stepDelta[i], amount * amount * (3 - 2 * amount))
                    }
                    lastStep[i].copy(path)
                    const footLift = Math.max(0, path.y)
                    model.group.localToWorld(path.copy(centers[i])).add(lastStep[i])
                    paths[i].x = path.x
                    paths[i].z = path.z
                    paths[i].lift = footLift
                }
            }
            if (stepping && stanceWeight > 0) {
                // 原地使用招式步法。移动后让出脚步，避免挥击时重置支撑脚。
                const front = (i === 1) === (step.left !== mirror)
                const path = paths[i]
                const point = pathWork[i].copy(centers[i])
                point.z += front ? step.forward : step.rear
                point.x += (i === 0 ? -0.032 : 0.032) * step.weight
                model.group.localToWorld(point)
                const blend = stanceWeight
                path.x += (point.x - path.x) * blend
                path.z += (point.z - path.z) * blend
                const height = front ? step.lift : step.rearLift
                path.lift += (height * entity.state.config.scale - path.lift) * blend
                footPitch[i] *= 1 - blend
                swing[i] += (Math.min(1, height / 0.062) - swing[i]) * blend
                weight += (1 - swing[i] - weight) * blend
            }
            support.weights[i] = weight
        }
        for (let i = 0; i < releaseTime.length; i++) {
            if (releaseTime[i] <= 0) continue
            if (striking[i]) {
                const keep = Math.max(0, 1 - dt / releaseTime[i])
                for (const p of poses) if (p.limb === i) p.node.quaternion.slerp(p.gameRotation, keep)
            }
            releaseTime[i] = Math.max(0, releaseTime[i] - dt)
        }
        transition = Math.max(0, transition - dt / GAIT_TRANSITION_DURATION)
        captureBranches()
        ground.updateBody(dt, support.weights, active && attacking, active ? swing : undefined, gait || stepping ? paths : undefined, striking)
        if (airborneStrike && entity.state.animation.params.verticalSpeed <= 0) ground.clearLandingFeet()
        if (gait) {
            for (let i = 0; i < chains.length; i++) {
                if (!footPitch[i]) continue
                let pitch = footPitch[i]
                const sole = tasks[i].def.sole
                if (gait.pelvis && sole) {
                    // 落地和换拍从上一帧足高过渡，不能直接套用新相位的最大跖屈。
                    const span = sole[pitch > 0 ? 1 : 0] * entity.state.config.scale
                    const lift = paths[i].lift
                    if (Math.abs(Math.sin(pitch)) * span > lift) pitch = Math.sign(pitch) * Math.asin(lift / span)
                }
                chains[i].end.rotateX(pitch)
            }
        }
        restoreBranches()
        for (const p of poses) {
            p.game.copy(p.node.position)
            p.gameRotation.copy(p.node.quaternion)
        }
    }
    const restoreGameplay = (): void => {
        if (!sampled) return
        for (const p of poses) {
            p.node.position.copy(p.game)
            p.node.quaternion.copy(p.gameRotation)
        }
    }
    let previousLevel: 0 | 1 | 2 | 3 = 0
    let blendSteps = 0
    const levelFor = (distance: number): 0 | 1 | 2 | 3 => {
        const margin = captured ? LOD_HYSTERESIS : 0
        if (distance > LEVEL_DISTANCE[2] + (previousLevel === 3 ? -margin : margin)) return 3
        if (distance > LEVEL_DISTANCE[1] + (previousLevel >= 2 ? -margin : margin)) return 2
        if (distance > LEVEL_DISTANCE[0] + (previousLevel >= 1 ? -margin : margin)) return 1
        return 0
    }
    const finish = (quality: 0 | 1 | 2 | 3, visualInertia: boolean): void => {
        if (captured && (quality === 3) !== (previousLevel === 3)) blendSteps = LOD_BLEND_STEPS
        previousLevel = quality
        captureBranches()
        ground.updateVisual(support.weights, swing, quality)
        restoreBranches()
        const state = entity.stateMachine.currentState
        if (visualInertia && inertia.length && (state === 'idle' || state === 'walking'
            || state === 'sprinting' || state === 'attacking' || state === 'blocking')) {
            const {drive = 0, landing = 0} = entity.state.animation.params
            for (const joint of inertia) joint.node.rotateX(drive * joint.drive + landing * joint.landing)
        }
        for (const p of poses) {
            p.prev.copy(captured ? p.current : p.node.position)
            p.from.copy(captured ? p.to : p.node.quaternion)
            p.current.copy(p.node.position)
            p.to.copy(p.node.quaternion)
            // 仅淡入淡出视觉肢体，身体与攻击占用的链始终遵循当前游戏姿态。
            if (blendSteps && p.limb >= 0 && support.weights[p.limb] > 0) {
                p.to.slerp(p.from, 1 - 1 / blendSteps)
            }
        }
        if (blendSteps) blendSteps--
        captured = true
        restoreGameplay()
    }
    const render = (alpha: number): void => {
        if (!captured) return
        for (const p of poses) {
            p.node.position.lerpVectors(p.prev, p.current, alpha)
            p.node.quaternion.slerpQuaternions(p.from, p.to, alpha)
        }
        model.updateDeform?.()
    }
    return {model, contacts: ground.contacts, scale: entity.state.config.scale, restore, restoreGameplay, updateBody, finish, render, levelFor, cost: chains.length}
}

/** 运行时缓冲按角色世界隔离。重建体形或传送后重新采样。 */
export const createPoseProcessing = (shared: SharedWorld) => {
    const processors = new WeakMap<CharacterEntity, ReturnType<typeof createPoseProcessor>>()
    const prepare = (entity: CharacterEntity, model: CreatureModel): void => {
        let processor = processors.get(entity)
        if (processor?.model !== model || processor.scale !== entity.state.config.scale) {
            processor?.restore()
            processor = createPoseProcessor(entity, model, shared)
            processors.set(entity, processor)
        }
        processor.restore()
    }
    let visualInertia = true
    const setVisualInertiaEnabled = (enabled: boolean): void => { visualInertia = enabled }
    let cursor = 0
    const finish = (characters: readonly CharacterEntity[], player: CharacterEntity | undefined): void => {
        let budget = VISUAL_CHAIN_BUDGET - (player ? processors.get(player)?.cost ?? 0 : 0)
        const n = characters.length
        if (n === 0) return
        cursor = (cursor + 1) % n
        for (let i = 0; i < n; i++) {
            const entity = characters[(i + cursor) % n]
            const processor = processors.get(entity)
            if (!processor || entity.state.combat.isDead) continue
            const distance = player ? player.mesh.position.distanceTo(entity.mesh.position) : 0
            const quality = entity === player ? 0 : budget < processor.cost ? 3 : processor.levelFor(distance)
            if (quality < 3 && entity !== player) budget -= processor.cost
            processor.finish(quality, visualInertia)
        }
    }
    const reset = (entity: CharacterEntity): void => {
        processors.get(entity)?.restore()
        processors.delete(entity)
        entity.state.support = createCharacterSupportState(0)
    }
    return {prepare, finish, reset, setVisualInertiaEnabled, get: (entity: CharacterEntity) => processors.get(entity)}
}
