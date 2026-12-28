import {Vector3} from 'three'
import type {CharacterEntity} from '../../../character/types.ts'
import {createCharacterSupportState} from '../../../character/state/support.ts'
import {createRuntimeLimbChain} from '../../../skeleton/runtime_ik/limb_solver.ts'
import type {SharedWorld} from '../../../physics/world.ts'
import type {CreatureModel} from '../appearance/types.ts'
import {bodyFormOf} from '../body_form/index.ts'
import {createGrounding} from './grounding/grounding.ts'
import {compilePoseTasks} from './tasks.ts'
import {LEVEL_DISTANCE, LOD_BLEND_STEPS, LOD_HYSTERESIS, VISUAL_CHAIN_BUDGET} from './constants.ts'
import {sampleSupport} from './support_curve.ts'

const createProcessor = (entity: CharacterEntity, model: CreatureModel, shared: SharedWorld) => {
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
    const ground = createGrounding(entity, model, shared, chains, tasks.map(task => task.def))
    const nodes = new Set([...chains.flatMap(chain => chain.joints), ...branches.flatMap(entry => entry.children)])
    for (const id of ['body', 'spine']) {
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
        const active = entity.state.physics.isOnGround && (state === 'idle' || state === 'walking'
            || state === 'sprinting' || state === 'attacking' || state === 'blocking' || state === 'guard_broken'
            || state === 'flinching' || state === 'interacting' || state === 'getting_up')
        const mounts = state === 'attacking' ? entity.state.combat.activeSegment?.hitMountJointIds : undefined
        const mirror = form.editor.handedness && entity.state.animation.params.handedness === 'left'
        for (let i = 0; i < tasks.length; i++) {
            const def = tasks[i].def
            swing[i] = 0
            let weight = active ? 1 : 0
            if (mounts) for (const id of mounts) if (def.joints.includes(id)) weight = 0
            if (weight && progress !== undefined) {
                const sprint = state === 'sprinting'
                const preview = support.preview?.index === i ? support.preview : undefined
                const stance = preview?.stance ?? (sprint ? def.sprintStance ?? def.stance : def.stance)
                const offset = preview?.phase ?? (sprint ? def.run : def.walk)
                const phase = (progress + offset + (mirror ? 0.5 : 0)) % 1
                if (phase >= stance) {
                    weight = 0
                    swing[i] = Math.sin(Math.PI * (phase - stance) / (1 - stance)) ** 2
                } else weight = sampleSupport(phase, stance)
            }
            support.weights[i] = weight
        }
        captureBranches()
        ground.updateBody(dt, support.weights, active && state === 'attacking', active ? swing : undefined)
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
    const finish = (quality: 0 | 1 | 2 | 3): void => {
        if (captured && (quality === 3) !== (previousLevel === 3)) blendSteps = LOD_BLEND_STEPS
        previousLevel = quality
        captureBranches()
        ground.updateVisual(support.weights, swing, quality)
        restoreBranches()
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
    return {model, scale: entity.state.config.scale, restore, restoreGameplay, updateBody, finish, render, levelFor, cost: chains.length}
}

/** 运行时缓冲按角色世界隔离。重建体形或传送后重新采样。 */
export const createPoseProcessing = (shared: SharedWorld) => {
    const processors = new WeakMap<CharacterEntity, ReturnType<typeof createProcessor>>()
    const prepare = (entity: CharacterEntity, model: CreatureModel): void => {
        let processor = processors.get(entity)
        if (processor?.model !== model || processor.scale !== entity.state.config.scale) {
            processor = createProcessor(entity, model, shared)
            processors.set(entity, processor)
        }
        processor.restore()
    }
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
            processor.finish(quality)
        }
    }
    const reset = (entity: CharacterEntity): void => {
        processors.get(entity)?.restore()
        processors.delete(entity)
        entity.state.support = createCharacterSupportState(0)
    }
    return {prepare, finish, reset, get: (entity: CharacterEntity) => processors.get(entity)}
}
