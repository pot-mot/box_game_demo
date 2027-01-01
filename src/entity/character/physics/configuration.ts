import {movementDefaults} from '../../../character/movement.ts'
import {createAirState} from '../../../character/state/types.ts'
import {Euler, Quaternion, Vector3} from 'three'
import {canChangeLoad, equipmentWeight, loadOf} from '../../../character/equipment/load.ts'
import {zeroWorldHurtBlock} from '../../../character/hurt_blocks.ts'
import {advanceEngagement} from '../../../character/combat/engagement.ts'
import {refreshStaminaProfile} from '../../../character/stamina/runtime.ts'
import {bodyFormOf, HUMANOID_BODY_FORM, weaponSelectableFor} from '../body_form/index.ts'
import type {CharacterConfig, CharacterEntity} from '../../../character/types.ts'
import type {AttackConfig} from '../../../character/archetypes.ts'
import {type TendencyConfig, resolveTendency} from '../../../character/faction.ts'
import {moduleToDraw, refreshCombatAttackModules, setCombatAttackModule, setCombatBreath, setCombatEquipment, setCombatWeaponSlot, updateShieldBlock, type WeaponSwitchKind} from '../../../character/combat/types.ts'
import type {DefenseProfile} from '../../../character/combat/defense.ts'
import type {DamageTypeProfile} from '../../../character/combat/damage_type.ts'
import {filterEquipmentState} from '../body_form/common/equip.ts'
import {resolveBodyFormBase} from '../body_form/common/base.ts'
import {type EquipmentState, withEquipmentAt} from '../../../character/equipment/types.ts'
import {humanoidBodyStateOf} from '../body_form/humanoid/state/body_state.ts'
import {withAttackModuleBodyState} from '../../../character/state/attack_module_state.ts'
import {weaponAttacksOf} from '../../../character/weapon/catalog.ts'
import {breathModuleOf} from '../../../character/weapon/breath_module.ts'
import {isHandedness} from '../../../character/handedness.ts'
import {sanitizeLockPoints, type LockPointConfig} from '../../../character/lock_point.ts'
import {updateCharacterMesh} from '../render/index.ts'
import {SELECT_PALETTE} from '../appearance/constants.ts'
import {createMaterialEffects, prepareFlashMaterials} from '../combat_vfx/material_effects.ts'
import {cleanupWireframe, createWireframe} from '../../common/render/index.ts'
import {applyEquipmentVisuals, holdModeOf, primaryWeaponSlotOf, resolveWeaponLoadout, sheathedFallbackForPlan, syncWeaponAppearanceForEntity, weaponRuntimeOf, weaponSlotsOfPlan} from './equipment_runtime.ts'
import {WEAPON_SWITCH_DURATION, WEAPON_SWITCH_SWAP_PROGRESS} from './constants.ts'
import {originToCenterY} from './collider_desc.ts'
import type {CharacterRegistry} from './character_registry.ts'
import type {createRenderSync} from './render_sync.ts'
import type {createColliderSync} from './collider_sync.ts'
import type {createCombatStep} from './combat_step.ts'

/** 角色朝向提取复用对象（将旋转后的前向量投影到水平面求朝向，避免每帧分配） */
const _facingForward = new Vector3()
const _facingQuat = new Quaternion()
const _facingEuler = new Euler()

/** 缩放和切换体形都要替换调试几何，只有已选中角色需要重建线框。 */
const refreshColliderMesh = (entity: CharacterEntity): void => {
    updateCharacterMesh(entity.mesh, entity.state.config)
    if (!entity.wireframe) return
    cleanupWireframe(entity)
    entity.wireframe = createWireframe(entity.mesh.geometry)
    entity.mesh.add(entity.wireframe)
}

