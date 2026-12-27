import type {Object3D} from 'three'
import type {CharacterEntity} from '../../../character/types.ts'
import type {AIContext, SpawnBoxCallback} from '../ai/types.ts'
import type {CombatSubStrategy, PeaceSubStrategy, OriginSubStrategy} from '../../../character/ai_strategy/types.ts'
import {type PeaceConfig, DEFAULT_PEACE_CONFIGS} from '../../../character/ai_strategy/peace.ts'
import {DEFAULT_COMBAT_CONFIGS} from '../../../character/ai_strategy/combat.ts'
import {DEFAULT_ORIGIN_CONFIGS} from '../../../character/ai_strategy/origin.ts'
import {createRapierNavSensor, type NavSensor} from '../ai/nav/sensor.ts'
import {createRapierLineOfSight, type LineOfSightChecker} from '../ai/line_of_sight.ts'
import {createRapierLosRayCaster, createRapierNavRayCaster} from './rapier_queries.ts'
import {createAIMachine, updateAI} from '../ai/machine.ts'
import {setOriginFromCharacter} from '../ai/origin.ts'
import {processNav} from '../ai/nav/machine.ts'
import {targetHitBoxHalves, testAttackDetect} from '../combat/melee_executor.ts'
import type {EntityInfoSource} from '../../common/types/entity_info.ts'
import {originToCenterY} from './collider_desc.ts'
import {bodyFormOf} from '../body_form/index.ts'
import type {CharacterRegistry} from './character_registry.ts'

