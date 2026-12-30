import {Scene} from 'three'
import {ATTACK_FOOTWORK} from '../../character/state_machine/constants.ts'
import {alignAirStrikeToGround} from '../../entity/character/physics/attack_alignment.ts'
import {ACTOR_JUMP_HEIGHT, SUSPENDED_HEIGHT} from './constants.ts'
import {inRecoveryWindow} from '../../character/combat/attack_runtime.ts'
import {resolvePhases} from '../../character/combat/attack_phases.ts'
import {movementDefaults} from '../../character/movement.ts'
import type {AttackSegment} from '../../character/weapon/attack_chain.ts'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import {setupCharacterEntities} from '../../entity/character/physics/world.ts'
import {FIXED_TIME_STEP as DT} from '../../physics/constants.ts'
import {createFixedStepStepper} from '../../physics/fixed_step.ts'
import {createSharedWorld} from '../../physics/world.ts'
import type {CharacterSaveConfig} from '../../save_load/types.ts'
import {canPreviewCharge, type SegmentCharge} from './actor.ts'
import type {PreviewRate, PreviewSpan} from './preview_timeline.ts'
import type {PreviewSource} from './preview_track.ts'

export interface CombatPreviewOptions {
    readonly source: PreviewSource
    readonly segments: readonly AttackSegment[]
    readonly charges: Readonly<Record<string, SegmentCharge>>
    readonly distance: number
    readonly mode?: 'ground' | 'jump' | 'flight' | 'swim'
    readonly hz: PreviewRate
}

const configOf = (source: PreviewSource, player: boolean): CharacterSaveConfig => {
    const form = bodyFormOf(player ? source.bodyFormId : 'humanoid')
    const mode = source.attackModule
    const slot = form.id === 'horse' ? 'hooves' : form.id === 'wolf' ? mode === 'claw' ? 'claw' : 'head'
        : form.id === 'wyvern' ? 'wing_claw' : 'main_hand'
    const loadout: Record<string, string> = {...form.defaultWeaponLoadout, [slot]: source.weapon.id}
    if (mode === 'dual_wield') loadout.off_hand = source.weapon.id
    const breath = source.attackWeapons?.values().next().value
    if (mode === 'breath' && breath) loadout.breath = breath.id
    return {
        ...movementDefaults(form.id), bodyFormId: form.id, scale: 1, jumpHeight: ACTOR_JUMP_HEIGHT,
        maxHealth: 10000, faction: player ? 1 : 2, isPlayer: player,
        tendency: {tendencyId: 'hostileExceptSelf'},
        equipment: {armor: {}, limb: {}, weapon: player ? loadout : {}},
    }
}

