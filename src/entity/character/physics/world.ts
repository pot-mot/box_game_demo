import type {CreatureModel} from '../appearance/types.ts'
import {createStepUp} from './step_up.ts'
import {sampleAir, syncAirPhysics} from './air.ts'
import type {Mesh, Scene, Vector3} from 'three'
import type {ProjectileSystem} from '../projectile/types.ts'
import type RAPIER from '@dimforge/rapier3d-compat'
import type {SharedWorld} from '../../../physics/world.ts'
import type {CharacterConfig, CharacterEntity} from '../../../character/types.ts'
import type {LadderClimbState} from '../../../character/state/types.ts'
import {LADDER_BOTTOM_START_OFFSET, LADDER_TOP_START_OFFSET} from '../../../character/state_machine/constants.ts'
import type {AttackConfig} from '../../../character/archetypes.ts'
import type {TendencyConfig} from '../../../character/faction.ts'
import type {AttackResult} from '../../../character/combat/types.ts'
import type {DefenseProfile} from '../../../character/combat/defense.ts'
import type {DamageTypeProfile} from '../../../character/combat/damage_type.ts'
import type {EquipmentState} from '../../../character/equipment/types.ts'
import type {LockPointConfig} from '../../../character/lock_point.ts'
import type {AttackKey} from '../../../character/weapon/attack_chain.ts'
import type {SpawnBoxCallback} from '../ai/types.ts'
import type {LineOfSightChecker} from '../ai/line_of_sight.ts'
import type {CombatSubStrategy, PeaceSubStrategy, OriginSubStrategy} from '../../../character/ai_strategy/types.ts'
import type {PeaceConfig} from '../../../character/ai_strategy/peace.ts'
import type {CharacterDebugView as CharacterDebugViewKind} from '../../../character/debug_views.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'
import type {WorldDamageTargetProvider} from '../../../character/combat/world_targets.ts'
import type {EntityInfoSource} from '../../common/types/entity_info.ts'
import {createCharacterPanel} from '../ui/panel.ts'
import {createCharacterRegistry} from './character_registry.ts'
import {shiftCharacterOrigin} from './shift_origin.ts'
import {createGroundContact} from './ground_contact.ts'
import {createColliderSync} from './collider_sync.ts'
import {createPlayerInput} from './player_input.ts'
import {createAIBridge} from './ai_bridge.ts'
import {createRenderSync} from './render_sync.ts'
import {contactStep} from '../combat/hitstop.ts'
import {createCombatStep} from './combat_step.ts'
import {createCharacterLifecycle} from './lifecycle.ts'
import {createCharacterConfiguration} from './configuration.ts'
import {createPoseStep} from './pose_step.ts'
import {originToCenterY} from './collider_desc.ts'
import {bodyFormOf} from '../body_form/index.ts'
import {LADDER_CLEARANCE_PADDING, LADDER_MIN_CLEARANCE} from './constants.ts'

/** Rapier 带 body/bodyHandle 反查的超类型 */
type CharacterRigidBody = RAPIER.RigidBody