/** 运行中修改角色属性、体形及装备，并同步物理和外观。 */
export const createCharacterConfiguration = (
    registry: Pick<CharacterRegistry,
        'scene' | 'charById' | 'characters' | 'appearanceModels' | 'appearanceSystems' | 'facingAngles'
        | 'debugViews' | 'materialEffects'>,
    view: Pick<ReturnType<typeof createRenderSync>, 'refreshPlayerLabel' | 'placeDebugBoxes' | 'resetRenderState'>,
    collision: Pick<ReturnType<typeof createColliderSync>, 'rebuildBodyColliders' | 'rebuildEquipmentPhysics' | 'syncCollidersFromNodes'>,
    attacks: Pick<ReturnType<typeof createCombatStep>, 'onAttackEvent'>,
) => {
    const {
        scene, charById, characters, appearanceModels, appearanceSystems, facingAngles, debugViews, materialEffects,
    } = registry

    /** 按当前主手 / 副手武器与持握模式（或非人形全部武器槽）同步外观装配 */
    const syncWeaponAppearance = (entity: CharacterEntity, overrideVisualModule?: string): void => {
        const model = appearanceModels.get(entity.state.identity.id)
        if (model === undefined) return
        syncWeaponAppearanceForEntity(model, entity, overrideVisualModule)
        prepareFlashMaterials(entity)
    }

    const setTransform = (id: number, pos: {x: number; y: number; z: number}, rotDeg: {x: number; y: number; z: number}): void => {
        const entity = charById.get(id)
        if (!entity) return
        /* pos 为脚底原点：物理刚体（胶囊）中心上移半高 */
        const halfH = originToCenterY(entity.state.config)
        entity.body.setTranslation({ x: pos.x, y: pos.y + halfH, z: pos.z }, true)
        entity.state.stateMachine.air = createAirState(pos.y)
        entity.state.physics.groundKeepTimer = 0
        entity.state.physics.groundBodyHandle = null
        entity.state.physics.isOnGround = false
        entity.state.physics.groundFriction = undefined
        entity.mesh.position.set(pos.x, pos.y, pos.z)
        /* 外观动画体一同瞬移（暂停态 syncPositions 不运行，否则模型滞留旧位置） */
        entity.appearanceGroup.position.set(pos.x, pos.y, pos.z)
        /* 朝向：gizmo 旋转弧映射到角色朝向角。
         * rotDeg 为 XYZ 欧拉角（可能是完整旋转的分解，X/Z 为视觉倾斜）。
         * 必须先按 XYZ 顺序合成四元数、再投影前向量求水平朝向：
         * 纯绕 Y 旋转超过 90° 时欧拉 XYZ 会退化为 x=180,y=180-θ,z=180，
         * 若直接取 rotDeg.y 会把朝向压缩到 ±90°、无法转满 360°。 */
        _facingEuler.set(
            rotDeg.x * Math.PI / 180,
            rotDeg.y * Math.PI / 180,
            rotDeg.z * Math.PI / 180,
            'XYZ',
        )
        _facingQuat.setFromEuler(_facingEuler)
        _facingForward.set(0, 0, 1).applyQuaternion(_facingQuat)
        const yaw = Math.atan2(_facingForward.x, _facingForward.z)
        facingAngles.set(id, yaw)
        entity.mesh.quaternion.copy(_facingQuat)
        const model = appearanceModels.get(id)
        if (model) model.group.quaternion.copy(_facingQuat)
        view.placeDebugBoxes(entity, pos.x, pos.y + halfH, pos.z, yaw)
        /* 编辑态瞬移：重置插值历史，避免从旧位置插值滑行 */
        view.resetRenderState(id)
        if (model) collision.syncCollidersFromNodes(entity, model)
    }

    const getFacing = (id: number): number => {
        const rad = facingAngles.get(id) ?? 0
        let deg = (rad * 180 / Math.PI) % 360
        if (deg < 0) deg += 360
        return Math.round(deg * 10) / 10
    }

    const setFacing = (id: number, degrees: number): void => {
        const entity = charById.get(id)
        if (!entity) return
        const normalized = ((degrees % 360) + 360) % 360
        const yaw = normalized * Math.PI / 180
        facingAngles.set(id, yaw)
        /* 暂停态 update 不运行，碰撞胶囊与外观模型立即同步朝向 */
        entity.mesh.rotation.set(0, yaw, 0)
        const model = appearanceModels.get(id)
        if (model) model.group.rotation.set(0, yaw, 0)
        view.resetRenderState(id)
        if (model) collision.syncCollidersFromNodes(entity, model)
        const p = entity.body.translation()
        view.placeDebugBoxes(entity, p.x, p.y, p.z, yaw)
    }

    /** 判定切换过渡动画类型（收刀 / 拔刀 / 换握 / 兽形切姿） */
    const classifyWeaponSwitchKind = (
        fromHold: string | undefined,
        toHold: string | undefined,
    ): WeaponSwitchKind => {
        if (fromHold === undefined && toHold === undefined) return 'creature_stance'
        if (toHold === 'sheathed') return 'sheath'
        if (fromHold === 'sheathed') return 'draw'
        return 'regrip'
    }

    /**
     * 切换攻击模组：模组必须在当前角色全部武器槽解析出的可用表中；
     * 不可用时回退第一个可用模组并返回 false。默认同步更新外观；
     * 传 `{animate: true}` 时启动过渡动画并在中点进度切换视觉挂点。
     */
    const setAttackModule = (id: number, moduleId: string, options?: {readonly animate?: boolean; readonly preserveCooldown?: boolean}): boolean => {
        const entity = charById.get(id)
        if (entity === undefined) return false
        const combat = entity.state.combat
        const supported = combat.attackModules.has(moduleId)
        const next = supported ? moduleId : combat.attackModules.keys().next().value
        if (next === undefined) return false
        if (combat.attackModule !== next) {
            const fromModule = combat.attackModule
            const fromHoldMode = combat.attackModules.get(fromModule)?.def.holdMode
            const toHoldMode = combat.attackModules.get(next)?.def.holdMode
            /* 若上一轮过渡尚未完成且未 swap，先补齐外观避免视觉残留 */
            if (combat.weaponSwitch.active && !combat.weaponSwitch.swapped) {
                syncWeaponAppearance(entity, fromModule)
            }
            setCombatAttackModule(combat, next)
            entity.state.bodyState = withAttackModuleBodyState(entity.state.bodyState, next)
            combat.activeSegment = undefined
            combat.bufferedSegment = undefined
            if (!options?.preserveCooldown) combat.segmentCooldowns.clear()
            if (options?.animate === true) {
                combat.weaponSwitch.active = true
                combat.weaponSwitch.fromModule = fromModule
                combat.weaponSwitch.toModule = next
                combat.weaponSwitch.fromHoldMode = fromHoldMode
                combat.weaponSwitch.toHoldMode = toHoldMode
                combat.weaponSwitch.kind = classifyWeaponSwitchKind(fromHoldMode, toHoldMode)
                combat.weaponSwitch.timer = 0
                combat.weaponSwitch.duration = WEAPON_SWITCH_DURATION
                combat.weaponSwitch.swapped = false
                /* 前半程保持旧挂点外观，到中点 WEAPON_SWITCH_SWAP_PROGRESS 时再切到新挂点 */
                syncWeaponAppearance(entity, fromModule)
            } else {
                combat.weaponSwitch.active = false
                combat.weaponSwitch.swapped = true
                combat.weaponSwitch.timer = 0
                syncWeaponAppearance(entity)
            }
        }
        return supported
    }

    const drawWeapon = (entity: CharacterEntity, animate: boolean): void => {
        const combat = entity.state.combat
        const module = moduleToDraw(combat)
        if (module && !combat.attackActive) {
            setAttackModule(entity.state.identity.id, module.def.id, {animate, preserveCooldown: true})
        }
    }

    const syncEngagement = (entity: CharacterEntity, dt: number): void => {
        const {combat, identity} = entity.state
        const change = advanceEngagement(combat, dt)
        if (change === 'enter') drawWeapon(entity, true)
        if (change === 'leave' && combat.attackModules.has('sheathed')) {
            setAttackModule(identity.id, 'sheathed', {animate: true, preserveCooldown: true})
        }
    }

    /** 推进武器 / 模组切换过渡计时：到中点触发视觉挂点切换，异常状态立即中断并收尾 */
    const tickWeaponSwitch = (entity: CharacterEntity, dt: number): void => {
        const sw = entity.state.combat.weaponSwitch
        if (!sw.active) return
        const st = entity.stateMachine.currentState
        if (entity.state.combat.isDead
            || entity.state.combat.attackActive
            || st === 'dying'
            || st === 'knockdown'
            || st === 'getting_up'
            || st === 'rolling'
            || st === 'flinching'
            || st === 'ladder_mount'
            || st === 'ladder_climb'
            || st === 'ladder_dismount') {
            sw.active = false
            sw.swapped = true
            sw.timer = 0
            syncWeaponAppearance(entity)
            return
        }
        sw.timer += dt
        const progress = sw.duration > 0 ? Math.min(1, sw.timer / sw.duration) : 1
        if (!sw.swapped && progress >= WEAPON_SWITCH_SWAP_PROGRESS) {
            sw.swapped = true
            syncWeaponAppearance(entity)
        }
        if (progress >= 1) {
            sw.active = false
            sw.timer = 0
            if (!sw.swapped) {
                sw.swapped = true
                syncWeaponAppearance(entity)
            }
        }
    }

    /** 玩家攻击模组环切：按当前可用模组表顺序取下一个并触发过渡动画；受限状态不切换 */
    const cyclePlayerAttackModule = (): string | undefined => {
        const entity = characters.find(c => c.state.identity.isPlayer)
        if (entity === undefined) return undefined
        const st = entity.stateMachine.currentState
        if (entity.state.combat.isDead
            || entity.state.combat.attackActive
            || st === 'dying'
            || st === 'knockdown'
            || st === 'getting_up'
            || st === 'rolling'
            || st === 'flinching'
            || st === 'ladder_mount'
            || st === 'ladder_climb'
            || st === 'ladder_dismount') {
            return entity.state.combat.attackModule
        }
        const modules = [...entity.state.combat.attackModules.keys()]
        if (modules.length <= 1) return entity.state.combat.attackModule
        const index = modules.indexOf(entity.state.combat.attackModule)
        const next = modules[(index + 1) % modules.length] ?? modules[0]
        setAttackModule(entity.state.identity.id, next, {animate: true})
        return entity.state.combat.attackModule
    }

    /** 设置额外锁定点：非法条目安全剔除（不抛错），默认身体中心点不受影响 */
    const setLockPoints = (id: number, points: readonly LockPointConfig[]): void => {
        const entity = charById.get(id)
        if (entity === undefined) return
        entity.state.lockPoints = sanitizeLockPoints(points)
    }

    const updateCharacterConfig = (id: number, charCfg: Partial<CharacterConfig>, newAttackSlot?: AttackConfig, newFaction?: number, newMaxHealth?: number, newTendencyConfig?: TendencyConfig, newHealth?: number, newEquipment?: {baseDefense?: DefenseProfile; baseAttack?: DamageTypeProfile; equipment?: EquipmentState}, newOffhand?: AttackConfig | null): void => {
        const entity = charById.get(id)
        if (!entity) return
        /* 先按当前体形解析最终组合，超重时不得留下半套武器、属性或外观变更。 */
        const plan = bodyFormOf(entity.state.config.bodyFormId)
        const combat = entity.state.combat
        const primary = primaryWeaponSlotOf(plan)
        const loadout = newEquipment?.equipment && resolveWeaponLoadout(
            plan, filterEquipmentState(plan.equipSlots, newEquipment.equipment, plan.id), [
                ...(newAttackSlot && primary ? [{slot: primary, attack: newAttackSlot}] : []),
                ...(newOffhand ? [{slot: 'off_hand', attack: newOffhand}] : []),
            ],
        )
        const main = !loadout && newAttackSlot ? weaponRuntimeOf(newAttackSlot) : undefined
        const off = !loadout && newOffhand ? weaponRuntimeOf(newOffhand) : undefined
        const changeMain = main !== undefined && primary !== undefined && weaponSelectableFor(plan, main.weapon)
        const changeOff = !loadout && newOffhand !== undefined && weaponSlotsOfPlan(plan).some(slot => slot.bodyPart === 'off_hand')
            && (!off || weaponSelectableFor(plan, off.weapon))
        let next = loadout?.equipment ?? combat.equipment
        if (changeMain) next = withEquipmentAt(next, 'weapon', primary, main.weapon.id)
        if (changeOff) next = withEquipmentAt(next, 'weapon', 'off_hand', off?.weapon.id)
        if (next !== combat.equipment && !canChangeLoad(combat.load, equipmentWeight(next))) return
        if (charCfg.speed !== undefined && Number.isFinite(charCfg.speed) && charCfg.speed > 0) entity.state.config.speed = charCfg.speed
        if (charCfg.sprintSpeed !== undefined && Number.isFinite(charCfg.sprintSpeed) && charCfg.sprintSpeed > 0) {
            entity.state.config.sprintSpeed = charCfg.sprintSpeed
        }
        if (charCfg.jumpHeight !== undefined) entity.state.config.jumpHeight = charCfg.jumpHeight
        if (charCfg.scale !== undefined) {
            /* 脚底原点锚定：先记录旧原点 Y，scale 变更后物理中心按新半高重定位（脚底不动） */
            const bodyPos = entity.body.translation()
            const originY = bodyPos.y - originToCenterY(entity.state.config)
            view.resetRenderState(id)
            entity.state.config.scale = charCfg.scale

            const model = appearanceModels.get(entity.state.identity.id)
            if (model) {
                model.group.scale.set(entity.state.config.scale, entity.state.config.scale, entity.state.config.scale)
            }

            collision.rebuildBodyColliders(entity)
            collision.rebuildEquipmentPhysics(entity)
            /* 物理中心随新半高上移，mesh/外观模型原点（脚底）保持不变 */
            entity.body.setTranslation({ x: bodyPos.x, y: originY + originToCenterY(entity.state.config), z: bodyPos.z }, true)

            refreshColliderMesh(entity)
        }
        const nextHandedness = charCfg.bodyState?.handedness
        if (nextHandedness !== undefined && isHandedness(nextHandedness)
            && bodyFormOf(entity.state.config.bodyFormId).editor.handedness) {
            /* 惯用手切换：仅人形；主 / 副手槽位与网格镜像迁移（武器网格不重建） */
            entity.state.bodyState = {...entity.state.bodyState, handedness: nextHandedness}
            appearanceModels.get(entity.state.identity.id)?.setHandedness?.(nextHandedness)
        }
        if (changeMain || changeOff) {
            if (changeMain) setCombatWeaponSlot(combat, primary, main)
            if (changeOff) setCombatWeaponSlot(combat, 'off_hand', off)
            combat.equipment = next
            combat.load = loadOf(equipmentWeight(next), combat.load.capacity)
            refreshCombatAttackModules(combat, undefined, sheathedFallbackForPlan(plan))
            entity.state.bodyState = withAttackModuleBodyState(entity.state.bodyState, combat.attackModule)
            updateShieldBlock(combat, holdModeOf(entity))
            combat.activeSegment = undefined
            combat.bufferedSegment = undefined
            combat.segmentCooldowns.clear()
            syncWeaponAppearance(entity)
        }
        if (newFaction !== undefined) {
            entity.state.combat.faction = newFaction
            const model = appearanceModels.get(entity.state.identity.id)
            if (model) model.recolor(SELECT_PALETTE(newFaction))
        }
        if (newMaxHealth !== undefined) {
            entity.state.combat.maxHealth = newMaxHealth
            if (entity.state.combat.health > newMaxHealth) entity.state.combat.health = newMaxHealth
        }
        if (newHealth !== undefined) {
            entity.state.combat.health = Math.max(0, Math.min(newHealth, entity.state.combat.maxHealth))
        }
        /* 韧性属性：基础上界变更须重算「护甲 / 肢体 poise 汇总」，其余参数直接写入战斗组件 */
        if (charCfg.poiseMax !== undefined) {
            entity.state.config.poiseMax = charCfg.poiseMax
            entity.state.combat.basePoiseMax = charCfg.poiseMax
            setCombatEquipment(entity.state.combat, entity.state.combat.baseDefense, entity.state.combat.equipment, bodyFormOf(entity.state.config.bodyFormId).id)
        }
        if (charCfg.poiseRegenDelay !== undefined) {
            entity.state.config.poiseRegenDelay = charCfg.poiseRegenDelay
            entity.state.combat.poiseRegenDelay = charCfg.poiseRegenDelay
        }
        if (charCfg.poiseRegenPerSec !== undefined) {
            entity.state.config.poiseRegenPerSec = charCfg.poiseRegenPerSec
            entity.state.combat.poiseRegenPerSec = charCfg.poiseRegenPerSec
        }
        if (charCfg.knockdownDuration !== undefined) {
            entity.state.config.knockdownDuration = charCfg.knockdownDuration
            entity.state.combat.knockdownDuration = charCfg.knockdownDuration
        }
        if (charCfg.getUpDuration !== undefined) {
            entity.state.config.getUpDuration = charCfg.getUpDuration
            entity.state.combat.getUpDuration = charCfg.getUpDuration
        }
        if (charCfg.flightEnabled !== undefined) entity.state.config.flightEnabled = charCfg.flightEnabled
        if (charCfg.stamina !== undefined) entity.state.config.stamina = charCfg.stamina
        if (newTendencyConfig) {
            entity.state.combat.attackTendency = resolveTendency(newTendencyConfig)
            entity.state.combat.tendencyConfig = newTendencyConfig
        }
        if (newEquipment) {
            if (loadout) {
                if (newAttackSlot || newOffhand !== undefined) {
                    combat.activeSegment = undefined
                    combat.bufferedSegment = undefined
                    combat.segmentCooldowns.clear()
                }
                entity.state.combat.weapons.clear()
                for (const [slot, runtime] of loadout.runtimes) entity.state.combat.weapons.set(slot, runtime)
                entity.state.combat.offhand = loadout.runtimes.get('off_hand')
                refreshCombatAttackModules(entity.state.combat, entity.state.combat.attackModule, sheathedFallbackForPlan(plan))
                const breathRuntime = loadout.runtimes.get('breath')
                const breathModule = breathRuntime !== undefined ? breathModuleOf(breathRuntime.weapon.id) : undefined
                entity.state.combat.breath = breathModule !== undefined ? {module: breathModule, attacks: weaponAttacksOf(breathModule)} : undefined
                entity.state.bodyState = withAttackModuleBodyState(entity.state.bodyState, entity.state.combat.attackModule)
            }
            setCombatEquipment(
                entity.state.combat,
                newEquipment.baseDefense ?? entity.state.combat.baseDefense,
                next,
                plan.id,
                newEquipment.baseAttack,
            )
            const model = appearanceModels.get(entity.state.identity.id)
            if (model) {
                if (newEquipment.equipment !== undefined) {
                    applyEquipmentVisuals(model, entity)
                    collision.rebuildEquipmentPhysics(entity)
                    syncWeaponAppearance(entity)
                }
            }
        }
        refreshStaminaProfile(
            entity.state.stamina,
            entity.state.config,
            entity.state.combat,
            bodyFormOf(entity.state.config.bodyFormId).id,
        )
        view.refreshPlayerLabel()
    }

    /** 设置 / 卸下吐息模组（仅声明 breath 武器槽的体形；未知 id 视为卸下） */
    const setBreathModule = (id: number, breathModuleId: string | undefined): void => {
        const entity = charById.get(id)
        if (entity === undefined) return
        const plan = bodyFormOf(entity.state.config.bodyFormId)
        const hasBreathSlot = plan.equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'breath')
        if (!hasBreathSlot) {
            entity.state.combat.equipment = withEquipmentAt(entity.state.combat.equipment, 'weapon', 'breath', undefined)
            setCombatBreath(entity.state.combat, undefined)
            refreshStaminaProfile(entity.state.stamina, entity.state.config, entity.state.combat, plan.id)
            return
        }
        /* 缺失 / 未知 id 回填该体形天然默认吐息（不再把吐息槽清空） */
        const module = breathModuleOf(breathModuleId) ?? breathModuleOf(plan.defaultWeaponLoadout.breath)
        if (module === undefined) {
            entity.state.combat.equipment = withEquipmentAt(entity.state.combat.equipment, 'weapon', 'breath', undefined)
            setCombatBreath(entity.state.combat, undefined)
            refreshStaminaProfile(entity.state.stamina, entity.state.config, entity.state.combat, plan.id)
            return
        }
        entity.state.combat.equipment = withEquipmentAt(entity.state.combat.equipment, 'weapon', 'breath', module.id)
        setCombatBreath(entity.state.combat, {module, attacks: weaponAttacksOf(module)})
        entity.state.bodyState = withAttackModuleBodyState(entity.state.bodyState, entity.state.combat.attackModule)
        refreshStaminaProfile(entity.state.stamina, entity.state.config, entity.state.combat, plan.id)
    }

    /**
     * 运行时切换体形（基础模组）：重建骨架 / 外观 / 碰撞体 / 受击子块，重解析武器与装备，重设数值。
     * 脚底原点保持不变；未知 id 或切换为同一体形时安全返回 false。
     */
    const setBodyForm = (id: number, planId: string): boolean => {
        const entity = charById.get(id)
        if (entity === undefined) return false
        const plan = bodyFormOf(planId)
        /* 未知 id 拒绝（不静默回退）；同一体形无操作 */
        if (plan.id !== planId) return false
        if (bodyFormOf(entity.state.config.bodyFormId).id === plan.id) return false

        const bodyPos = entity.body.translation()
        const originY = bodyPos.y - originToCenterY(entity.state.config)
        const oldModel = appearanceModels.get(entity.state.identity.id)
        /* 记录当前朝向：编辑暂停态 update 不运行（不会每帧写回 model.group 朝向），
         * 重建模型后必须复原，否则新体形会复位到 +Z 正前方、丢失当前朝左 / 朝后的朝向 */
        const oldFacingQuat = oldModel?.group.quaternion.clone()

        /* 1) 记录体形 id（humanoid 用缺省表示，便于旧档兼容） */
        if (plan.id === HUMANOID_BODY_FORM.id) delete entity.state.config.bodyFormId
        else entity.state.config.bodyFormId = plan.id
        Object.assign(entity.state.config, movementDefaults(plan.id))

        /* 2) 武器策略：武器只属于一种体形 → 切体形清空全部武器槽，由新体形天然默认回填。
         * 护甲 / 肢体按新体形槽位 + allowedBodyFormIds 过滤后保留（同名槽位的跨体形装备丢弃）。 */
        const newFormId = plan.id
        let equipment = filterEquipmentState(plan.equipSlots, {
            limb: entity.state.combat.equipment.limb,
            weapon: {},
            armor: entity.state.combat.equipment.armor,
        }, plan.id)
        const loadout = resolveWeaponLoadout(plan, equipment)
        equipment = loadout.equipment
        entity.state.combat.weapons.clear()
        for (const [slot, runtime] of loadout.runtimes) entity.state.combat.weapons.set(slot, runtime)
        entity.state.combat.offhand = loadout.runtimes.get('off_hand')
        refreshCombatAttackModules(entity.state.combat)
        const breathRuntime = loadout.runtimes.get('breath')
        const breathModule = breathRuntime !== undefined ? breathModuleOf(breathRuntime.weapon.id) : undefined
        entity.state.combat.breath = breathModule !== undefined ? {module: breathModule, attacks: weaponAttacksOf(breathModule)} : undefined
        const carriedHandedness = humanoidBodyStateOf(entity.state.bodyState).handedness
        entity.state.bodyState = newFormId === HUMANOID_BODY_FORM.id ? {handedness: carriedHandedness} : {}
        entity.state.bodyState = withAttackModuleBodyState(entity.state.bodyState, entity.state.combat.attackModule)
        /* 3) 装备过滤 + 汇总（防御 / 加成 / 移速 / 韧性） */
        entity.state.combat.equipment = equipment
        setCombatEquipment(entity.state.combat, entity.state.combat.baseDefense, equipment, newFormId, entity.state.combat.baseAttack)
        const finalState = resolveBodyFormBase(
            entity.state.config.poiseMax !== undefined ? {...plan.base, basePoise: entity.state.config.poiseMax} : plan.base,
            entity.state.combat.weapon,
            equipment,
            newFormId,
        )
        entity.state.combat.defense = finalState.defense
        entity.state.combat.attackBonus = finalState.attackBonus
        entity.state.combat.moveSpeedMultiplier = finalState.moveSpeedMultiplier
        entity.state.combat.poiseMax = finalState.poise
        if (entity.state.combat.poise > entity.state.combat.poiseMax) entity.state.combat.poise = entity.state.combat.poiseMax
        refreshStaminaProfile(entity.state.stamina, entity.state.config, entity.state.combat, newFormId)

        /* 4) 重建外观模型（dispose 旧模型 → 按新 plan 建模型） */
        if (oldModel !== undefined) {
            scene.remove(oldModel.group)
            oldModel.dispose()
        }
        const model = plan.createModel(entity.state.config, entity.state.combat.faction)
        appearanceModels.set(entity.state.identity.id, model)
        debugViews.get(entity.state.identity.id)?.setModel(model)
        entity.appearanceGroup = model.group
        /* 动画系统亦按新体形重建：否则切体形后仍由旧体形的动作数据驱动（关节不匹配 → 冻结） */
        appearanceSystems.set(entity.state.identity.id, plan.animation.createSystem({onAttackEvent: record => attacks.onAttackEvent(entity, record)}))

        /* 5) 生命值档位：体形覆写（缺省沿用武器类型档位） */
        const maxHP = finalState.maxHealth
        entity.state.combat.maxHealth = maxHP
        if (entity.state.combat.health > maxHP) entity.state.combat.health = maxHP

        /* 6) 受击子块与碰撞体按新 plan 重建 */
        entity.state.hurtProfile = plan.skeleton.hurtProfile
        entity.state.hurtBlocks = plan.skeleton.hurtProfile.map(b => zeroWorldHurtBlock(b.id))
        collision.rebuildBodyColliders(entity)

        /* 7) 装配外观：武器 / 护甲 / 肢体 / 持握 / 阵营色 */
        model.group.position.set(bodyPos.x, originY, bodyPos.z)
        if (oldFacingQuat !== undefined) model.group.quaternion.copy(oldFacingQuat)
        scene.add(model.group)
        applyEquipmentVisuals(model, entity)
        collision.rebuildEquipmentPhysics(entity)
        syncWeaponAppearance(entity)
        model.recolor(SELECT_PALETTE(entity.state.combat.faction))
        updateShieldBlock(entity.state.combat, holdModeOf(entity))
        /* 材质效果重绑到新外观（旧快照作废） */
        materialEffects.set(entity.state.identity.id, createMaterialEffects(entity))

        /* 8) 物理中心随新体形中心偏移重定位（脚底不动），调试胶囊 mesh 同步 */
        entity.body.setTranslation({x: bodyPos.x, y: originY + originToCenterY(entity.state.config), z: bodyPos.z}, true)
        entity.mesh.position.set(bodyPos.x, originY, bodyPos.z)
        refreshColliderMesh(entity)

        view.refreshPlayerLabel()
        /* 体形重建：新外观节点无插值历史，按重建后的真实位姿初始化 */
        view.resetRenderState(id)
        return true
    }

    /** 设置角色当前韧性：夹取到 0..poiseMax（受击 / 回充仍由战斗系统驱动） */
    const setPoise = (id: number, value: number): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.combat.poise = Math.max(0, Math.min(value, entity.state.combat.poiseMax))
    }

    /** 设置角色当前体力：夹取到 0..max（消耗 / 恢复仍由状态机驱动） */
    const setStamina = (id: number, value: number): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.stamina.current = Math.max(0, Math.min(value, entity.state.stamina.max))
    }

    return {
        setTransform, getFacing, setFacing, setAttackModule, cyclePlayerAttackModule, tickWeaponSwitch, drawWeapon, syncEngagement, setLockPoints,
        updateCharacterConfig, setBreathModule, setBodyForm, setPoise, setStamina,
    }
}