/** 管理感知器和策略，向状态机注入导航过滤后的意图。 */
export const createAIBridge = (
    registry: Pick<CharacterRegistry,
        'shared' | 'world' | 'characters' | 'aiMap' | 'bodyCharMap' | 'charById' | 'meshBodyHandle'
        | 'aiTargetDirs' | 'appearanceModels' | 'facingAngles' | 'contactTracker'>,
) => {
    const {
        shared, world, characters, aiMap, bodyCharMap, charById, meshBodyHandle, aiTargetDirs, appearanceModels,
        facingAngles, contactTracker,
    } = registry

    let boxSpawner: SpawnBoxCallback | undefined
    let aiEnabled = false

    const setAIEnabled = (enabled: boolean): void => { aiEnabled = enabled }

    const resolveBody = (mesh: Object3D | null): number | undefined =>
        mesh === null ? undefined : meshBodyHandle.get(mesh)
    let losChecker: LineOfSightChecker | null = createRapierLineOfSight(createRapierLosRayCaster(shared, resolveBody))
    let navSensor: NavSensor | null = null

    const setNavEnabled = (id: number, enabled: boolean): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.navEnabled = enabled
        const aiCtx = aiMap.get(id)
        if (aiCtx) {
            aiCtx.nav.enabled = enabled
        }
    }

    const setCharacterAIEnabled = (id: number, enabled: boolean): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.aiEnabled = enabled
        if (!enabled) {
            /* 立即停止本帧后的 AI 驱动：清空输入与朝向意图，角色原地保持 */
            entity.stateMachine.setInput(0, 0, false, false)
            aiTargetDirs.delete(id)
        }
    }

    const activateAI = (): void => {
        for (const entity of characters) {
            if (!entity.state.identity.isPlayer && !aiMap.has(entity.state.identity.id)) {
                const pos = entity.body.translation()
                /* 原点/出生锚点统一取脚底 Y（与 origin.ts 的 setOriginFromCharacter 同源），避免策略迁移后 Y 语义不一致 */
                const originY = pos.y - originToCenterY(entity.state.config)
                const ctx = createAIMachine(
                    entity,
                    pos.x, originY, pos.z,
                    losChecker,
                    DEFAULT_PEACE_CONFIGS[entity.state.ai.peaceStrategy],
                    entity.state.ai.combatStrategy,
                    /* 攻击检测箱：按武器 detectBoxes 数组逐关节检测；
                     * 远程不适用检测箱，回退圆形距离判定 */
                    (character, target) => {
                        const weapon = character.state.combat.weapon
                        const cPos = character.body.translation()
                        const tPos = target.body.translation()
                        if (weapon.type !== 'melee') {
                            return Math.hypot(tPos.x - cPos.x, tPos.z - cPos.z) <= weapon.range
                        }
                        const model = appearanceModels.get(character.state.identity.id)
                        if (model === undefined) return false
                        const uprightRoot = bodyFormOf(character.state.config.bodyFormId).uprightRoot !== false
                        const uprightRootPose = uprightRoot
                            ? {
                                x: cPos.x,
                                y: cPos.y - originToCenterY(character.state.config),
                                z: cPos.z,
                                yaw: facingAngles.get(character.state.identity.id) ?? 0,
                            }
                            : undefined
                        return testAttackDetect(
                            model.jointGroups, weapon.detectBoxes, character.state.config.scale,
                            tPos, targetHitBoxHalves(target.state.config), facingAngles.get(target.state.identity.id) ?? 0,
                            uprightRootPose,
                        )
                    },
                    /* 实时朝向用于 AI 点积视野门控 */
                    () => facingAngles.get(entity.state.identity.id) ?? 0,
                    entity.state.ai.originStrategy,
                    entity.state.ai.originInterval,
                )
                if (boxSpawner) ctx.spawnBox = boxSpawner
                if (navSensor) ctx.navSensor = navSensor
                aiMap.set(entity.state.identity.id, ctx)
            }
        }
    }

    const setupAI = (_systems: readonly EntityInfoSource[]): void => {
        /* 视线 / 导航统一走 Rapier 碰撞体 BVH 射线查询：地形 / 建筑 trimesh 三角形再多也不拖慢
         * （旧实现用 three Raycaster 全量扫渲染 mesh，大网格场景会卡死）。
         * mesh → 刚体 handle 解析用于在查询中排除发射者自身 / 战斗目标。 */
        for (const ctx of aiMap.values()) {
            ctx.losChecker = losChecker
        }

        navSensor = createRapierNavSensor(createRapierNavRayCaster(shared, resolveBody))
        for (const ctx of aiMap.values()) {
            ctx.navSensor = navSensor
        }
    }

    const setPeaceStrategy = (id: number, strategy: PeaceSubStrategy): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.peaceStrategy = strategy
        const ctx = aiMap.get(id)
        if (ctx) {
            ctx.peaceConfig = DEFAULT_PEACE_CONFIGS[strategy]
            /* 切换策略时重置和平 FSM 状态 */
            ctx.peaceState = 'patrol'
            ctx.peaceStateTime = 0
            ctx.waitTimer = 0
        }
    }

    const setPeaceConfig = (id: number, config: PeaceConfig): void => {
        const ctx = aiMap.get(id)
        if (!ctx) return
        ctx.peaceConfig = config
        ctx.peaceState = 'patrol'
        ctx.peaceStateTime = 0
        ctx.waitTimer = 0
    }

    const setCombatStrategy = (id: number, strategy: CombatSubStrategy): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.combatStrategy = strategy
        const ctx = aiMap.get(id)
        if (ctx) {
            ctx.combatStrategy = strategy
            ctx.combatConfig = DEFAULT_COMBAT_CONFIGS[strategy]
            ctx.combatBurstAttackCount = 0
        }
    }

    /** 切换行为原点策略并复位原点：roamer → 当前位置；resident / fighter / hunter → 初始锚点 */
    const setOriginStrategy = (id: number, strategy: OriginSubStrategy): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.originStrategy = strategy
        const ctx = aiMap.get(id)
        if (!ctx) return
        ctx.originStrategy = strategy
        ctx.originConfig = DEFAULT_ORIGIN_CONFIGS[strategy]
        ctx.originTimer = entity.state.ai.originInterval > 0 ? entity.state.ai.originInterval : ctx.originConfig.interval
        if (strategy === 'roamer') {
            setOriginFromCharacter(ctx, entity)
        } else {
            ctx.origin.x = ctx.spawnPoint.x
            ctx.origin.y = ctx.spawnPoint.y
            ctx.origin.z = ctx.spawnPoint.z
        }
    }

    const setOriginInterval = (id: number, seconds: number): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.originInterval = seconds
        const ctx = aiMap.get(id)
        if (!ctx) return
        /* 复制而非原地改共享默认对象，避免污染 DEFAULT_ORIGIN_CONFIGS */
        ctx.originConfig = {...ctx.originConfig, interval: seconds}
        ctx.originTimer = seconds
    }

    const setChaseLeashRadius = (id: number, radius: number): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.chaseLeashRadius = radius
    }

    /** 设置 AI 反应式举盾窗口时长（逐角色属性，shouldReactiveBlock 触发时读取） */
    const setAIBlockDuration = (id: number, seconds: number): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.aiBlockDuration = seconds
    }

    /** 设置 AI 反应式举盾冷却（逐角色属性，举盾窗口结束时读取） */
    const setAIBlockCooldown = (id: number, seconds: number): void => {
        const entity = charById.get(id)
        if (!entity) return
        entity.state.ai.aiBlockCooldown = seconds
    }

    const setAIMeleePacing = (id: number, seconds: number, resumeRatio: number): void => {
        const ai = charById.get(id)?.state.ai
        if (!ai) return
        if (Number.isFinite(seconds) && seconds >= 0) ai.aiMeleePause = seconds
        if (Number.isFinite(resumeRatio) && resumeRatio >= 0 && resumeRatio <= 1) ai.aiResumeRatio = resumeRatio
    }

    /** 读取角色行为原点（返回副本）：面板据此展示当前原点坐标，AI 未激活时为 undefined */
    const getOrigin = (id: number): {x: number; y: number; z: number} | undefined => {
        const ctx = aiMap.get(id)
        if (!ctx) return undefined
        return {x: ctx.origin.x, y: ctx.origin.y, z: ctx.origin.z}
    }

    const registerBoxSpawner = (fn: SpawnBoxCallback): void => {
        for (const ctx of aiMap.values()) {
            ctx.spawnBox = fn
        }
        /* 记录以便后续新创建的 AI 也能设置 */
        boxSpawner = fn
    }

    const getLineOfSight = () => losChecker

    const applyInput = (entity: CharacterEntity, dt: number, aiCtx: AIContext): void => {
        if (!aiEnabled || !entity.state.ai.aiEnabled) {
            /* 单角色 AI 已关闭：每步清零输入，避免沿用关闭前的移动 / 攻击意图 */
            entity.stateMachine.setInput(0, 0, false, false)
            return
        }
        /* 战斗中把当前攻击目标排除出导航感知：目标相对走位由战斗 FSM 负责，
         * 否则贴脸前会被当成墙绕行（两个近战 AI 互相绕圈不打） */
        const combatTarget = aiCtx.activeFsm === 'combat' && aiCtx.combatTargetId !== undefined
            ? charById.get(aiCtx.combatTargetId)
            : undefined
        aiCtx.nav.ignoredMesh = combatTarget !== undefined && !combatTarget.state.combat.isDead ? combatTarget.mesh : null

        updateAI(dt, aiCtx, entity, characters, (dx, dz, attack, attackDX, attackDZ, block, sprint) => {
            /* 若与另一个角色有物理接触，禁止继续向其方向推挤 */
            let finalDX = dx
            let finalDZ = dz
            if (dx !== 0 || dz !== 0) {
                const myHandle = entity.mainCollider.handle
                for (const pair of contactTracker.pairs.values()) {
                    if (pair.colliderAHandle !== myHandle && pair.colliderBHandle !== myHandle) continue
                    const otherHandle = pair.colliderAHandle === myHandle ? pair.colliderBHandle : pair.colliderAHandle
                    const otherCollider = world.getCollider(otherHandle)
                    if (!otherCollider) continue
                    const otherBody = otherCollider.parent()
                    if (!otherBody) continue
                    if (!bodyCharMap.has(otherBody.handle)) continue
                    /* 仅当 AI 输入方向指向接触对方时阻断，允许沿接触面滑开 */
                    const obPos = otherBody.translation()
                    const myPos = entity.body.translation()
                    const nx = obPos.x - myPos.x
                    const nz = obPos.z - myPos.z
                    if (dx * nx + dz * nz > 0) { finalDX = 0; finalDZ = 0; break }
                }
            }

            /* 导航感知处理（包含 legacy 卡住检测） */
            let jump = false
            const sensor = aiCtx.navSensor
            if (sensor && (finalDX !== 0 || finalDZ !== 0)) {
                const navResult = processNav(dt, aiCtx.nav, entity, sensor, finalDX, finalDZ)
                finalDX = navResult.dx
                finalDZ = navResult.dz
                jump = navResult.jump
            }

            entity.stateMachine.setInput(finalDX, finalDZ, jump, attack, false, 'light', 0, false, false, block ?? false, 0, sprint ?? false)
            /* 记录意图方向（过滤前）：驱动朝向持续对准目标/路点，被接触阻断/nav 卡住时
             * 仍能转正朝向，保证攻击检测箱门控与发射方向可用（过滤后方向会清零导致朝向自锁）。
             * 站定攻击 / 停步对峙时移动分量为 0，改用 AI 显式提供的攻击方向维持面向目标。 */
            const hasMoveIntent = dx !== 0 || dz !== 0
            const faceDX = hasMoveIntent ? dx : (attackDX ?? dx)
            const faceDZ = hasMoveIntent ? dz : (attackDZ ?? dz)
            aiTargetDirs.set(entity.state.identity.id, {dx: faceDX, dz: faceDZ})
            if (attack) {
                /* 攻击方向：AI 显式指定（如边逃边射面向敌人）优先，缺省取移动方向 */
                const adx = attackDX ?? dx
                const adz = attackDZ ?? dz
                if (adx !== 0 || adz !== 0) {
                    entity.state.combat.attackDirX = adx
                    entity.state.combat.attackDirZ = adz
                }
            }
        })
        /* 只采纳本步真正运行的 AI，避免已停用或切为主控的旧目标续期。 */
        if (aiCtx.activeFsm === 'combat' && aiCtx.combatTargetId !== undefined) {
            const target = charById.get(aiCtx.combatTargetId)
            if (target?.body.isEnabled() && target.state.combat.health > 0) {
                entity.state.combat.engagementPending = true
                target.state.combat.engagementPending = true
            }
        }
    }

    return {
        setAIEnabled, activateAI, setupAI, setNavEnabled, setCharacterAIEnabled, setPeaceStrategy, setPeaceConfig,
        setCombatStrategy, setOriginStrategy, setOriginInterval, setChaseLeashRadius, setAIBlockDuration,
        setAIBlockCooldown, setAIMeleePacing, getOrigin, registerBoxSpawner, applyInput, getLineOfSight,
    }
}
