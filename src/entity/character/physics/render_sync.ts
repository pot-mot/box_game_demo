import {Quaternion} from 'three'
import {applyRenderPose, captureObjectRenderPose, resetObjectRenderPose} from '../../../physics/render_interpolation.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {DYING_DURATION} from '../../../character/state_machine/states/dying.ts'
import {COLLIDER_MESH_OPACITY, COLLIDER_MESH_OPACITY_UNSELECTED} from '../render/constants.ts'
import {CHARACTER_DEBUG_VIEWS, type CharacterDebugView as CharacterDebugViewKind} from '../../../character/debug_views.ts'
import {formEyeHeight} from '../body_form/common/geometry.ts'
import {PROJECTILE_RADIUS} from '../projectile/constants.ts'
import {targetHitBoxHalves} from '../combat/melee_executor.ts'
import {cleanupWireframe, createWireframe} from '../../common/render/index.ts'
import {resolvePhases} from '../../../character/combat/attack_phases.ts'
import {holdModeOf} from './equipment_runtime.ts'
import {originToCenterY} from './collider_desc.ts'
import {characterRowText, factionBadgeColor} from './panel_labels.ts'
import type {CharacterRegistry} from './character_registry.ts'
import type {createColliderSync} from './collider_sync.ts'
import type {createPlayerInput} from './player_input.ts'

/* 调试同步入参复用（逐角色顺序调用，避免每物理步分配对象） */
const _debugHurtFallback = {x: 0, y: 0, z: 0, yaw: 0, halfX: 0, halfY: 0, halfZ: 0}
const _debugAttackOptions = {ranged: false, offhandEnabled: true, projectileRadius: 0}