export interface CharacterEntitySystem extends EntityInfoSource {
    markPlayer: (id: number) => void
    unmarkPlayer: () => void
    setPlayerMove: (dx: number, dz: number, jump: boolean, forwardX: number, forwardZ: number, roll?: boolean, swimLift?: number, sprint?: boolean, fly?: boolean, flyLift?: number, lockYaw?: number) => void
    setPlayerAttack: (attackKey?: AttackKey, holdDuration?: number) => AttackResult
    /**
     * 玩家按下攻击键：可蓄力的远程武器进入蓄力（按住期间冻结在蓄力锚点阶段并累积力度）；
     * 盾键（主手盾=轻/重击键、副手盾=重击键）改为记录按住时刻，长按阈值后举盾格挡。AI 不使用。
     */
    beginPlayerAttackHold: (attackKey?: AttackKey) => void
    /**
     * 玩家松开攻击键：盾键长按已举盾则仅落盾（不出招）、短按按该键出招（副手盾无攻击）；
     * 其余若处于蓄力中则结束蓄力（段继续推进并出手），否则按原有语义触发攻击。
     */
    endPlayerAttackHold: (attackKey: AttackKey, holdDuration: number) => void
    /**
     * 玩家取消攻击保持（拖拽旋转视角、失焦等）：盾键仅落盾；蓄力键清空按住状态并中止当前攻击段（不发射）。
     */
    cancelPlayerAttackHold: (attackKey: AttackKey) => void
    /** 玩家交互脉冲：本帧按下交互键且存在目标时传 true，并给出目标世界坐标（用于转身朝向） */
    setPlayerInteract: (pending: boolean, targetX: number, targetZ: number) => void
    getPlayerCharacter: () => CharacterEntity | undefined
    /** 玩家渲染插值位置（身体中心）：相机 / HUD 使用，避免直接读物理原始位置 */
    getPlayerRenderPosition: () => {readonly x: number; readonly y: number; readonly z: number} | undefined
    /** 物理步：把真实物理位置写到渲染根（碰撞体同步前调用） */
    syncTrueTransforms: () => void
    /** 每个物理步末记录渲染插值状态 */
    captureRenderState: () => void
    /** 传送 / 体形重建后重置插值历史（避免从旧位置插值滑行） */
    resetRenderState: (id: number) => void
    /** 每物理步的游戏逻辑（状态机 / 动画 / 计时器），供展示模式固定步子步调用 */
    fixedUpdate: (dt: number) => void
    getHostileTo: (faction: number) => CharacterEntity[]
    getCharacterByBody: (body: CharacterRigidBody) => CharacterEntity | undefined
    update: (dt: number) => void
    /**
     * 移动平台携带：对「真实接触移动支撑」的角色按平台本帧位移/转动平移位姿。
     * **必须在 `world.step` 之前调用**（平台同级已瞬移到新位姿，乘客对齐后步进无穿透 → 无顶起抖动）。
     */
    applySupportCarry: (dt: number) => void
    /** 每帧在 area 场写入前清零全部角色的环境场（供 area 通道使用） */
    clearEnvironments: () => void
    /** 仅控制渲染余势；不改变物理步、命中或输入。 */
    setVisualInertiaEnabled: (enabled: boolean) => void
    setAIEnabled: (enabled: boolean) => void
    activateAI: () => void
    add: (config: CharacterSaveConfig, x: number, y: number, z: number, quat?: {x: number; y: number; z: number; w: number}, opts?: {health?: number}) => {id: number}
    getLineOfSight: () => LineOfSightChecker | null
    getAll: () => readonly CharacterEntity[]
    getAppearanceModel: (id: number) => CreatureModel | undefined
    /** 当前物理步有效的支撑探测结果。向量由姿态任务复用，只供同步读取。 */
    getSupportContacts: (id: number) => readonly {readonly position: Vector3; readonly normal: Vector3}[]
    setTransform: (id: number, pos: {x: number; y: number; z: number}, rotDeg: {x: number; y: number; z: number}) => void
    updateCharacterConfig: (id: number, charCfg: Partial<CharacterConfig>, newAttackSlot?: AttackConfig, newFaction?: number, newMaxHealth?: number, newTendencyConfig?: TendencyConfig, newHealth?: number, newEquipment?: {baseDefense?: DefenseProfile; baseAttack?: DamageTypeProfile; equipment?: EquipmentState}, newOffhand?: AttackConfig | null) => void
    /** 运行时切换体形（基础模组）；未知 id 或同体形返回 false */
    setBodyForm: (id: number, planId: string) => boolean
    /** 设置 / 卸下吐息模组（仅支持 breath 槽的体形；未知 id 视为卸下） */
    setBreathModule: (id: number, breathModuleId: string | undefined) => void
    /** 设置单个角色的和平策略 */
    setPeaceStrategy: (id: number, strategy: PeaceSubStrategy) => void
    /** 设置单个角色的和平策略配置 */
    setPeaceConfig: (id: number, config: PeaceConfig) => void
    /** 设置单个角色的战斗策略 */
    setCombatStrategy: (id: number, strategy: CombatSubStrategy) => void
    /** 设置单个角色的行为原点更新策略（切换时按策略复位原点） */
    setOriginStrategy: (id: number, strategy: OriginSubStrategy) => void
    /** 设置单个角色的漫游者原点更新间隔（秒） */
    setOriginInterval: (id: number, seconds: number) => void
    /** 设置单个角色的追击活动半径（m） */
    setChaseLeashRadius: (id: number, radius: number) => void
    /** 设置单个角色的 AI 反应式举盾窗口时长（秒） */
    setAIBlockDuration: (id: number, seconds: number) => void
    /** 设置单个角色的 AI 反应式举盾冷却（秒） */
    setAIBlockCooldown: (id: number, seconds: number) => void
    setAIMeleePacing: (id: number, seconds: number, resumeRatio: number) => void
    /** 读取角色行为原点世界坐标（AI 未激活时返回 undefined；返回副本避免外部改写运行时状态） */
    getOrigin: (id: number) => {x: number; y: number; z: number} | undefined
    /** 设置角色当前韧性（自动夹取到 0..poiseMax，用于面板调节） */
    setPoise: (id: number, value: number) => void
    /** 设置角色当前体力（自动夹取到 0..max，用于面板调节） */
    setStamina: (id: number, value: number) => void
    /** 注册箱子生成回调（供 builder AI 使用） */
    registerBoxSpawner: (fn: SpawnBoxCallback) => void
    /** 设置碰撞体可视化与全部战斗调试线框的可见性（总开关） */
    setCollisionVisible: (visible: boolean) => void
    /** 独立设置某一类角色调试可视化（碰撞 / 攻击 / 受击 / 检测） */
    setDebugVisible: (view: CharacterDebugViewKind, visible: boolean) => void
    setDebugFocusedOnly: (focusedOnly: boolean) => void
    /** 获取角色朝向角（度，0-360，0 = 世界 +Z 前方） */
    getFacing: (id: number) => number
    /** 设置角色朝向角（度，自动归一到 0-360，编辑暂停态亦即时生效） */
    setFacing: (id: number, degrees: number) => void
    /** 切换攻击模组（不可用时回退首个可用模组）；返回是否命中请求的模组 */
    setAttackModule: (id: number, moduleId: string) => boolean
    /** 玩家攻击模组环切：按当前可用模组表顺序取下一个；无玩家 / 无可用模组时返回 undefined */
    cyclePlayerAttackModule: () => string | undefined
    /** 设置角色的额外锁定点（默认身体中心点不可配置；非法条目安全剔除） */
    setLockPoints: (id: number, points: readonly LockPointConfig[]) => void
    /** 配置 AI 感知（视线检查 + 导航传感器，需在所有实体系统初始化后调用） */
    setupAI: (systems: readonly EntityInfoSource[]) => void
    /** 设置单角色导航感知开关 */
    setNavEnabled: (id: number, enabled: boolean) => void
    /** 设置单角色 AI 开关（关闭后停止 AI 输入并保持静止） */
    setCharacterAIEnabled: (id: number, enabled: boolean) => void
    /** 仅游玩会话开启玩家参与的近战顿帧，关闭时丢弃待处理和剩余顿帧。 */
    setPlayerHitstop: (enabled: boolean) => void
    /** 设置近战命中冲击监听器（参数为命中点世界坐标，null 清除） */
    setOnMeleeImpact: (listener: ((x: number, y: number, z: number) => void) | null) => void
    /** 注册世界受击目标提供者（可破坏场景道具），近战 / 远程 / 爆炸 / 翻滚命中路径据此结算 */
    registerWorldDamageTargets: (provider: WorldDamageTargetProvider) => void
    /** 注册角色死亡回调（在进入死亡态时触发一次，用于生成击败掉落物等） */
    setOnCharacterDeath: (listener: ((entity: CharacterEntity) => void) | null) => void
    /** 返回当前玩家角色按体形与缩放计算的贴梯净空偏移（米）；无玩家时返回 undefined */
    getPlayerLadderClearance: () => number | undefined
    /** 让玩家开始攀爬梯子（垂直引导移动；返回是否成功进入） */
    startPlayerLadderClimb: (climb: LadderClimbState, startAt: LadderClimbState['entryEnd']) => boolean
    /** 结束玩家攀爬梯子状态 */
    stopPlayerLadderClimb: () => void
    /** 清除执行期产生的全部子弹（子弹是战斗期临时对象、不进存档，世界还原/载入时必须显式清理） */
    clearBullets: () => void
    visitFlights: ProjectileSystem['visitFlights']
    combatTarget: (id: number) => number | undefined
    setDormant: (entity: CharacterEntity, dormant: boolean) => void
    shiftOrigin: (dx: number, dz: number) => void
}

