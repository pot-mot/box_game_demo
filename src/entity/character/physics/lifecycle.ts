import {movementDefaults} from '../../../character/movement.ts'
import {installCharacterInstances} from '../render/instances.ts'
import {DEFAULT_AI_MELEE_PAUSE, DEFAULT_AI_RESUME_RATIO} from '../../../character/ai_strategy/constants.ts'
import {loadOf} from '../../../character/equipment/load.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import {createColliderForBody, setBodyMass} from '../../../physics/rapier_utils.ts'
import {createBodyEnvironment} from '../../../physics/environment.ts'
import {zeroWorldHurtBlock} from '../../../character/hurt_blocks.ts'
import {bodyFormOf, isKnownBodyFormId} from '../body_form/index.ts'
import type {CharacterConfig, CharacterEntity} from '../../../character/types.ts'
import type {AttackConfig} from '../../../character/archetypes.ts'
import {resolveTendency} from '../../../character/faction.ts'
import {spendBlockedHit} from '../../../character/stamina/runtime.ts'
import {createCombatComponent, refreshCombatAttackModules, setCombatEquipment} from '../../../character/combat/types.ts'
import {filterEquipmentState} from '../body_form/common/equip.ts'
import {resolveBodyFormBase} from '../body_form/common/base.ts'
import {EMPTY_EQUIPMENT_STATE} from '../../../character/equipment/types.ts'
import {attackModuleOfBodyState, withAttackModuleBodyState} from '../../../character/state/attack_module_state.ts'
import {weaponAttacksOf} from '../../../character/weapon/catalog.ts'
import {breathModuleOf} from '../../../character/weapon/breath_module.ts'
import {sanitizeLockPoints} from '../../../character/lock_point.ts'
import {createCharacterStateMachine} from '../../../character/state_machine/machine.ts'
import {createCharacterStateMachineData} from '../../../character/state/types.ts'
import {CharacterRuntime} from '../runtime.ts'
import {DEFAULT_ROAMER_INTERVAL} from '../../../character/ai_strategy/origin.ts'
import {notifyAIDamaged} from '../ai/machine.ts'
import {notifyAIKill} from '../ai/origin.ts'
import {DEFAULT_AI_BLOCK_COOLDOWN, DEFAULT_AI_BLOCK_DURATION, DEFAULT_CHASE_LEASH_RADIUS} from '../ai/constants.ts'
import {createCharacterMesh} from '../render/index.ts'
import {createWeaponTrail} from '../appearance/weapon_trail.ts'
import {createAttackVfx} from '../appearance/attack_vfx.ts'
import {DEFAULT_CHARACTER_CONFIG} from '../validation.ts'
import {CHARACTER_LINEAR_DAMPING} from './constants.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'
import {createMaterialEffects, prepareFlashMaterials} from '../combat_vfx/material_effects.ts'
import {createCharacterDebugView} from '../render/debug_view.ts'
import {cleanupWireframe} from '../../common/render/index.ts'
import {FLINCH_DURATION, HEAVY_FLINCH_DURATION} from '../../../character/combat/attack_phases.ts'
import {isWeakFlinchReceptive} from '../../../character/combat/impact.ts'
import {applyEquipmentVisuals, primaryWeaponSlotOf, resolveWeaponIdForSlot, resolveWeaponLoadout, sheathedFallbackForPlan, syncWeaponAppearanceForEntity} from './equipment_runtime.ts'
import {makeColliderDescForSpec, originToCenterY} from './collider_desc.ts'
import {factionBadgeColor} from './panel_labels.ts'
import type {CharacterRegistry} from './character_registry.ts'
import type {createRenderSync} from './render_sync.ts'
import type {createColliderSync} from './collider_sync.ts'
import type {createCombatStep} from './combat_step.ts'

type SpawnOptions = Readonly<Pick<CharacterSaveConfig,
    | 'tendency' | 'faction' | 'isPlayer' | 'equipment' | 'peaceStrategy' | 'combatStrategy'
    | 'navEnabled' | 'aiEnabled' | 'originStrategy' | 'originInterval' | 'chaseLeashRadius'
    | 'aiBlockDuration' | 'aiBlockCooldown' | 'aiMeleePause' | 'aiResumeRatio'