/** 真实位置、插值历史、选中状态、调试显示与列表文案。 */
export const createRenderSync = (
    registry: Pick<CharacterRegistry,
        'processing' | 'characters' | 'aiMap' | 'charById' | 'appearanceModels' | 'facingAngles' | 'debugViews'
        | 'debugVisibility' | 'events' | 'panelInfos'>,
    collision: Pick<ReturnType<typeof createColliderSync>, 'refreshHurtBlocks'>,
    input: Pick<ReturnType<typeof createPlayerInput>, 'getPlayerCharacter'>,
) => {
    const {
        characters, aiMap, charById, appearanceModels, facingAngles, debugViews, debugVisibility, events,
        panelInfos,
    } = registry

    let selectedId: number | undefined
    let debugFocusedOnly = false

    const refreshPlayerLabel = (): void => {
        for (const pi of panelInfos) {
            const ch = charById.get(pi.id)
            if (!ch) continue
            pi.rowTextOf ??= () => characterRowText(ch, aiMap.get(pi.id))
            pi.rowText = pi.rowTextOf()
            pi.badgeLabel = ch.state.identity.isPlayer ? 'P' : `F${ch.state.combat.faction}`
            pi.badgeColor = factionBadgeColor(ch.state.combat.faction, ch.state.identity.isPlayer)
        }
    }

    const markPlayer = (id: number): void => {
        for (const c of characters) c.state.identity.isPlayer = c.state.identity.id === id
        refreshPlayerLabel()
    }

    const unmarkPlayer = (): void => {
        for (const c of characters) c.state.identity.isPlayer = false
        refreshPlayerLabel()
    }

    /** 物理步：把真实物理位置写到渲染根（碰撞体同步需要真实位置，不能是插值位置） */
    const syncTrueTransforms = (): void => {
        for (const entity of characters) {
            if (entity.state.combat.isDead || !entity.body.isEnabled()) continue
            registry.processing.get(entity)?.restoreGameplay()
            const pos = entity.body.translation()
            /* 实体原点在脚底：物理中心回退半高得到原点 Y */
            const originY = pos.y - originToCenterY(entity.state.config)
            entity.mesh.position.set(pos.x, originY, pos.z)
            /* 物理补形使用纯偏航，避免混入展示根的翻滚旋转 */
            entity.mesh.rotation.set(0, facingAngles.get(entity.state.identity.id) ?? 0, 0)
            entity.appearanceGroup.position.set(pos.x, originY, pos.z)
        }
    }

    /** 物理步末：记录角色可视节点的真实变换，供渲染帧滞后一拍插值 */
    const captureRenderState = (): void => {
        for (const entity of characters) {
            if (entity.state.combat.isDead || !entity.body.isEnabled()) continue
            captureObjectRenderPose(entity.mesh)
            captureObjectRenderPose(entity.appearanceGroup)
        }
    }

    const parentRotation = new Quaternion()
    /** 真实物理形状按刚体世界姿态显示，抵消父关节上的视觉修正。 */
    const syncColliderDebug = (entity: CharacterEntity): void => {
        const id = entity.state.identity.id
        if (!debugViews.get(id)?.isVisible('collision')) return
        const meshes = appearanceModels.get(id)?.colliderMeshes
        if (!meshes) return
        for (let i = 0; i < meshes.length; i++) {
            const mesh = meshes[i]
            const collider = entity.colliders[i]
            if (!mesh.parent || !collider) continue
            const p = collider.translation()
            const q = collider.rotation()
            mesh.parent.worldToLocal(mesh.position.set(p.x, p.y, p.z))
            mesh.parent.getWorldQuaternion(parentRotation)
            mesh.quaternion.set(q.x, q.y, q.z, q.w).premultiply(parentRotation.invert())
        }
    }

    /** 渲染帧：按 alpha 写插值后的可视变换（无历史时回退真实变换） */
    const syncPositions = (alpha = 1): void => {
        for (const entity of characters) {
            if (entity.state.combat.isDead || !entity.body.isEnabled()) continue
            registry.processing.get(entity)?.render(alpha)
            if (!applyRenderPose(entity.mesh, alpha)) {
                const pos = entity.body.translation()
                const originY = pos.y - originToCenterY(entity.state.config)
                entity.mesh.position.set(pos.x, originY, pos.z)
                entity.mesh.rotation.set(0, facingAngles.get(entity.state.identity.id) ?? 0, 0)
            }
            if (!applyRenderPose(entity.appearanceGroup, alpha)) {
                /* 无插值历史（首帧 / 编辑暂停 / 体形重建）：位置跟随 mesh，姿态保留 update 写入的真实值 */
                entity.appearanceGroup.position.copy(entity.mesh.position)
            }
            syncColliderDebug(entity)
            if (entity.state.timers.isDying) {
                /* 死亡渐隐以选中态不透明度为基线：未选中角色基线为 0（全程不可见，
                 * 避免覆写选中态透明度导致胶囊在死亡时冒出）；选中角色自胶囊固有透明度渐隐 */
                const fade = 1 - entity.state.timers.dyingTimer / DYING_DURATION
                const selected = entity.state.identity.id === selectedId
                const collision = debugViews.get(entity.state.identity.id)?.isVisible('collision') === true
                const base = collision && !appearanceModels.get(entity.state.identity.id)?.colliderMeshes.length
                    ? (selected ? COLLIDER_MESH_OPACITY : COLLIDER_MESH_OPACITY_UNSELECTED)
                    : 0
                const mat = entity.mesh.material
                if (Array.isArray(mat)) {
                    for (const m of mat) { m.transparent = true; m.opacity = base * fade }
                } else {
                    mat.transparent = true
                    mat.opacity = base * fade
                }
            }
        }
        refreshPlayerLabel()
    }

    const select = (id: number | undefined): void => {
        if (selectedId !== undefined) {
            const prev = charById.get(selectedId)
            if (prev) cleanupWireframe(prev)
        }
        selectedId = id
        events.emit('select', id)
        if (id !== undefined) {
            const entity = charById.get(id)
            if (entity) {
                const line = createWireframe(entity.mesh.geometry)
                entity.mesh.add(line)
                entity.wireframe = line
            }
        }
        /* 选中变更：刷新胶囊透明度与调试线框归属（仅选中角色显示） */
        refreshSelectionVisibility()
    }
    const getSelectedId = (): number | undefined => selectedId

    /** 当前攻击箱是否处于命中 / 释放阶段（用状态机阶段近似命中窗口，供攻击箱高亮） */
    const attackWindowActiveOf = (entity: CharacterEntity): boolean => {
        const combat = entity.state.combat
        if (!combat.attackActive) return false
        const segment = combat.activeSegment
        if (segment === undefined) return false
        const phases = resolvePhases(segment.phases)
        if (combat.phaseIndex >= phases.length) return false
        const name = phases[combat.phaseIndex].name
        return name === 'strike' || name === 'release' || name === 'spin'
    }

    /** 是否有任一战斗 / 视线调试分类开启（全关时跳过逐角色同步，避免每帧分配） */
    const hasCombatDebug = (): boolean =>
        debugVisibility.attack || debugVisibility.hurt || debugVisibility.detect || debugVisibility.vision

    /** 碰撞胶囊可见性与透明度（保留 mesh 可见以承载选中线框；play 等无线框场景可正常剔除） */
    const applyCollisionVisual = (entity: CharacterEntity): void => {
        const view = debugViews.get(entity.state.identity.id)
        const collision = view?.isVisible('collision') === true
        entity.mesh.visible = collision || entity.wireframe !== undefined
        const selected = entity.state.identity.id === selectedId
        const opacity = collision && !appearanceModels.get(entity.state.identity.id)?.colliderMeshes.length
            ? (selected ? COLLIDER_MESH_OPACITY : COLLIDER_MESH_OPACITY_UNSELECTED)
            : 0
        const mat = entity.mesh.material
        if (Array.isArray(mat)) {
            for (const m of mat) m.opacity = opacity
        } else {
            mat.opacity = opacity
        }
    }

    /** 按当前武器与开关同步单个角色的全部调试可视化 */
    const syncCharacterDebug = (
        entity: CharacterEntity,
        x: number, y: number, z: number, yaw: number,
        refreshHurtBlocksNow: boolean,
    ): void => {
        if (!hasCombatDebug() || (debugFocusedOnly && entity.state.identity.id !== selectedId)) return
        const view = debugViews.get(entity.state.identity.id)
        if (view === undefined) return
        const model = appearanceModels.get(entity.state.identity.id)
        if (refreshHurtBlocksNow && view.isVisible('hurt') && model !== undefined) {
            collision.refreshHurtBlocks(entity, model)
        }
        const th = targetHitBoxHalves(entity.state.config)
        _debugHurtFallback.x = x
        _debugHurtFallback.y = y
        _debugHurtFallback.z = z
        _debugHurtFallback.yaw = yaw
        _debugHurtFallback.halfX = th.x
        _debugHurtFallback.halfY = th.y
        _debugHurtFallback.halfZ = th.z
        view.syncHurt(entity.state.hurtBlocks, _debugHurtFallback)
        const weapon = entity.state.combat.weapon
        const curHoldMode = holdModeOf(entity)
        const offhandEnabled = curHoldMode !== 'two_handed' && curHoldMode !== 'sheathed'
        view.setAttackActive(attackWindowActiveOf(entity))
        view.setOffhandAttackEnabled(offhandEnabled)
        _debugAttackOptions.ranged = weapon.type === 'ranged'
        _debugAttackOptions.offhandEnabled = offhandEnabled
        _debugAttackOptions.projectileRadius = PROJECTILE_RADIUS
        view.syncAttack(_debugAttackOptions)
        view.syncDetect(
            weapon.type === 'melee' ? weapon.detectBoxes : undefined,
            weapon.type === 'ranged' ? weapon.range : undefined,
            x, y - originToCenterY(entity.state.config), z,
        )
        const eyeY = y + formEyeHeight(entity.state.config)
        if (view.isVisible('vision')) view.syncVision(x, eyeY, z, yaw, weapon.detectionRange)
    }

    /** 定位单个角色的调试线框（生成 / 瞬移 / 选中切换 / 开关变更时复用） */
    const placeDebugBoxes = (entity: CharacterEntity, x: number, y: number, z: number, yaw: number): void => {
        syncCharacterDebug(entity, x, y, z, yaw, true)
    }

    /** 生成与选择变更共用显示规则，选中线框独立于调试分类。 */
    const applyDebugVisibility = (entity: CharacterEntity): void => {
        const id = entity.state.identity.id
        const view = debugViews.get(id)
        const inScope = !debugFocusedOnly || id === selectedId
        for (const kind of CHARACTER_DEBUG_VIEWS) view?.setVisible(kind, inScope && debugVisibility[kind])
        applyCollisionVisual(entity)
        syncColliderDebug(entity)
    }

    const refreshSelectionVisibility = (): void => {
        for (const entity of characters) {
            applyDebugVisibility(entity)
            if (!hasCombatDebug()) continue
            const p = entity.body.translation()
            placeDebugBoxes(entity, p.x, p.y, p.z, facingAngles.get(entity.state.identity.id) ?? 0)
        }
    }

    /** 复用向量：玩家渲染插值位置（身体中心，供相机 / HUD 使用；禁止逐帧分配） */
    const _playerRenderPos = {x: 0, y: 0, z: 0}
    const getPlayerRenderPosition = (): {readonly x: number; readonly y: number; readonly z: number} | undefined => {
        const player = input.getPlayerCharacter()
        if (player === undefined) return undefined
        _playerRenderPos.x = player.mesh.position.x
        _playerRenderPos.y = player.mesh.position.y + originToCenterY(player.state.config)
        _playerRenderPos.z = player.mesh.position.z
        return _playerRenderPos
    }

    /** 传送 / 体形重建 / 瞬移后重置插值历史，避免从旧位置插值滑行 */
    const resetRenderState = (id: number): void => {
        const entity = charById.get(id)
        if (entity === undefined) return
        registry.processing.reset(entity)
        resetObjectRenderPose(entity.mesh)
        resetObjectRenderPose(entity.appearanceGroup)
    }

    const setCollisionVisible = (visible: boolean): void => {
        for (const kind of CHARACTER_DEBUG_VIEWS) debugVisibility[kind] = visible
        refreshSelectionVisibility()
    }

    const setDebugVisible = (kind: CharacterDebugViewKind, visible: boolean): void => {
        debugVisibility[kind] = visible
        refreshSelectionVisibility()
    }

    const setDebugFocusedOnly = (focusedOnly: boolean): void => {
        debugFocusedOnly = focusedOnly
        refreshSelectionVisibility()
    }

    const forgetSelection = (id: number): void => {
        if (id === selectedId) selectedId = undefined
    }

    return {
        select, getSelectedId, syncTrueTransforms, captureRenderState, syncPositions, getPlayerRenderPosition,
        resetRenderState, setCollisionVisible, setDebugVisible, setDebugFocusedOnly, markPlayer, unmarkPlayer, refreshPlayerLabel,
        syncCharacterDebug, applyDebugVisibility, placeDebugBoxes, forgetSelection,
    }
}