/** 每一侧独立创建物理世界。仅提供输入和起手选择，伤害、受击、弹丸及顿帧由游玩系统推进。 */
export const createDuel = (parent: Scene, options: CombatPreviewOptions, withTarget: boolean) => {
    const {source, segments, distance, charges} = options
    const scene = new Scene()
    const shared = createSharedWorld()
    const sys = setupCharacterEntities(scene, shared)
    const dispose = () => {
        try {
            sys.clearBullets()
            for (const entry of [...sys.getEntityList()]) sys.remove(entry.id)
        } finally {
            scene.removeFromParent()
            shared.eventQueue.free()
            shared.world.free()
        }
    }
    try {
        sys.setAIEnabled(false)
        const first = segments[0]
        const key = first.key
        const flying = key === 'air' && options.mode === 'flight'
        const swimming = key !== 'air' && options.mode === 'swim'
        const jumping = key === 'air' && !flying
        const {id} = sys.add({...configOf(source, true), flightEnabled: flying}, 0, 1, 0)
        sys.markPlayer(id)
        sys.setAttackModule(id, source.attackModule)
        const player = sys.getPlayerCharacter()!
        const combat = player.state.combat
        const target = withTarget ? sys.add(configOf(source, false), 0, 1, distance) : undefined
        if (target) sys.setFacing(target.id, 180)
        const foe = target && sys.getAll().find(c => c.state.identity.id === target.id)
        // 只在回放时给重复命中补上上身反应，不打断免硬直状态或改变物理判定。
        const spine = foe?.appearanceGroup.getObjectByName('spine')
        const neck = foe?.appearanceGroup.getObjectByName('headNeck')
        const applyReaction = (weight: number) => {
            if (!weight) return
            spine?.rotateX(-0.19 * weight)
            neck?.rotateX(-0.12 * weight)
        }
        let suspended = false
        const step = createFixedStepStepper(shared, [sys], {
            beforeStep() {
                if (!suspended) return
                // 轴锁只约束物理冲量，飞行起势和砸地仍会直接写入竖直速度。
                for (const actor of sys.getAll()) {
                    const v = actor.body.linvel()
                    if (v.y !== 0) actor.body.setLinvel({x: v.x, y: 0, z: v.z}, true)
                }
            },
        })
        let time = 0
        const advance = () => step(DT, time++ * DT)
        for (let i = 0; i < 60; i++) advance()

        const floorY = player.body.translation().y
        // 展示世界只约束垂直位移。双方等高，保留水平冲击、真实武器判定和水中状态机。
        if (flying || swimming) {
            suspended = true
            for (const actor of sys.getAll()) {
                const p = actor.body.translation()
                actor.body.setTranslation({...p, y: p.y + SUSPENDED_HEIGHT}, true)
                actor.body.setEnabledTranslations(true, false, true, true)
                if (swimming) actor.state.environment.fluidFraction = 1
            }
            for (let i = 0; i < 48; i++) {
                if (flying && player.stateMachine.currentState === 'falling') {
                    sys.setPlayerMove(0, 0, false, 0, 1, false, 0, false, true)
                }
                advance()
            }
        }
        const targetCenter = bodyFormOf('humanoid').base.centerOffsetY
        let lifted = false
        let landed = false
        let requested = false
        let lastHealth = foe?.state.combat.health ?? 0
        let reactionTime = Infinity
        // 单段检视允许从后续招式直接起手，只改本场角色的入口，不改共享武器表。
        const attacks = combat.attacks
        combat.attacks = {...attacks, chains: {...attacks.chains, [key]: {
            ...attacks.chains[key], entries: [{segmentId: first.id}],
        }}}
        const progress = {tick: -1, hit: 0, tail: 0}
        let previous = ''
        let held = false
        let fullTicks = 0
        sys.setDebugVisible('attack', true)
        if (withTarget) sys.setDebugVisible('hurt', true)
        const press = (segment: AttackSegment) => {
            held = canPreviewCharge(segment) && (charges[segment.id]?.percent ?? 0) > 0
            if (held) sys.beginPlayerAttackHold(key)
            else sys.setPlayerAttack(key)
            fullTicks = 0
        }
        const run = () => {
            const tick = ++progress.tick
            // 两侧朝相同的初始目标点瞄准，补偿远程武器挂点相对身体中线的横向偏移。
            const yaw = source.weapon.type === 'ranged' && combat.attackActive && distance > combat.muzzleZ
                ? Math.atan2(-combat.muzzleX, distance - combat.muzzleZ) : 0
            // flying 不直接接攻击。提前一拍退到 falling，让真实 air 链接管，收招后恢复飞行。
            const toggleFlight = flying && (tick === 8 && player.stateMachine.currentState === 'flying'
                || progress.hit > 0 && player.stateMachine.currentState === 'falling')
            sys.setPlayerMove(0, 0, jumping && tick === 0, Math.sin(yaw), Math.cos(yaw), false, 0, false, toggleFlight, 0, yaw)
            const current = combat.activeSegment
            // 剩余上升速度不超过 1 m/s，约在顶点前 3 cm 出招。
            const nearApex = jumping && lifted && !landed && player.body.linvel().y <= 1
            if (!requested && (jumping ? nearApex : tick === 9)) {
                press(first)
                requested = true
            } else if (current && combat.attackActive) {
                if (inRecoveryWindow(combat)) {
                    if (!combat.bufferedSegment && progress.hit < segments.length) press(segments[progress.hit])
                } else if (held && combat.attackHolding) {
                    const setting = charges[current.id]
                    if (setting && combat.attackCharge + 1e-8 >= setting.percent / 100
                        && (setting.percent < 100 || fullTicks++ * DT >= setting.holdSeconds)) {
                        sys.endPlayerAttackHold(key, 0)
                        held = false
                    }
                }
            }
            advance()
            if (foe) {
                const victim = foe.state.combat
                if (victim.health < lastHealth) reactionTime = 0
                else if (victim.hitstopRemaining <= 0) reactionTime += DT
                lastHealth = victim.health
            }
            if (jumping) {
                if (!player.state.physics.isOnGround && player.body.translation().y > floorY + 0.01) lifted = true
                if (lifted && player.state.physics.isOnGround && player.body.linvel().y <= 0.05) landed = true
            }
            const active = combat.attackActive && combat.activeSegment
            if (active && previous !== active.id) {
                // 右侧由游玩逻辑瞄准地面敌人。空击只复用同一落点计算，不产生受击者。
                if (jumping && !withTarget && distance <= ATTACK_FOOTWORK.assistRadius && lifted && !landed) {
                    alignAirStrikeToGround(player, 0, targetCenter)
                }
                previous = active.id
                progress.hit++
            }
            if (!active && progress.hit && (!jumping || landed)) progress.tail++
        }
        const sample = () => {
            const active = combat.attackActive && combat.activeSegment
            const phase: PreviewSpan['phase'] = !active
                ? jumping && !progress.hit ? 'takeoff' : jumping && !landed ? 'fall' : progress.hit ? 'return' : 'ready'
                : combat.attackHolding ? combat.attackCharge >= 1 - 1e-8 ? 'holding' : 'charging'
                    : resolvePhases(active.phases)[combat.phaseIndex]?.name ?? 'done'
            const victim = foe?.state.combat
            return {
                state: player.stateMachine.currentState,
                height: jumping || flying || swimming ? player.body.translation().y - floorY : 0, landed,
                // 硬直只补命中首拍，后续由方向姿态接管；未打断时保留完整短反馈。
                reaction: foe?.stateMachine.currentState === 'flinching'
                    ? 0.45 * Math.max(0, 1 - reactionTime / 0.05) ** 2
                    : foe && ['idle', 'walking'].includes(foe.stateMachine.currentState)
                        ? Math.max(0, 1 - reactionTime / 0.18) ** 2 : 0,
                phase, hit: Math.max(1, progress.hit), segmentId: active ? active.id : '',
                damage: victim ? victim.maxHealth - victim.health : 0,
                stop: combat.hitstopRemaining, targetStop: victim?.hitstopRemaining ?? 0,
                flinch: foe?.stateMachine.currentState === 'flinching',
            }
        }
        const render = () => sys.syncPositions(1)
        return {scene, progress, run, sample, render, applyReaction, dispose, attach: () => parent.add(scene)}
    } catch (error) {
        dispose()
        throw error
    }
}