> & {maxHealth?: number; health?: number; loadCapacity?: number}>

/** 角色创建、读档、场景挂载及逆向释放。 */
export const createCharacterLifecycle = (
    registry: Pick<CharacterRegistry,
        'scene' | 'world' | 'processing' | 'characters' | 'aiMap' | 'bodyCharMap' | 'charById' | 'meshBodyHandle'
        | 'aiTargetDirs' | 'appearanceModels' | 'appearanceSystems' | 'weaponTrails' | 'attackVfx' | 'facingAngles'
        | 'previousFacingAngles' | 'smoothedTurnRates' | 'swimPitchAngles' | 'shields' | 'debugViews' | 'equipmentColliderSpecs'
        | 'events' | 'panelInfos' | 'materialEffects'>,
    view: Pick<ReturnType<typeof createRenderSync>, 'getSelectedId' | 'forgetSelection' | 'select' | 'refreshPlayerLabel' | 'placeDebugBoxes' | 'applyDebugVisibility'>,
    collision: Pick<ReturnType<typeof createColliderSync>, 'rebuildEquipmentPhysics' | 'syncCollidersFromNodes'>,
    attacks: Pick<ReturnType<typeof createCombatStep>, 'onAttackEvent' | 'endAttack'>,
    onForgetPose?: (entity: CharacterEntity) => void,
) => {
    const {
        scene, world, characters, aiMap, bodyCharMap, charById, meshBodyHandle, aiTargetDirs, appearanceModels,
        appearanceSystems, weaponTrails, attackVfx, facingAngles, previousFacingAngles, smoothedTurnRates, swimPitchAngles, shields,
        debugViews, equipmentColliderSpecs, events, panelInfos, materialEffects,
    } = registry

    let releaseInstances: (() => void) | undefined
    let nextId = 1

    const spawnEntity = (
        configInput: CharacterConfig,
        attack: AttackConfig,
        x: number, y: number, z: number,
        options: SpawnOptions,
    ): CharacterEntity => {
        const {tendency: tendencyConfig, faction, isPlayer} = options
        const equipment = options.equipment ?? EMPTY_EQUIPMENT_STATE
        const peaceStrategy = options.peaceStrategy ?? 'patrol'
        const combatStrategy = options.combatStrategy ?? 'tactical'
        const navEnabled = options.navEnabled ?? true
        const aiEnabled = options.aiEnabled ?? true
        const originStrategy = options.originStrategy ?? 'resident'
        const originInterval = options.originInterval ?? DEFAULT_ROAMER_INTERVAL
        const chaseLeashRadius = options.chaseLeashRadius ?? DEFAULT_CHASE_LEASH_RADIUS
        const aiBlockDuration = options.aiBlockDuration ?? DEFAULT_AI_BLOCK_DURATION
        const aiBlockCooldown = options.aiBlockCooldown ?? DEFAULT_AI_BLOCK_COOLDOWN

        /* 每个角色必须拥有独立的 config：后续面板改体形 / 生命 / 飞行 / 体力会直接写 state.config。
         * 若直接引用调用方对象（如 DEFAULT_CHARACTER_CONFIG 或 reset 快照），会把模板 / 快照一起改脏，
         * 导致新建角色继承上一个角色的体形（生命 15/12/18 随体形变化）、重置后旧角色也变体形。 */
        const config: CharacterConfig = {
            ...configInput,
            ...(configInput.bodyState !== undefined ? {bodyState: {...configInput.bodyState}} : {}),
            ...(configInput.stamina !== undefined
                ? {
                    stamina: {
                        ...configInput.stamina,
                        ...(configInput.stamina.entryCost !== undefined ? {entryCost: {...configInput.stamina.entryCost}} : {}),
                        ...(configInput.stamina.drainPerSec !== undefined ? {drainPerSec: {...configInput.stamina.drainPerSec}} : {}),
                    },
                }
                : {}),
            ...(configInput.drops !== undefined ? {drops: configInput.drops.map(d => ({...d}))} : {}),
        }
        /* 体形计划（骨架 / 外观 / 碰撞布局 / 受击子块 / 装备槽 / 武器策略）：缺省 = 人形 */
        const plan = bodyFormOf(config.bodyFormId)
        const primarySlot = primaryWeaponSlotOf(plan) ?? 'main_hand'
        /* 全部武器槽：存档 / 天然默认兜底；主槽应用面板数值覆写。 */
        const {equipment: resolvedEquipment, runtimes} = resolveWeaponLoadout(plan, equipment, [{slot: primarySlot, attack}])
        const runtime = runtimes.get(primarySlot) ?? runtimes.values().next().value
        if (runtime === undefined) throw new Error(`体形 ${plan.id} 未配置任何武器槽默认武器`)
        const offhandRuntime = runtimes.get('off_hand')
        const desiredModule = attackModuleOfBodyState(config.bodyState, '')
        const mesh = createCharacterMesh(config)
        /* 实体原点在脚底：mesh/外观模型定位到原点，物理刚体（胶囊）中心上移半高 */
        const halfH = originToCenterY(config)
        mesh.position.set(x, y, z)
        /* 默认按未选中处理：胶囊不透明度置 0（选中后由 refreshSelectionVisibility 恢复；
         * 不能用 visible=false，射线拾取会跳过不可见对象导致无法点选） */
        const spawnMat = mesh.material
        if (Array.isArray(spawnMat)) {
            for (const m of spawnMat) m.opacity = 0
        } else {
            spawnMat.opacity = 0
        }
        scene.add(mesh)

        const model = plan.createModel(config, faction)
        /* 主手为远程时不展示副手（副手仅服务近战三持握模组）；近战时副手挂左手（默认单持） */
        model.equipWeapon({
            main: runtime.weapon.mesh,
            ...(runtime.weapon.mountJointId !== undefined ? {mainMountJointId: runtime.weapon.mountJointId} : {}),
            ...(runtime.weapon.mountRotation !== undefined ? {mainMountRotation: runtime.weapon.mountRotation} : {}),
            mainMounts: runtime.weapon.mounts,
            mainAttackBoxes: runtime.weapon.attackBoxes,
            ...(runtime.weapon.type === 'melee'
                ? {
                    offhand: offhandRuntime?.weapon.mesh,
                    offhandAttackBoxes: offhandRuntime?.weapon.attackBoxes,
                }
                : {}),
        })
        model.group.position.set(x, y, z)
        scene.add(model.group)

        const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
            .lockRotations()
            .setLinearDamping(CHARACTER_LINEAR_DAMPING)
            .setTranslation(x, y + halfH, z)
        const body = world.createRigidBody(bodyDesc)

        /* 碰撞体由体形计划声明（人形 = 上下半竖直胶囊，见 body_form）：首个碰撞体承担地面 / 分离主引用。
         * 竖直胶囊：平底 cuboid 跨过 trimesh 网格顶点线时会被内部棱幽灵水平法线卡死（上坡原地卡住），
         * 圆滑底面无挂点；rapier3d-compat 0.19/0.20 的 FIX_INTERNAL_EDGES 已损坏（开启即穿透）不可用 */
        const colliders = plan.skeleton.colliderLayout.map(spec => createColliderForBody(world, makeColliderDescForSpec(spec, config.scale), body))
        const mainCollider = colliders[0]
        /* 质量恒为 1（对齐 cannon-es master）：击退/磁力/浮力均按 mass=1 计算。
         * 不设置的话 Rapier 按密度 1 × 体积（≈0.04）计算，击退冲量会被放大 25 倍 */
        setBodyMass(body, 1)

        const id = nextId++
        const stateMachineData = createCharacterStateMachineData()
        stateMachineData.air.peak = y
        const stateMachine = createCharacterStateMachine(stateMachineData)
        /* 体形状态统一计算最终数值（基础 + 装备），世界层只应用结果 */
        const finalState = resolveBodyFormBase(
            config.poiseMax !== undefined ? {...plan.base, basePoise: config.poiseMax} : plan.base,
            runtime.weapon,
            resolvedEquipment,
            plan.id,
        )
        const combat = createCombatComponent(
            runtime, faction,
            resolveTendency(tendencyConfig), tendencyConfig, options.maxHealth ?? finalState.maxHealth,
            {
                poiseMax: config.poiseMax ?? plan.base.basePoise,
                ...(config.poiseRegenDelay !== undefined ? {poiseRegenDelay: config.poiseRegenDelay} : {}),
                ...(config.poiseRegenPerSec !== undefined ? {poiseRegenPerSec: config.poiseRegenPerSec} : {}),
                ...(config.knockdownDuration !== undefined ? {knockdownDuration: config.knockdownDuration} : {}),
                ...(config.getUpDuration !== undefined ? {getUpDuration: config.getUpDuration} : {}),
            },
        )
        if (options.loadCapacity !== undefined) combat.load = loadOf(0, options.loadCapacity)
        if (options.health !== undefined) combat.health = options.health
        /* 全部武器槽写入战斗组件；天然武器同样落装备表（角色存档可恢复双拳 / 嘴爪 / 蹄） */
        combat.weapons.clear()
        for (const [slot, slotRuntime] of runtimes) combat.weapons.set(slot, slotRuntime)
        combat.offhand = offhandRuntime
        refreshCombatAttackModules(combat, desiredModule.length > 0 ? desiredModule : undefined, sheathedFallbackForPlan(plan))
        const breathRuntime = runtimes.get('breath')
        const breathModule = breathRuntime !== undefined ? breathModuleOf(breathRuntime.weapon.id) : undefined
        combat.breath = breathModule !== undefined ? {module: breathModule, attacks: weaponAttacksOf(breathModule)} : undefined
        config.bodyState = withAttackModuleBodyState(config.bodyState, combat.attackModule)
        /* 装备数值：按体形槽位校验后汇总（武器 / 护甲 / 肢体 / 天然武器均在此表） */
        combat.baseDefense = plan.base.baseDefense
        combat.baseAttack = plan.base.baseAttack
        combat.baseMoveSpeedMultiplier = plan.base.baseMoveSpeedMultiplier
        setCombatEquipment(combat, combat.baseDefense, resolvedEquipment, plan.id, combat.baseAttack)
        combat.defense = finalState.defense
        combat.attackBonus = finalState.attackBonus
        combat.moveSpeedMultiplier = finalState.moveSpeedMultiplier
        combat.poiseMax = finalState.poise
        if (combat.poise > combat.poiseMax) combat.poise = combat.poiseMax

        const bodyState = config.bodyState ?? {}
        const state = plan.createState({
            id,
            config,
            isPlayer: isPlayer ?? false,
            bodyState,
            combat,
            stateMachine: stateMachineData,
            environment: createBodyEnvironment(),
            ai: {
                aiEnabled,
                navEnabled,
                peaceStrategy,
                combatStrategy,
                originStrategy,
                originInterval,
                chaseLeashRadius,
                aiBlockDuration,
                aiBlockCooldown,
                aiMeleePause: options.aiMeleePause ?? DEFAULT_AI_MELEE_PAUSE,
                aiResumeRatio: options.aiResumeRatio ?? DEFAULT_AI_RESUME_RATIO,
                meleePauseRemaining: 0,
                meleeFollowUpSent: false,
                meleeExhausted: false,
                lastSeenTarget: {x, y, z},
                lostSightTimer: 0,
            },
            hurtProfile: plan.skeleton.hurtProfile,
            hurtBlocks: plan.skeleton.hurtProfile.map(b => zeroWorldHurtBlock(b.id)),
        })
        const entity: CharacterEntity = new CharacterRuntime(
            state,
            {body, mesh, wireframe: undefined, appearanceGroup: model.group, mainCollider, colliders},
            stateMachine,
        )

        bodyCharMap.set(body.handle, entity)
        charById.set(entity.state.identity.id, entity)
        meshBodyHandle.set(entity.mesh, body.handle)
        characters.push(entity)
        if (characters.length === 2) releaseInstances = installCharacterInstances(scene, characters)
        appearanceModels.set(entity.state.identity.id, model)
        /* 按解析后的实际攻击模组与全部武器槽重新同步外观（确保存档 bodyState.attackModule 与非人形多槽位一致） */
        syncWeaponAppearanceForEntity(model, entity)
        /* 装备碰撞 / 受击扩展（天然默认武器也可能带扩展；现有装备为空数组） */
        collision.rebuildEquipmentPhysics(entity)
        /* 体形专属动画系统（每个体形分包自带 base_clips/pose_fns 与调度实现） */
        appearanceSystems.set(entity.state.identity.id, plan.animation.createSystem({onAttackEvent: record => attacks.onAttackEvent(entity, record)}))
        weaponTrails.set(entity.state.identity.id, createWeaponTrail(scene))
        attackVfx.set(entity.state.identity.id, createAttackVfx(scene))
        const debugView = createCharacterDebugView(scene, model)
        debugViews.set(entity.state.identity.id, debugView)
        view.applyDebugVisibility(entity)
        /* 生成时即定位调试线框（编辑暂停态 update 不运行，避免线框滞留在原点）；
         * 可见性由显示控制开关驱动（refreshSelectionVisibility），关闭时不显示；
         * placeDebugBoxes 接收的是物理中心坐标 */
        view.placeDebugBoxes(entity, x, y + halfH, z, 0)

        materialEffects.set(entity.state.identity.id, createMaterialEffects(entity))
        entity.state.combat.onDamageTaken = (amount: number, event) => {
            const c = entity.state.combat
            if (amount > 0) entity.state.interaction.drink = undefined
            c.engagementPending = true
            const source = charById.get(event.sourceId)
            if (source !== undefined) source.state.combat.engagementPending = true
            if (event.blocked) {
                spendBlockedHit(entity.state.stamina)
                /* 同一物理步的后续命中不能继续借用已耗尽的格挡。 */
                if (entity.state.stamina.current === 0) c.blocking = false
            }
            /* 按 id 查效果（体形切换重建外观后替换 map 条目即可，无需重绑回调） */
            materialEffects.get(entity.state.identity.id)?.onDamage(amount)
            /* 记录冲击方向（死亡倒向依据）：伤害事件携带世界水平单位向量，仅在有效方向时覆盖旧值 */
            if (event.dirX !== undefined && event.dirZ !== undefined && (event.dirX !== 0 || event.dirZ !== 0)) {
                entity.state.combat.lastHitDirX = event.dirX
                entity.state.combat.lastHitDirZ = event.dirZ
            }
            /* 韧性结算：命中按削韧值扣除并重置回充延迟 */
            if (event.poiseDamage > 0) {
                c.poise = Math.max(0, c.poise - event.poiseDamage)
                c.poiseRegenDelayTimer = c.poiseRegenDelay
            }
            /* 冲击反应：倒地（韧性归零或 knockdown 级）> 强硬直（打断攻击）> 弱硬直（仅非承诺动作）> 轻（无效果） */
            if (c.health > 0) {
                if (event.impact === 'knockdown' || c.poise <= 0) {
                    c.pendingKnockdown = true
                } else if (event.impact === 'heavy') {
                    if (c.flinchImmunityTimer <= 0) {
                        c.flinchDuration = HEAVY_FLINCH_DURATION
                        c.pendingFlinch = true
                    }
                } else if (event.impact === 'medium' && c.flinchImmunityTimer <= 0
                    && isWeakFlinchReceptive(entity.stateMachine.currentState)) {
                    c.flinchDuration = FLINCH_DURATION
                    c.pendingFlinch = true
                }
            }
            /* 受击转战斗（仇恨）：被背后/视野外攻击或接敌冷却期内挨打时强制还击 */
            const aiCtx = aiMap.get(entity.state.identity.id)
            if (aiCtx && entity.state.combat.health > 0) {
                notifyAIDamaged(aiCtx, entity, characters, event.sourceId)
            }
        }

        /* 击杀钩子（行为原点策略）：存活 → 死亡跳变时触发一次，按击杀者原点策略迁移原点。
         * 边界：非伤害来源 / 自伤 / 击杀者缺失或已死 / 友军误伤 → 全部跳过 */
        entity.state.combat.onDeath = (sourceId) => {
            if (sourceId === undefined || sourceId === entity.state.identity.id) return
            const killer = characters.find(c => c.state.identity.id === sourceId)
            if (!killer || killer.state.combat.isDead) return
            if (!killer.state.combat.attackTendency(killer.state.combat.faction, entity.state.combat.faction)) return
            const killerCtx = aiMap.get(killer.state.identity.id)
            if (!killerCtx) return
            const vp = entity.body.translation()
            const victimFootY = vp.y - originToCenterY(entity.state.config)
            notifyAIKill(killerCtx, killer, {x: vp.x, y: victimFootY, z: vp.z})
        }

        /* 行文本占位：紧接的 view.refreshPlayerLabel() 会写入本地化文本并提供按需重算的 rowTextOf */
        const badgeLabel = isPlayer ? 'P' : `F${faction}`
        panelInfos.push({id, type: 'character', badgeLabel, badgeColor: factionBadgeColor(faction, isPlayer ?? false), rowText: ''})
        view.refreshPlayerLabel()

        return entity
    }

    const spawnAt = (x: number, y: number, z: number): void => {
        /* 默认角色双手均填充空手武器（副手不再留空） */
        const meleePreset: AttackConfig = {weaponId: 'unarmed'}
        const entity = spawnEntity(DEFAULT_CHARACTER_CONFIG, meleePreset, x, y, z, {
            tendency: {tendencyId: 'hostileExceptSelf'}, faction: 0, isPlayer: false,
        })
        view.select(entity.state.identity.id)
    }

    const remove = (id: number): void => {
        const idx = characters.findIndex(c => c.state.identity.id === id)
        if (idx === -1) return
        const entity = characters[idx]
        const wasSelected = id === view.getSelectedId()

        events.emit('delete', id, wasSelected)

        cleanupWireframe(entity)
        attacks.endAttack(entity)

        scene.remove(entity.mesh)
        world.removeRigidBody(entity.body)
        bodyCharMap.delete(entity.body.handle)
        charById.delete(entity.state.identity.id)
        meshBodyHandle.delete(entity.mesh)
        equipmentColliderSpecs.delete(entity.state.identity.id)
        entity.mesh.geometry.dispose()
        const mat = entity.mesh.material
        if (Array.isArray(mat)) mat.forEach(m => m.dispose())
        else mat.dispose()

        const model = appearanceModels.get(entity.state.identity.id)
        if (model) {
            scene.remove(model.group)
            model.dispose()
            appearanceModels.delete(entity.state.identity.id)
        }
        appearanceSystems.delete(entity.state.identity.id)
        weaponTrails.get(entity.state.identity.id)?.dispose()
        weaponTrails.delete(entity.state.identity.id)
        attackVfx.get(entity.state.identity.id)?.dispose()
        attackVfx.delete(entity.state.identity.id)
        registry.processing.reset(entity)
        onForgetPose?.(entity)
        debugViews.get(entity.state.identity.id)?.dispose()
        debugViews.delete(entity.state.identity.id)
        facingAngles.delete(entity.state.identity.id)
        previousFacingAngles.delete(entity.state.identity.id)
        smoothedTurnRates.delete(entity.state.identity.id)
        swimPitchAngles.delete(entity.state.identity.id)
        shields.destroy(entity.state.identity.id)

        characters.splice(idx, 1)
        if (characters.length < 2 && releaseInstances) {
            releaseInstances()
            releaseInstances = undefined
        }
        aiMap.delete(id)
        aiTargetDirs.delete(id)
        materialEffects.delete(id)

        const pi = panelInfos.findIndex(p => p.id === id)
        if (pi !== -1) panelInfos.splice(pi, 1)

        view.forgetSelection(id)
    }

    const add = (saveConfig: CharacterSaveConfig, x: number, y: number, z: number, quat?: {x: number; y: number; z: number; w: number}, opts?: {health?: number}): {id: number} => {
        const plan = bodyFormOf(saveConfig.bodyFormId)
        const cfg: CharacterConfig = {
            speed: saveConfig.speed,
            sprintSpeed: saveConfig.sprintSpeed ?? movementDefaults(plan.id).sprintSpeed,
            jumpHeight: saveConfig.jumpHeight,
            scale: saveConfig.scale,
            /* 体形计划：已知 id 才写入（未知 / 缺省安全回退 humanoid） */
            ...(saveConfig.bodyFormId !== undefined && isKnownBodyFormId(saveConfig.bodyFormId) ? {bodyFormId: saveConfig.bodyFormId} : {}),
            /* 体形专属状态（attackModule + 人形 handedness） */
            ...(saveConfig.bodyState !== undefined ? {bodyState: saveConfig.bodyState} : {}),
            /* 韧性 / 倒地属性：旧档缺字段回退默认（createCombatComponent 内 clamp 默认值） */
            ...(saveConfig.poiseMax !== undefined ? {poiseMax: saveConfig.poiseMax} : {}),
            ...(saveConfig.poiseRegenDelay !== undefined ? {poiseRegenDelay: saveConfig.poiseRegenDelay} : {}),
            ...(saveConfig.poiseRegenPerSec !== undefined ? {poiseRegenPerSec: saveConfig.poiseRegenPerSec} : {}),
            ...(saveConfig.knockdownDuration !== undefined ? {knockdownDuration: saveConfig.knockdownDuration} : {}),
            ...(saveConfig.getUpDuration !== undefined ? {getUpDuration: saveConfig.getUpDuration} : {}),
            ...(saveConfig.flightEnabled !== undefined ? {flightEnabled: saveConfig.flightEnabled} : {}),
            ...(saveConfig.stamina !== undefined ? {stamina: saveConfig.stamina} : {}),
            ...(saveConfig.drops !== undefined ? {drops: saveConfig.drops.map(d => ({...d}))} : {}),
        }
        /* 装备：只保留当前体形声明的槽位与该体形允许的护甲 / 肢体；缺失/非法的武器槽由 spawnEntity 回填天然默认 */
        const equipment = filterEquipmentState(plan.equipSlots, saveConfig.equipment ?? EMPTY_EQUIPMENT_STATE, plan.id)
        const primarySlot = primaryWeaponSlotOf(plan) ?? 'main_hand'
        const mainWeaponId = resolveWeaponIdForSlot(plan, primarySlot, equipment)
        if (mainWeaponId === undefined) throw new Error(`体形 ${plan.id} 缺少武器槽默认武器`)
        const attack: AttackConfig = {weaponId: mainWeaponId}
        const entity = spawnEntity(cfg, attack, x, y, z, {...saveConfig, equipment, health: opts?.health})
        /* 防御 / 攻击：旧档缺字段回退零防御零攻击；装备汇总已在 spawnEntity 内完成 */
        entity.state.combat.baseDefense = saveConfig.defense ?? plan.base.baseDefense
        entity.state.combat.baseAttack = saveConfig.baseAttack ?? plan.base.baseAttack
        entity.state.combat.baseMoveSpeedMultiplier = plan.base.baseMoveSpeedMultiplier
        entity.state.combat.basePoiseMax = saveConfig.poiseMax ?? plan.base.basePoise
        setCombatEquipment(entity.state.combat, entity.state.combat.baseDefense, entity.state.combat.equipment, plan.id, entity.state.combat.baseAttack)
        /* 载入即回满韧性（poiseMax 已含装备汇总） */
        entity.state.combat.poise = entity.state.combat.poiseMax
        /* 额外锁定点：旧档缺字段回退仅默认身体中心点；非法条目由 sanitizeLockPoints 安全剔除 */
        entity.state.lockPoints = sanitizeLockPoints(saveConfig.lockPoints)
        const model = appearanceModels.get(entity.state.identity.id)
        if (model) {
            applyEquipmentVisuals(model, entity)
            prepareFlashMaterials(entity)
        }
        if (quat) {
            entity.body.setRotation(quat, true)
            if (model) collision.syncCollidersFromNodes(entity, model)
        }
        return {id: entity.state.identity.id}
    }

    return {
        spawnAt, add, remove,
    }
}
