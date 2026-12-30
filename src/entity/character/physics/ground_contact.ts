import {bodyFormOf} from '../body_form/index.ts'
import {Quaternion, Vector3} from 'three'
import {resetBodyEnvironment} from '../../../physics/environment.ts'
import {queryColliderContacts} from '../../../physics/contact_tracking.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {formBodyRadius} from '../body_form/common/geometry.ts'
import {collisionCategoryOf} from '../../../physics/collision_category.ts'
import {CHARACTER_SEPARATION_SPEED} from './constants.ts'
import {type GroundContactLike, resolveGroundState} from './ground_state.ts'
import {computeSeparation, separationSlopeDy} from './separation.ts'
import {originToCenterY} from './collider_desc.ts'
import type {CharacterRegistry} from './character_registry.ts'

/** 地面判定、移动支撑、环境速度与步末角色分离。 */
export const createGroundContact = (
    registry: Pick<CharacterRegistry,
        'shared' | 'world' | 'characters' | 'bodyCharMap' | 'contactTracker'>,
) => {
    const {shared, world, characters, bodyCharMap, contactTracker} = registry

    /* 移动支撑携带的临时对象（逐角色顺序使用，避免帧内分配） */
    const _supportAxis = new Vector3()
    const _supportQuat = new Quaternion()
    const _supportVec = new Vector3()
    /* 地面检测排除角色接触：否则对方竖直胶囊的近水平侧面法线会成为 groundNormal，
     * 瞬态坡面投影把水平速度转成垂直速度（翻滚撞人时表现为「跳到对方头顶」），也会误判为着地而站在对方身上 */
    const canSupport = (groups: number) => collisionCategoryOf(groups) !== 'character'
    const buildGroundContacts = (entity: CharacterEntity): GroundContactLike[] => {
        const layout = bodyFormOf(entity.state.config.bodyFormId).skeleton.colliderLayout
        const contacts: GroundContactLike[] = []
        for (let i = 0; i < entity.colliders.length; i++) {
            const spec = layout[i]
            if (i !== 0 && !(spec?.kind === 'capsule' && spec.groundSupport)) continue
            const collider = entity.colliders[i]
            const pairs = contactTracker.pairsInvolving(collider.handle)
            if (pairs.length) contacts.push(...queryColliderContacts(world, collider, pairs, canSupport))
        }
        return contacts
    }

    /**
     * 移动支撑携带（**步进前的位置携带**）：对「本帧真实接触支撑某个移动平台」的角色，按平台本帧
     * 位移/转动平移其位姿。做法在物理步进**之前**调用——平台同级已瞬移到新位姿，乘客随之对齐，
     * 步进时二者无穿透 → 碰撞解算不产生额外冲量，故上升不抖、下降不落/地循环；跳跃/下落因无真实接触
     * 而自动不携带。这避免了「运动学推挤 + 速度叠加」在上升时的双倍顶起。
     */
    const applySupportCarry = (dt: number): void => {
        if (!(dt > 0)) return
        for (const entity of characters) {
            if (entity.state.combat.isDead || !entity.body.isEnabled()) continue
            const handle = entity.state.physics.groundBodyHandle
            if (handle === null || handle === undefined) continue
            const support = shared.movingSupports.get(handle)
            if (support === undefined) continue
            const {v, w} = support
            let px = 0
            let py = 0
            let pz = 0
            const rotating = w.x !== 0 || w.y !== 0 || w.z !== 0
            if (rotating) {
                const supportBody = world.getRigidBody(handle)
                if (supportBody) {
                    const c = supportBody.translation()
                    const p = entity.body.translation()
                    const wLen = Math.hypot(w.x, w.y, w.z)
                    const angle = wLen * dt
                    _supportAxis.set(w.x / wLen, w.y / wLen, w.z / wLen)
                    _supportQuat.setFromAxisAngle(_supportAxis, angle)
                    _supportVec.set(p.x - c.x, p.y - c.y, p.z - c.z).applyQuaternion(_supportQuat)
                    px = (c.x + _supportVec.x) - p.x
                    py = (c.y + _supportVec.y) - p.y
                    pz = (c.z + _supportVec.z) - p.z
                }
            }
            const dx = px + v.x * dt
            const dy = py + v.y * dt
            const dz = pz + v.z * dt
            if (dx === 0 && dy === 0 && dz === 0) continue
            const p = entity.body.translation()
            entity.body.setTranslation({x: p.x + dx, y: p.y + dy, z: p.z + dz}, true)
        }
    }

    /** 每帧在 area 场写入前清零全部角色的环境场（main.ts 在每个 preSync 循环前调用） */
    const clearEnvironments = (): void => {
        for (const entity of characters) resetBodyEnvironment(entity.state.environment)
    }
    /**
     * 环境场应用（状态机之后）：area 场（浮力 / 风 / 方向重力）写入的额外加速度与流速
     * 在此叠加到速度。必须晚于 `stateMachine.update`——否则水平分量会被各 handler 的
     * `setLinvel` 绝对覆写抹掉（这正是水此前对角色「无效」的根因）。
     */
    const applyEnvironment = (entity: CharacterEntity, dt: number): void => {
        const env = entity.state.environment
        const hasAccel = env.accel.x !== 0 || env.accel.y !== 0 || env.accel.z !== 0
        if (!hasAccel && env.flowBlend <= 0) return
        const blend = env.flowBlend > 0 ? Math.min(1, env.flowBlend * dt) : 0
        const v = entity.body.linvel()
        entity.body.setLinvel({
            x: v.x + (env.flow.x - v.x) * blend + env.accel.x * dt,
            y: v.y + (env.flow.y - v.y) * blend + env.accel.y * dt,
            z: v.z + (env.flow.z - v.z) * blend + env.accel.z * dt,
        }, true)
    }

    const checkGround = (entity: CharacterEntity, dt: number): void => {
        // 离地首步仍可能读到上一物理步的接触对，不能重新启动地面宽限计时。
        const rising = entity.state.stateMachine.currentState === 'jumping' && entity.body.linvel().y > 0
        const contacts = rising ? [] : buildGroundContacts(entity)
        const next = resolveGroundState(contacts, entity.body.handle, {
            isOnGround: entity.state.physics.isOnGround,
            groundNormal: entity.state.physics.groundNormal,
            groundKeepTimer: entity.state.physics.groundKeepTimer,
            groundBodyHandle: entity.state.physics.groundBodyHandle,
        }, dt)
        entity.state.physics.isOnGround = next.isOnGround
        entity.state.physics.groundNormal = next.groundNormal
        entity.state.physics.groundKeepTimer = next.groundKeepTimer
        entity.state.physics.groundBodyHandle = next.groundBodyHandle
        const support = next.groundBodyHandle === null || next.groundBodyHandle === undefined
            || next.groundBodyHandle === shared.groundBody.handle
            ? undefined : world.getRigidBody(next.groundBodyHandle)
        const collider = support && support.numColliders() > 0 ? support.collider(0) : undefined
        if (collider && collisionCategoryOf(collider.collisionGroups()) === 'terrain') {
            entity.state.physics.groundFriction = collider.friction()
        } else if (!next.isOnGround || next.groundBodyHandle !== null && next.groundBodyHandle !== undefined) {
            entity.state.physics.groundFriction = undefined
        }
    }

    const separated = new Set<string>()
    const separateCharacters = (): void => {
        /* 强制水平分离重叠的角色 — 遍历活跃接触对兜底防止卡死 */
        separated.clear()
        for (const pair of contactTracker.pairs.values()) {
            const colliderA = world.getCollider(pair.colliderAHandle)
            const colliderB = world.getCollider(pair.colliderBHandle)
            if (!colliderA || !colliderB) continue
            const bodyA = colliderA.parent()
            const bodyB = colliderB.parent()
            if (!bodyA || !bodyB) continue
            const ai = bodyCharMap.get(bodyA.handle)
            const aj = bodyCharMap.get(bodyB.handle)
            if (!ai || !aj) continue
            if (ai.state.combat.isDead || aj.state.combat.isDead) continue

            const key = ai.state.identity.id < aj.state.identity.id ? `${ai.state.identity.id}-${aj.state.identity.id}` : `${aj.state.identity.id}-${ai.state.identity.id}`
            if (separated.has(key)) continue
            separated.add(key)

            const aPos = bodyA.translation()
            const bPos = bodyB.translation()
            const sep = computeSeparation({
                aiX: aPos.x, aiZ: aPos.z,
                ajX: bPos.x, ajZ: bPos.z,
                radiusA: formBodyRadius(ai.state.config),
                radiusB: formBodyRadius(aj.state.config),
            }, CHARACTER_SEPARATION_SPEED)
            if (!sep) continue

            /* 斜坡上水平平移需要沿坡面补偿 Y，否则碰撞体埋进坡面（穿模 + 暴力弹出） */
            const aDy = separationSlopeDy(ai.state.physics.isOnGround, ai.state.physics.groundNormal, sep.aiDx, sep.aiDz)
            const bDy = separationSlopeDy(aj.state.physics.isOnGround, aj.state.physics.groundNormal, sep.ajDx, sep.ajDz)
            bodyA.setTranslation({ x: aPos.x + sep.aiDx, y: aPos.y + aDy, z: aPos.z + sep.aiDz }, true)
            bodyB.setTranslation({ x: bPos.x + sep.ajDx, y: bPos.y + bDy, z: bPos.z + sep.ajDz }, true)

            const aAfter = bodyA.translation()
            ai.mesh.position.set(aAfter.x, aAfter.y - originToCenterY(ai.state.config), aAfter.z)
            ai.appearanceGroup.position.set(aAfter.x, aAfter.y - originToCenterY(ai.state.config), aAfter.z)
            const bAfter = bodyB.translation()
            aj.mesh.position.set(bAfter.x, bAfter.y - originToCenterY(aj.state.config), bAfter.z)
            aj.appearanceGroup.position.set(bAfter.x, bAfter.y - originToCenterY(aj.state.config), bAfter.z)

            const aVel = bodyA.linvel()
            const bVel = bodyB.linvel()
            bodyA.setLinvel({ x: aVel.x + sep.aiVx, y: aVel.y, z: aVel.z + sep.aiVz }, true)
            bodyB.setLinvel({ x: bVel.x + sep.ajVx, y: bVel.y, z: bVel.z + sep.ajVz }, true)

            bodyA.wakeUp()
            bodyB.wakeUp()
        }
    }

    return {
        applySupportCarry, clearEnvironments, checkGround, applyEnvironment, separateCharacters,
    }
}
