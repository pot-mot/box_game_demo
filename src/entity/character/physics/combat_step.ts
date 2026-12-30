import {inTargetVolume} from '../../../character/lock_point.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import {tickSegmentCooldowns} from '../../../character/combat/attack_runtime.ts'
import type {CreatureModel} from '../appearance/types.ts'
import type {BoneEventRecord} from '../../../skeleton/anim/types.ts'
import {formBodyRadius} from '../body_form/common/geometry.ts'
import type {ExecutorContext, SkillExecutor} from '../../../character/combat/executor.ts'
import {createMeleeExecutor} from '../combat/melee_executor.ts'
import type {WorldDamageTarget, WorldDamageTargetProvider} from '../../../character/combat/world_targets.ts'
import {ROLL_WORLD_DAMAGE} from '../../../character/combat/constants.ts'
import {createRangedExecutor} from '../combat/ranged_executor.ts'
import {Vector3} from 'three'
import {resolveAttackEffect} from '../../../character/weapon/attack_effect.ts'
import {contactDuration, createContactQueue} from '../combat/hitstop.ts'
import {originToCenterY} from './collider_desc.ts'
import type {CharacterRegistry} from './character_registry.ts'
import {formEyeHeight} from '../body_form/common/geometry.ts'

/** 管理顿帧、战斗计时、命中事件及攻击执行器生命周期。 */
export const createCombatStep = (
    registry: Pick<CharacterRegistry,
        'scene' | 'shared' | 'characters' | 'aiTargetDirs' | 'aiMap' | 'appearanceModels' | 'facingAngles'
        | 'shields' | 'attackVfx'>,
) => {
    const {scene, shared, characters, aiTargetDirs, aiMap, appearanceModels, facingAngles, shields} = registry

    const getAllCharacters = (): readonly CharacterEntity[] => characters
    const getModel = (id: number): CreatureModel | undefined => appearanceModels.get(id)
    // 角色也会被标记为展示控制对象，只有游玩会话显式开启顿帧。
    let contact: ReturnType<typeof createContactQueue> | undefined
    const setPlayerHitstop = (enabled: boolean): void => {
        if (enabled) {
            contact ??= createContactQueue()
        } else {
            contact = undefined
            for (const {state} of characters) {
                state.combat.hitstopRemaining = 0
                state.combat.hitstopDuration = 0
            }
        }
    }
    /** 近战命中冲击监听器（相机震动等打击感系统注入） */
    let meleeImpactListener: ((x: number, y: number, z: number) => void) | null = null
    /** 世界受击目标提供者（可破坏场景道具等实体系统注入） */
    let worldDamageTargets: WorldDamageTargetProvider | null = null

    const setOnMeleeImpact = (listener: ((x: number, y: number, z: number) => void) | null): void => {
        meleeImpactListener = listener
    }

    const registerWorldDamageTargets = (provider: WorldDamageTargetProvider): void => {
        worldDamageTargets = provider
    }

    /** 翻滚命中可破坏世界目标：无敌帧窗口内按胶囊水平近接判定，按来源类别 roll 结算 */
    const applyRollWorldDamage = (entity: CharacterEntity, targets: readonly WorldDamageTarget[]): void => {
        const pos = entity.body.translation()
        const radius = formBodyRadius(entity.state.config) + 0.25
        const halfHeight = originToCenterY(entity.state.config)
        for (const wt of targets) {
            if (wt.dead) continue
            if (Math.abs(wt.x - pos.x) > wt.hx + radius) continue
            if (Math.abs(wt.z - pos.z) > wt.hz + radius) continue
            if (wt.y + wt.hy < pos.y - halfHeight || wt.y - wt.hy > pos.y + halfHeight) continue
            let dx = wt.x - pos.x
            let dz = wt.z - pos.z
            const len = Math.hypot(dx, dz)
            if (len > 0.0001) { dx /= len; dz /= len } else { dx = 0; dz = 1 }
            wt.onAttacked('roll', 'physical', ROLL_WORLD_DAMAGE, dx, dz)
        }
    }

    const contactPoint = new Vector3()
    const meleeExecutor = createMeleeExecutor(getAllCharacters, getModel, (id) => facingAngles.get(id) ?? 0, hit => {
        const {source, target, weapon, point, blocked} = hit
        const combat = source.state.combat
        const playerAttacks = source.state.identity.isPlayer
        if (playerAttacks || target?.state.identity.isPlayer) {
            if (contact) {
                const duration = contactDuration(combat, weapon, blocked)
                // 玩家横扫只制动自己一次。NPC 此前击中过其他 NPC 也不能漏掉首次命中玩家。
                if (!playerAttacks || combat.attackedTargets.size === 1) contact.queue(combat, duration)
                if (target) contact.queue(target.state.combat, duration)
            }
            meleeImpactListener?.(point.x, point.y, point.z)
        }
        if (weapon.hitstop) {
            const effect = resolveAttackEffect(weapon, combat.activeSegment?.attackEffect)
            const size = effect.kind === 'blunt' ? 1 : 0.46
            registry.attackVfx.get(source.state.identity.id)?.emitContact(
                contactPoint.set(point.x, point.y, point.z), effect,
                size * (combat.activeSegment?.key === 'heavy' ? 1.25 : 1),
            )
        }
    }, () => worldDamageTargets?.() ?? [])
    const rangedExecutor = createRangedExecutor(
        shared,
        scene,
        () => worldDamageTargets?.() ?? [],
        (handle) => shields.ownerByHandle.get(handle),
        (entity, origin) => {
            if (entity.state.identity.isPlayer) return true
            const aiCtx = aiMap.get(entity.state.identity.id)
            if (aiCtx === undefined || !aiCtx.combatTargetVisible || aiCtx.combatTargetId === undefined || aiCtx.losChecker === null) return false
            const target = characters.find(candidate => candidate.state.identity.id === aiCtx.combatTargetId)
            if (target === undefined || target.state.combat.isDead) return false
            aiCtx.losChecker.collectBlockers()
            const from = origin ?? entity.body.translation()
            const to = target.body.translation()
            const center = entity.body.translation()
            const dx = to.x - center.x
            const dz = to.z - center.z
            const weapon = entity.state.combat.activeWeapon ?? entity.state.combat.weapon
            if (weapon.type !== 'ranged' || !inTargetVolume(dx * dx + dz * dz, to.y - center.y, weapon.range)) return false
            const startY = origin === undefined ? from.y + formEyeHeight(entity.state.config) : from.y
            return aiCtx.losChecker.hasLOSPrepared(from.x, startY, from.z, to.x, to.y, to.z, target.mesh, entity.mesh)
        },
    )
    // 执行器绑定场景和物理世界，不能被随后创建的展示世界替换。
    const executors = {melee: meleeExecutor, ranged: rangedExecutor}

    /** 清除全部在飞子弹（同时移除物理刚体与场景 mesh），供世界还原 / 载入存档时调用 */
    const clearBullets = (): void => { rangedExecutor.clear() }
    /* 攻击动画事件轨道 → 近战命中窗口（hitbox_on/off，与视觉动画同步）；
     * 事件 params.slotKey 指定槽位（双持 main_hand / off_hand，多槽 wing_claw / breath 等），
     * 缺省 = 全部已装备武器槽同时开关（如状态切换的合成关闭事件） */
    const onAttackEvent = (entity: CharacterEntity, record: BoneEventRecord): void => {
        const slotKey = typeof record.params?.slotKey === 'string' ? record.params.slotKey : undefined
        if (record.eventName === 'hitbox_on') {
            if (!entity.state.combat.attackActive) return
            meleeExecutor.setHitWindow(entity.state.combat, true, slotKey)
        }
        if (record.eventName === 'hitbox_off') meleeExecutor.setHitWindow(entity.state.combat, false, slotKey)
    }
    /** 记录实际接收 start 的执行器，结束或删除时与之配对。 */
    const activatedAttacks = new Map<number, SkillExecutor>()

    const noopExecCtx: ExecutorContext = {
        fireProjectile: () => {},
    }

    const advanceTime = (): void => contact?.flush()

    const tickTimers = (entity: CharacterEntity, dt: number): void => {
        /* 段冷却逐帧递减（只挡起手，链推进不查冷却） */
        tickSegmentCooldowns(entity.state.combat, dt)
        entity.state.combat.rollSkill.cooldownTimer = Math.max(0, entity.state.combat.rollSkill.cooldownTimer - dt)
        entity.state.combat.flinchImmunityTimer = Math.max(0, entity.state.combat.flinchImmunityTimer - dt)
        /* 无敌帧计时安全网：rolling 状态在窗口内每帧重算，退出状态已清零；此处递减兜底异常残留 */
        entity.state.combat.invincibleTimer = Math.max(0, entity.state.combat.invincibleTimer - dt)
        /* 倒地 / 起身无敌计时（knockdown / getting_up 状态逐帧写入，退出清零，此处递减兜底） */
        entity.state.combat.hitImmunityTimer = Math.max(0, entity.state.combat.hitImmunityTimer - dt)
        /* 韧性回充：受击延迟内暂停，延迟结束后按每秒回复量恢复至上限 */
        if (entity.state.combat.poiseRegenDelayTimer > 0) {
            entity.state.combat.poiseRegenDelayTimer = Math.max(0, entity.state.combat.poiseRegenDelayTimer - dt)
        } else if (entity.state.combat.poise < entity.state.combat.poiseMax) {
            entity.state.combat.poise = Math.min(entity.state.combat.poiseMax, entity.state.combat.poise + entity.state.combat.poiseRegenPerSec * dt)
        }
        /* 格挡槽回充：未举盾、未破防且未满时按每秒回复量恢复（举盾 / 破防期间暂停） */
        {
            const block = entity.state.combat.block
            if (block !== undefined
                && !entity.state.combat.blocking
                && entity.stateMachine.currentState !== 'guard_broken'
                && entity.state.combat.guard < block.guardMax) {
                entity.state.combat.guard = Math.min(block.guardMax, entity.state.combat.guard + block.guardRegenPerSec * dt)
            }
        }
    }

    const applyRollDamage = (entity: CharacterEntity): void => {
        /* 翻滚无敌帧窗口内命中可破坏世界目标（按来源 roll 结算） */
        if (entity.state.identity.isPlayer && entity.stateMachine.currentState === 'rolling'
            && entity.state.combat.invincibleTimer > 0 && worldDamageTargets !== null) {
            applyRollWorldDamage(entity, worldDamageTargets())
        }
    }

    const endAttack = (entity: CharacterEntity): void => {
        const id = entity.state.identity.id
        const executor = activatedAttacks.get(id)
        activatedAttacks.delete(id)
        // 无条件清空近战命中窗口，防止未登记 activatedAttacks 的 hitbox_on 残留。
        meleeExecutor.setHitWindow(entity.state.combat, false)
        if (executor) executor.end(entity.state.combat, entity, noopExecCtx)
    }

    const updateAttack = (entity: CharacterEntity, dt: number): void => {
        const {combat, identity} = entity.state
        if (!combat.attackActive || combat.isDead) {
            endAttack(entity)
            return
        }

        const activeWeapon = combat.activeWeapon ?? combat.weapon
        const executor = executors[activeWeapon.type]
        const previous = activatedAttacks.get(identity.id)
        if (previous !== executor) {
            if (previous) endAttack(entity)
            activatedAttacks.set(identity.id, executor)
            const dirInfo = aiTargetDirs.get(identity.id)
            let dirX = dirInfo?.dx ?? combat.attackDirX
            let dirZ = dirInfo?.dz ?? combat.attackDirZ
            const len = Math.hypot(dirX, dirZ)
            if (len < 0.001) { dirX = 0; dirZ = 1 }
            else { dirX /= len; dirZ /= len }
            executor.start(combat, entity, {x: dirX, y: 0, z: dirZ}, noopExecCtx)
        }
        executor.update(dt, combat, entity, noopExecCtx)
    }

    const updateBullets = (dt: number): void => { rangedExecutor.updateBullets(dt, characters) }

    return {
        setPlayerHitstop, setOnMeleeImpact, registerWorldDamageTargets, clearBullets, advanceTime, tickTimers, applyRollDamage,
        updateAttack, endAttack, updateBullets, onAttackEvent,
        offhandActive: (entity: CharacterEntity) => meleeExecutor.slotActive(entity.state.combat, 'off_hand'),
        mainhandActive: (entity: CharacterEntity) => meleeExecutor.slotActive(entity.state.combat, 'main_hand'),
        anyHitWindow: (entity: CharacterEntity) => meleeExecutor.anyWindowActive(entity.state.combat),
        shiftOrigin: rangedExecutor.shiftOrigin,
        visitFlights: rangedExecutor.visitFlights,
    }
}
