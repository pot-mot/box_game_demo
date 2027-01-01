import type {CharacterEntity} from '../../../character/types.ts'
import {moduleToDraw, type AttackResult} from '../../../character/combat/types.ts'
import {canStartAttack, inRecoveryWindow} from '../../../character/combat/attack_runtime.ts'
import {segmentTotalDuration, isChargeableKey, type AttackKey, type GroundAttackKey} from '../../../character/weapon/attack_chain.ts'
import {isAirborneAttackState} from '../../../character/state_machine/states/air_attacking.ts'
import {resolvePhases} from '../../../character/combat/attack_phases.ts'
import {canAffordStaminaEntry} from '../../../character/stamina/runtime.ts'
import {holdModeOf} from './equipment_runtime.ts'
import type {CharacterRegistry} from './character_registry.ts'

/** 渲染帧锁存输入；全体角色推进完毕后统一清除一次性脉冲。 */
export const createPlayerInput = (
    registry: Pick<CharacterRegistry,
        'characters'>,
) => {
    const {characters} = registry

    let playerAttackPending = false
    let playerDx = 0
    let playerDz = 0
    let playerJump = false
    let playerRoll = false
    let playerFly = false
    let playerSprint = false
    let playerSwimLift = 0
    let playerFlyLift = 0
    let lockedYaw: number | undefined
    let playerForwardX = 0
    let playerForwardZ = 1
    /** 玩家交互脉冲与目标坐标（帧末与攻击脉冲一同归零；目标坐标供 interacting 朝向使用） */
    let playerInteractPending = false
    let playerInteractTargetX = 0
    let playerInteractTargetZ = 0

    /** 玩家攻击脉冲携带的攻击键组（帧末与脉冲一同归零） */
    let playerAttackKey: AttackKey | undefined = undefined
    /** 玩家攻击脉冲携带的按键按住时长（秒），帧末与脉冲一同归零 */
    let playerAttackHoldDuration = 0
    /** 玩家是否正按住可蓄力远程武器的攻击键（持续状态；按住期间冻结蓄力段并累积力度） */
    let playerAttackHeld = false
    /** 玩家当前按住且由盾接管的攻击键（主手盾=轻/重击键，副手盾=重击键）；undefined 表示无盾按住 */
    let playerShieldHoldKey: GroundAttackKey | undefined = undefined
    /** 盾按住已持续时长（秒）：达到 block.holdThreshold 后进入格挡 */
    let playerShieldHoldTime = 0

    const setPlayerMove = (dx: number, dz: number, jump: boolean, forwardX: number, forwardZ: number, roll?: boolean, swimLift?: number, sprint?: boolean, fly?: boolean, flyLift?: number, lockYaw?: number): void => {
        playerDx = dx
        playerDz = dz
        /* 跳跃 / 翻滚 / 飞行切换是渲染帧采样的按下边沿：高刷下会出现「0 物理步」的渲染帧，
         * 必须锁存到下一个物理步消费，否则边沿会被 input.getUpdater() 清掉而丢输入 */
        playerJump = playerJump || jump
        playerRoll = playerRoll || (roll ?? false)
        playerFly = playerFly || (fly ?? false)
        playerSprint = sprint ?? false
        playerSwimLift = swimLift ?? 0
        playerFlyLift = flyLift ?? 0
        lockedYaw = lockYaw
        playerForwardX = forwardX
        playerForwardZ = forwardZ
    }

    const setPlayerAttack = (attackKey?: AttackKey, holdDuration?: number): AttackResult => {
        const player = getPlayerCharacter()
        if (!player || player.state.combat.isDead) return 'dead'
        /* 空中攻击态按下的攻击键统一映射到空中攻击键（无空中链的武器起手解析失败 → 拒绝） */
        const key: AttackKey = isAirborneAttackState(player.stateMachine.currentState) ? 'air' : (attackKey ?? 'light')
        const hold = holdDuration ?? 0
        if (player.state.combat.attackActive) {
            /* 攻击中不再拒绝：写入单帧脉冲，由 attacking 段转换在段末推进（同键续链/异键切链） */
            playerAttackPending = true
            playerAttackKey = key
            playerAttackHoldDuration = hold
            return 'ok'
        }
        /* 非攻击中：按键起手解析（起手候选守卫 + 冷却），无候选才拒绝 */
        const {combat} = player.state
        const canStart = canStartAttack(combat, {
            dx: playerDx, dz: playerDz, holdDuration: hold, attackKey: key,
        }, moduleToDraw(combat)?.attacks)
        if (!canStart) return 'cooldown'
        playerAttackPending = true
        playerAttackKey = key
        playerAttackHoldDuration = hold
        return 'ok'
    }

    /**
     * 盾接管按键：主手盾由轻 / 重击键控盾（长按=格挡、短按仍可盾击 / 盾撞）；
     * 副手盾仅重击键控盾（长按=格挡、短按不出招，副手盾无攻击能力）。
     */
    const shieldForKey = (player: CharacterEntity, key: GroundAttackKey) => {
        const {combat} = player.state
        const drawn = moduleToDraw(combat)
        const main = drawn?.primaryWeapon ?? combat.weapon
        if (main.type === 'melee' && main.block) return main.block
        const off = combat.offhand?.weapon
        const mode = drawn?.def.holdMode ?? holdModeOf(player)
        return key === 'heavy' && mode !== 'two_handed' && off?.type === 'melee' ? off.block : undefined
    }

    /**
     * 玩家按下攻击键：
     * - **后摇窗口内按下 = 连段预输入**：写单帧脉冲（段末消费推进下一段），动作阶段（抬手 / 挥斩 / 蓄力中）的按键一律忽略；
     * - 其余情况：可蓄力攻击（远程弓 / 投掷、近战重击）进入蓄力（按住期间冻结并累积力度）；盾键转入举盾计时。
     */
    const beginPlayerAttackHold = (attackKey?: AttackKey): void => {
        const player = getPlayerCharacter()
        if (!player || player.state.combat.isDead) return
        /* 空中攻击不可蓄力：空中攻击态忽略蓄力保持，松开后按空中攻击语义出招 */
        if (isAirborneAttackState(player.stateMachine.currentState)) return
        const key = attackKey ?? 'light'
        /* 盾键：记录按下时刻，长按超过阈值后进入格挡（不进蓄力） */
        if (key !== 'air' && shieldForKey(player, key) !== undefined) {
            /* 已有盾键按住时忽略后续盾键（主手盾双键均可控盾），避免互相覆盖致松手误出招 */
            if (playerShieldHoldKey !== undefined) return
            playerShieldHoldKey = key
            playerShieldHoldTime = 0
            playerAttackHeld = false
            return
        }
        /* 后摇窗口内按下攻击键：写连段预输入脉冲（按住计时吞掉松开时的补脉冲，避免重复出招） */
        if (player.state.combat.attackActive && inRecoveryWindow(player.state.combat)) {
            playerAttackHeld = true
            setPlayerAttack(key, 0)
            return
        }
        /* 该攻击键的起手段声明了 chargeFullTime 才进入蓄力；否则忽略（松开时按原有语义出招） */
        const {combat} = player.state
        const attacks = moduleToDraw(combat)?.attacks ?? combat.attacks
        if (!isChargeableKey(attacks, key)) return
        playerAttackHeld = true
        if (!combat.attackActive) {
            if (!canStartAttack(combat, {dx: playerDx, dz: playerDz, holdDuration: 0, attackKey: key}, attacks)) {
                playerAttackHeld = false
                return
            }
            playerAttackPending = true
            playerAttackKey = key
            playerAttackHoldDuration = 0
        }
    }

    /** 玩家松开攻击键：盾键 → 长按已举盾则仅落盾（不出招），短按按该键出招；否则蓄力结束或按原有语义触发攻击 */
    const endPlayerAttackHold = (attackKey: AttackKey, holdDuration: number): void => {
        if (playerShieldHoldKey === attackKey) {
            const player = getPlayerCharacter()
            const wasBlocking = player?.state.combat.blocking === true
            playerShieldHoldKey = undefined
            playerShieldHoldTime = 0
            if (player === undefined) return
            player.state.combat.blockHeld = false
            /* 已进入格挡 → 松手仅落盾；未进入格挡（短按）→ 主手盾出招，副手盾无攻击 */
            const main = moduleToDraw(player.state.combat)?.primaryWeapon ?? player.state.combat.weapon
            if (!wasBlocking && main.type === 'melee' && main.block !== undefined) {
                setPlayerAttack(attackKey, holdDuration)
            }
            return
        }
        /* 盾键但非当前按住键（主手盾双键并存时被忽略者）：松手不应触发攻击 */
        if (attackKey !== 'air') {
            const player = getPlayerCharacter()
            if (player !== undefined && shieldForKey(player, attackKey) !== undefined) return
        }
        if (playerAttackHeld) {
            playerAttackHeld = false
            return
        }
        setPlayerAttack(attackKey, holdDuration)
    }

    /** 玩家取消攻击保持（按下后拖拽旋转视角、失焦等）：盾键仅落盾，蓄力键清空并中止当前攻击段 */
    const cancelPlayerAttackHold = (attackKey: AttackKey): void => {
        if (playerShieldHoldKey === attackKey) {
            const player = getPlayerCharacter()
            playerShieldHoldKey = undefined
            playerShieldHoldTime = 0
            if (player !== undefined) player.state.combat.blockHeld = false
            return
        }
        if (!playerAttackHeld) return
        playerAttackHeld = false
        const player = getPlayerCharacter()
        if (!player || !player.state.combat.attackActive) return
        const segment = player.state.combat.activeSegment
        if (segment === undefined) return
        /* 直接把段标记为「已播完」：下一次状态机更新即退出 attacking（不发射，不推进缓冲） */
        player.state.combat.phaseIndex = resolvePhases(segment.phases).length
        player.state.combat.attackTimer = segmentTotalDuration(segment)
        player.state.combat.attackHolding = false
        player.state.combat.bufferedSegment = undefined
    }

    const setPlayerInteract = (pending: boolean, targetX: number, targetZ: number): void => {
        playerInteractPending = pending
        if (pending) {
            playerInteractTargetX = targetX
            playerInteractTargetZ = targetZ
        }
    }

    const getPlayerCharacter = (): CharacterEntity | undefined =>
        characters.find(c => c.state.identity.isPlayer && !c.state.combat.isDead)

    const applyInput = (entity: CharacterEntity, dt: number, drawWeapon: (actor: CharacterEntity, animate: boolean) => void): void => {
        /* 盾长按计时：按住盾键期间累计时长，供阈值判定举盾 */
        if (playerShieldHoldKey !== undefined) playerShieldHoldTime += dt
        /* 交互目标活跃：本帧按下交互键，或正处于 interacting（攀爬梯子期间屏蔽重复交互目标） */
        entity.state.interaction.active = entity.state.interaction.ladder === undefined
            && (playerInteractPending || entity.stateMachine.currentState === 'interacting')
        if (playerInteractPending) {
            entity.state.interaction.targetX = playerInteractTargetX
            entity.state.interaction.targetZ = playerInteractTargetZ
        }
        /* 先验证拔出后的招式，真正消费输入时才换挂点，避免普通拖镜按下就拔刀。 */
        const attack = playerAttackPending && (entity.state.combat.attackActive || canAffordStaminaEntry(entity.state.stamina, 'attack'))
        if (attack) {
            drawWeapon(entity, false)
        } else if (playerShieldHoldKey !== undefined && holdModeOf(entity) === 'sheathed') {
            const shield = shieldForKey(entity, playerShieldHoldKey)
            if (shield && playerShieldHoldTime >= shield.holdThreshold) drawWeapon(entity, false)
        }
        const block = entity.state.combat.block
        const playerBlockHeld = playerShieldHoldKey !== undefined
            && block !== undefined
            && entity.state.combat.guard > 0
            && !entity.state.combat.isDead
            && entity.stateMachine.currentState !== 'guard_broken'
            && playerShieldHoldTime >= block.holdThreshold
        entity.stateMachine.setInput(playerDx, playerDz, playerJump, attack, playerRoll, playerAttackKey, playerAttackHoldDuration, playerAttackHeld, playerInteractPending, playerBlockHeld, playerSwimLift, playerSprint, playerFly, playerFlyLift, playerForwardX, playerForwardZ)
        /* 攻击期间（含待起手帧）瞄准方向优先取锁定点，未锁定时取相机前方：角色随之转向瞄准方向，
         * 弹道也按该瞄准方向发射（不随武器骨骼姿态偏差偏轴） */
        if (attack || entity.state.combat.attackActive) {
            entity.state.combat.attackDirX = lockedYaw === undefined ? playerForwardX : Math.sin(lockedYaw)
            entity.state.combat.attackDirZ = lockedYaw === undefined ? playerForwardZ : Math.cos(lockedYaw)
        }
    }

    const finishStep = (): void => {
        playerAttackPending = false
        playerAttackHoldDuration = 0
        playerJump = false
        playerRoll = false
        playerFly = false
        playerInteractPending = false
    }

    const moveX = (): number => playerDx
    const moveZ = (): number => playerDz

    return {
        shiftOrigin: (dx: number, dz: number): void => {
            if (!playerInteractPending) return
            playerInteractTargetX += dx
            playerInteractTargetZ += dz
        },
        setPlayerMove, setPlayerAttack, beginPlayerAttackHold, endPlayerAttackHold, cancelPlayerAttackHold,
        attackHeld: () => playerAttackHeld,
        setPlayerInteract, getPlayerCharacter, applyInput, finishStep, moveX, moveZ, lockYaw: () => lockedYaw,
    }
}