export const setupCharacterEntities = (scene: Scene, shared: SharedWorld): CharacterEntitySystem => {
    const registry = createCharacterRegistry(scene, shared)
    const {world, characters, contactTracker, meshBodyHandle, aiMap, materialEffects, shields, events, panelInfos, bodyCharMap} = registry
    const ground = createGroundContact(registry)
    const collision = createColliderSync(registry)
    const player = createPlayerInput(registry)
    const ai = createAIBridge(registry)
    const view = createRenderSync(registry, collision, player)
    const attacks = createCombatStep(registry)
    const pose = createPoseStep(registry, view, collision, player, ai.getLineOfSight, {
        offhandActive: attacks.offhandActive,
        mainhandActive: attacks.mainhandActive,
        anyHitWindow: attacks.anyHitWindow,
    })
    const life = createCharacterLifecycle(registry, view, collision, attacks, pose.forget)
    const config = createCharacterConfiguration(registry, view, collision, attacks)
    let onCharacterDeath: ((entity: CharacterEntity) => void) | null = null

    const setOnCharacterDeath = (listener: ((entity: CharacterEntity) => void) | null): void => {
        onCharacterDeath = listener
    }

    const getPlayerLadderClearance = (): number | undefined => {
        const entity = player.getPlayerCharacter()
        if (entity === undefined) return undefined
        const form = bodyFormOf(entity.state.config.bodyFormId)
        return Math.max(LADDER_MIN_CLEARANCE, form.base.size.width * 0.5 + LADDER_CLEARANCE_PADDING) * entity.state.config.scale
    }

    const startPlayerLadderClimb = (climb: LadderClimbState, startAt: LadderClimbState['entryEnd']): boolean => {
        const entity = player.getPlayerCharacter()
        if (entity === undefined || entity.state.combat.isDead) return false
        const st = entity.stateMachine.currentState
        if (st === 'ladder_mount' || st === 'ladder_climb' || st === 'ladder_dismount') return false
        const halfH = originToCenterY(entity.state.config)
        const curPos = entity.body.translation()
        const footY = curPos.y - halfH
        const grabAtCurrentHeight = startAt === 'middle'
            || (startAt === 'bottom' && entity.state.stateMachine.air.airborne)
        const startY = grabAtCurrentHeight
            ? Math.max(climb.bottomY, Math.min(climb.topY, footY))
            : startAt === 'top'
                ? Math.max(climb.bottomY + 0.2, climb.topY - LADDER_TOP_START_OFFSET)
                : climb.bottomY + LADDER_BOTTOM_START_OFFSET
        const nextClimb: LadderClimbState = {
            ...climb,
            phase: 'mounting',
            entryEnd: startAt,
            exitEnd: startAt === 'top' ? 'bottom' : 'top',
            transitionStartX: curPos.x,
            transitionStartY: curPos.y - halfH,
            transitionStartZ: curPos.z,
            transitionEndX: climb.x,
            transitionEndY: startY,
            transitionEndZ: climb.z,
            verticalSpeed: 0,
            centerOffsetY: halfH,
        }
        entity.state.interaction.ladder = nextClimb
        entity.state.interaction.active = false
        entity.body.setLinvel({x: 0, y: 0, z: 0}, true)
        registry.facingAngles.set(entity.state.identity.id, climb.facingYaw)
        return true
    }

    const stopPlayerLadderClimb = (): void => {
        const entity = player.getPlayerCharacter()
        if (entity !== undefined) {
            entity.state.interaction.ladder = undefined
            entity.body.setGravityScale(1, true)
        }
    }

    const getCharacterByBody = (body: CharacterRigidBody): CharacterEntity | undefined => bodyCharMap.get(body.handle)

    const getMeshes = (): Mesh[] => characters.map(c => c.mesh)
    const getEntityList = (): Array<{id: number; mesh: Mesh}> => characters.map(c => ({id: c.state.identity.id, mesh: c.mesh}))
    const getAll = (): readonly CharacterEntity[] => characters
    const getHostileTo = (faction: number): CharacterEntity[] =>
        characters.filter(c => c.state.combat.attackTendency(c.state.combat.faction, faction) && !c.state.combat.isDead)

    const stepUp = createStepUp(world)
    const simulated: CharacterEntity[] = []
    const update = (rawDt: number): void => {
        attacks.advanceTime()

        /* 清理失效接触对（销毁的实体不会产生 stopped 事件） */
        contactTracker.prune(world)

        /* 重建「角色碰撞 mesh → 刚体 handle」映射，供 Rapier 视线 / 导航射线排除自身与战斗目标 */
        meshBodyHandle.clear()
        simulated.length = 0
        for (const entity of characters) {
            if (entity.state.combat.isDead || !entity.body.isEnabled()) continue
            meshBodyHandle.set(entity.mesh, entity.body.handle)
            simulated.push(entity)
        }

        for (const entity of simulated) {
            if (entity.state.combat.isDead) continue
            const dt = contactStep(entity.state.combat, rawDt)
            attacks.tickTimers(entity, dt)
            materialEffects.get(entity.state.identity.id)?.tick(dt)
            stepUp.restoreRising(entity)
            ground.checkGround(entity, dt)
            sampleAir(entity, dt)

            const aiCtx = aiMap.get(entity.state.identity.id)
            if (entity.state.identity.isPlayer) player.applyInput(entity, dt, config.drawWeapon)
            else if (aiCtx !== undefined) {
                ai.applyInput(entity, dt, aiCtx)
                const {combat} = entity.state
                if (combat.engagementPending && combat.engagementRemaining === 0) config.drawWeapon(entity, true)
            }

            entity.stateMachine.update(dt, entity)
            stepUp(entity, dt)
            syncAirPhysics(entity)
            /* 梯子状态直接改写刚体坐标：同步回 mesh 避免 captureRenderState 滞后一拍 */
            const curSt = entity.stateMachine.currentState
            if (curSt === 'ladder_mount' || curSt === 'ladder_climb' || curSt === 'ladder_dismount') {
                const lp = entity.body.translation()
                const lHalfH = originToCenterY(entity.state.config)
                entity.mesh.position.set(lp.x, lp.y - lHalfH, lp.z)
                entity.appearanceGroup.position.set(lp.x, lp.y - lHalfH, lp.z)
            }
            if (entity.stateMachine.currentState === 'dying' && entity.state.timers.dropsSpawned !== true) {
                entity.state.timers.dropsSpawned = true
                onCharacterDeath?.(entity)
            }
            /* 环境场（area）在状态机之后叠加，避免被状态机水平速度覆写抹掉 */
            ground.applyEnvironment(entity, dt)
            attacks.applyRollDamage(entity)
            /* 推进武器 / 模组切换过渡（中点进度时切换视觉挂点） */
            config.tickWeaponSwitch(entity, dt)
            /* 翻滚无敌帧视觉：材质统一效果层切换为半透明白（与受击闪红共用快照/还原） */
            materialEffects.get(entity.state.identity.id)?.setInvincible(entity.state.combat.invincibleTimer > 0)

            pose.updatePose(entity, dt, aiCtx)

            /* 盾遮挡体同步：须在攻击 / 弹丸执行器之前（同帧子弹形状扫描据此命中盾） */
            shields.sync(entity)

            attacks.updateAttack(entity, dt)
        }

        ground.separateCharacters()
        player.finishStep()
        attacks.updateBullets(rawDt)
        for (const entity of simulated) config.syncEngagement(entity, rawDt)
        registry.processing.finish(simulated, player.getPlayerCharacter())
        simulated.length = 0

        for (let i = characters.length - 1; i >= 0; i--) {
            if (characters[i].state.combat.isDead) life.remove(characters[i].state.identity.id)
        }

        /* 列表行状态实时刷新（状态机/AI 状态每帧可能变化） */
        view.refreshPlayerLabel()
    }

    const ctxWithoutPanel: Omit<CharacterEntitySystem, 'panel'> = {
        type: 'character',
        getLineOfSight: ai.getLineOfSight,
        events,
        get panelInfo() { return panelInfos },
        getSelectedId: view.getSelectedId,
        select: view.select,
        remove: life.remove,
        getMeshes,
        getEntityList,
        getAll,
        getAppearanceModel: id => registry.appearanceModels.get(id),
        getSupportContacts: id => {
            const entity = registry.charById.get(id)
            return (entity && registry.processing.get(entity)?.contacts()) ?? []
        },
        spawnAt: life.spawnAt,
        syncPositions: view.syncPositions,
        markPlayer: view.markPlayer,
        unmarkPlayer: view.unmarkPlayer,
        setPlayerMove: player.setPlayerMove,
        setPlayerAttack: player.setPlayerAttack,
        beginPlayerAttackHold: player.beginPlayerAttackHold,
        endPlayerAttackHold: player.endPlayerAttackHold,
        cancelPlayerAttackHold: player.cancelPlayerAttackHold,
        setPlayerInteract: player.setPlayerInteract,
        getPlayerCharacter: player.getPlayerCharacter,
        getPlayerRenderPosition: view.getPlayerRenderPosition,
        syncTrueTransforms: view.syncTrueTransforms,
        captureRenderState: view.captureRenderState,
        resetRenderState: view.resetRenderState,
        fixedUpdate: update,
        getHostileTo,
        getCharacterByBody,
        update,
        applySupportCarry: ground.applySupportCarry,
        clearEnvironments: ground.clearEnvironments,
        setVisualInertiaEnabled: registry.processing.setVisualInertiaEnabled,
        setAIEnabled: ai.setAIEnabled,
        activateAI: ai.activateAI,
        add: life.add,
        setTransform: config.setTransform,
        updateCharacterConfig: config.updateCharacterConfig,
        setBodyForm: config.setBodyForm,
        setBreathModule: config.setBreathModule,
        setPeaceStrategy: ai.setPeaceStrategy,
        setPeaceConfig: ai.setPeaceConfig,
        setCombatStrategy: ai.setCombatStrategy,
        setOriginStrategy: ai.setOriginStrategy,
        setOriginInterval: ai.setOriginInterval,
        setChaseLeashRadius: ai.setChaseLeashRadius,
        setAIBlockDuration: ai.setAIBlockDuration,
        setAIBlockCooldown: ai.setAIBlockCooldown,
        setAIMeleePacing: ai.setAIMeleePacing,
        getOrigin: ai.getOrigin,
        setPoise: config.setPoise,
        setStamina: config.setStamina,
        registerBoxSpawner: ai.registerBoxSpawner,
        setCollisionVisible: view.setCollisionVisible,
        setDebugVisible: view.setDebugVisible,
        setDebugFocusedOnly: view.setDebugFocusedOnly,
        getFacing: config.getFacing,
        setFacing: config.setFacing,
        setAttackModule: config.setAttackModule,
        cyclePlayerAttackModule: config.cyclePlayerAttackModule,
        setLockPoints: config.setLockPoints,
        setupAI: ai.setupAI,
        setNavEnabled: ai.setNavEnabled,
        setCharacterAIEnabled: ai.setCharacterAIEnabled,
        setPlayerHitstop: attacks.setPlayerHitstop,
        setOnMeleeImpact: attacks.setOnMeleeImpact,
        registerWorldDamageTargets: attacks.registerWorldDamageTargets,
        setOnCharacterDeath,
        getPlayerLadderClearance,
        startPlayerLadderClimb,
        stopPlayerLadderClimb,
        clearBullets: attacks.clearBullets,
        visitFlights: attacks.visitFlights,
        combatTarget: id => aiMap.get(id)?.combatTargetId,
        setDormant: (entity, dormant) => {
            if (entity.body.isEnabled() !== dormant || (dormant && entity.state.identity.isPlayer)) return
            const id = entity.state.identity.id
            entity.body.setEnabled(!dormant)
            entity.appearanceGroup.visible = !dormant
            if (dormant) {
                entity.mesh.visible = false
                registry.weaponTrails.get(id)?.clear()
                registry.attackVfx.get(id)?.clear()
                shields.destroy(id)
            } else {
                entity.body.wakeUp()
                view.resetRenderState(id)
                view.applyDebugVisibility(entity)
                shields.sync(entity)
            }
        },
        shiftOrigin: (dx, dz) => {
            for (const entity of characters) {
                const id = entity.state.identity.id
                shiftCharacterOrigin(entity, aiMap.get(id), shared.groundBody.handle, dx, dz)
                registry.weaponTrails.get(id)?.shiftOrigin(dx, dz)
                registry.attackVfx.get(id)?.shiftOrigin(dx, dz)
            }
            player.shiftOrigin(dx, dz)
            attacks.shiftOrigin(dx, dz)
        },
    }

    return {
        ...ctxWithoutPanel,
        panel: createCharacterPanel(ctxWithoutPanel),
    }
}
