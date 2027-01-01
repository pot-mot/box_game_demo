import {isFlight, isWaterMovement} from '../../character/state_machine/state_names.ts'
import {createRangedAim} from './ranged_aim.ts'
import {MathUtils, Vector3, type Scene, type PerspectiveCamera, type WebGLRenderer} from 'three'
import type {SharedWorld} from '../../physics/world.ts'
import {cameraShakeEnabled} from '../../ui/camera_shake.ts'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import {createOcclusion, type OcclusionSources} from './occlusion.ts'
import {createCameraCollisionResolver} from '../../physics/camera_collision.ts'
import type {TerrainContext} from '../../entity/terrain/base/types'
import type {CharacterEntitySystem} from '../../entity/character/physics/world.ts'
import type {SpawnBoxCallback} from '../../entity/character/ai/types.ts'
import type {FocusController} from '../control/camera_control.ts'
import {createPlayerControl} from '../control/player_control.ts'
import {getInputRegistry} from '../../input/registry.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {createPlayerLockOn} from './lock_on.ts'
import {setupLockMarker} from './lock_marker.ts'
import {setupHealthBars} from './health_bar.ts'
import type {SkillTimerRowData, TimerCellData, TimerRowData} from './player_debug_hud.ts'
import {createPlayerDebugHUD} from './player_debug_hud.ts'
import {createPlayerHUD} from './player_hud.ts'
import {createDeathScreen} from './death_screen.ts'
import {orderedSegments, segmentDisplayName} from '../../character/weapon/attack_chain.ts'
import {weaponDisplayName} from '../../character/weapon/catalog.ts'
import {translate} from '../../i18n/index.ts'
import {segmentCooldownRemaining} from '../../character/combat/attack_runtime.ts'
import {guardMaxOf} from '../../character/combat/types.ts'
import type {InteractionProvider} from '../../character/interaction/types.ts'
import {setupPlayInteraction} from './interaction/index.ts'
import {createConsumableAction} from './consumable_action.ts'
import {HIT_SHAKE_DURATION, HIT_SHAKE_AMPLITUDE} from './constants.ts'
import type {PlayWorldOrigin} from './world_origin.ts'

export interface PlayModeController {
    /** 平台与乘客位置确定后、物理步进之前的换原点安全点。 */
    readonly beforePhysicsStep?: () => void
    readonly shiftOrigin?: (dx: number, dz: number) => void
    /** 每渲染帧一次、物理步进前：采样输入并写入角色 */
    sampleInput: () => void
    /** 每物理步：交互计时等游戏逻辑（状态机 / 动画由角色系统自身按步推进） */
    fixedUpdate: (dt: number) => void
    /** 每渲染帧一次、物理步进与插值同步之后：相机 / HUD / 表现层 */
    renderUpdate: (dt: number) => void
    /** 注册交互目标提供者（交互物 / 掉落物等系统） */
    registerInteractionProvider: (provider: InteractionProvider) => void
    readonly setInventoryOpen?: (open: boolean) => void
    readonly consumableHost?: HTMLElement
    requestDrink?: (activate: () => void) => boolean
    /** 释放游玩模式挂载的全部 HUD、监听、头顶状态条与锁定标点（箱庭预览 ↔ 游玩切换回收用） */
    dispose?: () => void
}

/** 游玩和可操控展示场景共用玩家输入、战斗、交互、镜头和状态条。 */
export const setupPlayPlayer = (
    scene: Scene,
    camera: PerspectiveCamera,
    renderer: Pick<WebGLRenderer, 'domElement'>,
    characterSystem: CharacterEntitySystem,
    options: {
        readonly signal?: AbortSignal
        readonly initialDistance?: number
        readonly initialYaw?: number
        readonly hudBottomRight?: boolean
        readonly shared?: SharedWorld
        readonly occluders?: OcclusionSources
    } = {},
): PlayModeController & {readonly orbit: FocusController; requestDrink: (activate: () => void) => boolean} => {
    const interaction = setupPlayInteraction(camera, characterSystem, renderer.domElement)
    /* 相机跟随目标取身体中心（mesh 原点在脚底，直接用 mesh.position 会导致相机压低） */
    const cameraTarget = new Vector3()
    const probe = options.shared && options.initialDistance !== undefined
        ? createCameraCollisionResolver(options.shared, {obstacles: 'terrain'})
        : undefined
    const fade = options.occluders && createOcclusion(options.occluders)
    const lockOn = createPlayerLockOn(characterSystem, camera)
    let aim: Vector3 | undefined
    const playerControl = createPlayerControl(camera, renderer.domElement, {
        getTarget: () => {
            /* 跟随点使用渲染插值位置。 */
            const p = characterSystem.getPlayerRenderPosition()
            if (!p) {
                aim = undefined
                lockOn.release()
                return undefined
            }
            cameraTarget.set(p.x, p.y, p.z)
            return cameraTarget
        },
        getHeight: options.initialDistance !== undefined ? undefined : () => {
            const config = characterSystem.getPlayerCharacter()?.state.config
            return config ? bodyFormOf(config.bodyFormId).base.size.height * config.scale : 0
        },
        isAirborne: () => characterSystem.getPlayerCharacter()?.state.stateMachine.air.airborne === true,
        isEngaged: () => (characterSystem.getPlayerCharacter()?.state.combat.engagementRemaining ?? 0) > 0,
        move: (dx, dz, jump, forwardX, forwardZ, roll, swimLift, sprint, fly, flyLift) => {
            const pos = aim && characterSystem.getPlayerRenderPosition()
            const lockYaw = aim && pos ? Math.atan2(aim.x - pos.x, aim.z - pos.z) : undefined
            characterSystem.setPlayerMove(dx, dz, jump, forwardX, forwardZ, roll, swimLift, sprint, fly, flyLift, lockYaw)
        },
        cycleAttackModule: () => characterSystem.cyclePlayerAttackModule(),
        combat: {
            onLightAttackStart: () => characterSystem.beginPlayerAttackHold('light'),
            onLightAttack: (held) => characterSystem.endPlayerAttackHold('light', held),
            onLightAttackCancel: () => characterSystem.cancelPlayerAttackHold('light'),
            onHeavyAttackStart: () => characterSystem.beginPlayerAttackHold('heavy'),
            onHeavyAttack: (held) => characterSystem.endPlayerAttackHold('heavy', held),
            onHeavyAttackCancel: () => characterSystem.cancelPlayerAttackHold('heavy'),
        },
        lock: {
            onToggle: lockOn.toggle,
            getAimPoint: () => {
                aim = lockOn.getAimPoint()
                return aim
            },
            onOrbit: () => {
                lockOn.release()
                aim = undefined
            },
        },
        pointerActions: MOUSE_ACTIONS_BY_MODE.play,
        signal: options.signal,
        initialDistance: options.initialDistance,
        initialYaw: options.initialYaw,
        resolveCameraDistance: probe,
        resolveOrbitTravel: options.shared && createCameraCollisionResolver(options.shared, {obstacles: 'building'}),
    })
    const drink = createConsumableAction(characterSystem.getPlayerCharacter)
    const lockMarker = setupLockMarker(scene)
    const hud = createPlayerHUD(options.hudBottomRight, options.hudBottomRight ? undefined : playerControl.touch)
    options.signal?.addEventListener('abort', () => {
        const player = characterSystem.getPlayerCharacter()
        if (player) player.state.combat.rangedTarget = undefined
        fade?.dispose()
        characterSystem.setOnMeleeImpact(null)
        interaction.dispose()
        drink.dispose()
        hud.destroy()
        lockMarker.dispose()
    }, {once: true})

    /* 近战命中相机震动：由角色系统命中冲击回调触发，叠加在轨道相机更新之后 */
    let shakeTime = 0
    characterSystem.setOnMeleeImpact(() => {
        if (cameraShakeEnabled()) shakeTime = HIT_SHAKE_DURATION
    })
    const applyHitShake = (dt: number): void => {
        if (shakeTime <= 0) return
        shakeTime -= dt
        if (!cameraShakeEnabled()) return
        const k = Math.max(shakeTime / HIT_SHAKE_DURATION, 0) * HIT_SHAKE_AMPLITUDE
        camera.position.x += (Math.random() * 2 - 1) * k
        camera.position.y += (Math.random() * 2 - 1) * k
        camera.position.z += (Math.random() * 2 - 1) * k
    }

    const rangedAim = options.shared && createRangedAim(camera, options.shared)
    /** 每渲染帧一次，在物理步进前采样。 */
    const sampleInput = (): void => {
        playerControl.move()
        interaction.sampleInput()
        const player = characterSystem.getPlayerCharacter()
        if (player && rangedAim) player.state.combat.rangedTarget = rangedAim(player, aim)
    }

    /** 每物理步：交互计时与激活（边沿只在首个物理步消费一次） */
    const fixedUpdate = (dt: number): void => {
        drink.fixedUpdate()
        interaction.fixedUpdate(dt)
    }

    const renderUpdate = (dt: number): void => {
        playerControl.update(dt)
        lockMarker.update(aim)
        applyHitShake(dt)
        const player = characterSystem.getPlayerCharacter()
        fade?.update(camera.position, player && !playerControl.isFocused() ? cameraTarget : undefined, dt)
        hud.setVisible(player !== undefined)
        if (player) {
            hud.update({
                health: player.state.combat.health,
                maxHealth: player.state.combat.maxHealth,
                poise: player.state.combat.poise,
                poiseMax: player.state.combat.poiseMax,
                stamina: player.state.stamina.current,
                staminaMax: player.state.stamina.max,
                guard: player.state.combat.guard,
                guardMax: guardMaxOf(player.state.combat),
                charge: player.state.combat.attackCharge,
                flying: isFlight(player.stateMachine.currentState),
                swimming: isWaterMovement(player.stateMachine.currentState) || player.stateMachine.currentState === 'swim_attacking',
                locked: aim !== undefined,
                heavyHolding: player.state.combat.attackHolding && player.state.combat.activeSegment?.key === 'heavy',
                charging: player.state.combat.attackHolding || player.state.combat.attackCharge > 0,
            })
        }
    }

    return {
        orbit: playerControl,
        shiftOrigin: (dx, dz) => {
            if (aim) {
                aim.x += dx
                aim.z += dz
            }
            playerControl.shiftOrigin(dx, dz)
            interaction.shiftOrigin(dx, dz)
        },
        sampleInput,
        fixedUpdate,
        renderUpdate,
        registerInteractionProvider: interaction.registerProvider,
        setInventoryOpen: hud.setInventoryOpen,
        consumableHost: hud.consumableHost,
        requestDrink: drink.request,
    }
}

export const setupPlayMode = (
    scene: Scene,
    camera: PerspectiveCamera,
    renderer: Pick<WebGLRenderer, 'domElement'>,
    shared: SharedWorld,
    _terrainSources: TerrainContext[],
    characterSystem: CharacterEntitySystem,
    boxSpawner: SpawnBoxCallback,
    options: {
        readonly signal?: AbortSignal
        readonly worldOrigin?: PlayWorldOrigin
        readonly occluders?: OcclusionSources
        readonly onReturnHome: () => void
    },
): PlayModeController => {
    characterSystem.setAIEnabled(true)
    characterSystem.activateAI()
    characterSystem.registerBoxSpawner(boxSpawner)

    const playAbort = new AbortController()
    const onOuterAbort = (): void => { playAbort.abort() }
    options.signal?.addEventListener('abort', onOuterAbort, {once: true})

    const controller = setupPlayPlayer(scene, camera, renderer, characterSystem, {signal: playAbort.signal, shared, occluders: options.occluders})
    characterSystem.setPlayerHitstop(true)
    const cameraDir = new Vector3()
    const healthBars = setupHealthBars(characterSystem.getPlayerCharacter, characterSystem.getAll)

    const debugHud = createPlayerDebugHUD()
    /* 调试 HUD 默认关闭，输入动作 toggle_debug_hud（默认 ~，可在按键设置中修改）控制显隐 */
    let debugHudVisible = false
    const offDebugHud = getInputRegistry().onActionDown('toggle_debug_hud', () => {
        debugHudVisible = !debugHudVisible
        debugHud.setVisible(debugHudVisible)
    })
    let playerDied = false
    let hadPlayer = false
    let disposed = false
    const deathScreen = createDeathScreen(options.onReturnHome, options.onReturnHome)

    const renderUpdate = (dt: number): void => {
        if (disposed) return
        controller.renderUpdate(dt)
        healthBars.update(camera)

        const player = characterSystem.getPlayerCharacter()
        if (player) {
            hadPlayer = true
            /* 血量 / 韧性等基础 HUD 常驻；调试面板由 toggle_debug_hud 动作控制 */
            debugHud.setVisible(debugHudVisible)

            if (debugHudVisible) {
                const timers: TimerRowData[] = []

                /* 每攻击段一行：动作时间 + 恢复时间 + 冷却时间 三个计时器
                 * 行顺序 = 武器攻击链展示顺序（轻1 → 轻2 → 重1 → 重2），段由武器模组声明 */
                const skillTimers: SkillTimerRowData[] = []
                const emptyCell = (text: string): TimerCellData => ({fillRatio: 0, fillColor: 'transparent', text})

                /* 冷却单元格：触发瞬间满条，随冷却流逝排空（cooldownTimer 递减）；就绪/无冷却时显示 0.0 */
                const cooldownCell = (cd: number, cdMax: number): TimerCellData => cdMax > 0
                    ? {
                        fillRatio: cd / cdMax,
                        fillColor: cd > 0 ? 'var(--dc-danger)' : 'var(--dc-info)',
                        text: `${cd.toFixed(1)}s`,
                    }
                    : emptyCell('0.0s')

                /* 翻滚技能（移动技能）：只有动作与冷却两段，动作期间用状态机驻留时间填充 */
                const roll = player.state.combat.rollSkill
                const rollCfg = roll.config
                const rolling = player.stateMachine.currentState === 'rolling'
                skillTimers.push({
                    label: translate('play.hotbar.roll'),
                    action: rolling
                        ? {fillRatio: Math.min(1, player.stateMachine.stateTime / rollCfg.duration), fillColor: 'var(--dc-orange-bright)', text: `${player.stateMachine.stateTime.toFixed(2)}s`}
                        : emptyCell(`${rollCfg.duration.toFixed(2)}s`),
                    recovery: emptyCell('-'),
                    cooldown: cooldownCell(roll.cooldownTimer, rollCfg.cooldown),
                })

                for (const segment of orderedSegments(player.state.combat.attacks)) {
                    const isActive = player.state.combat.attackActive && player.state.combat.activeSegment?.id === segment.id
                    const t = player.state.combat.attackTimer

                    /* 动作计时：attackTimer 处于 [0, duration] 区间时填充 */
                    const action: TimerCellData = isActive && segment.duration > 0 && t <= segment.duration
                        ? {fillRatio: Math.min(1, t / segment.duration), fillColor: 'var(--dc-orange-bright)', text: `${t.toFixed(2)}s`}
                        : emptyCell(segment.duration > 0 ? `${segment.duration.toFixed(2)}s` : '-')

                    /* 恢复计时：attackTimer 越过 duration 后填充（recovery = 0 的段无恢复段） */
                    const recovery: TimerCellData = isActive && segment.recovery > 0 && t > segment.duration
                        ? {fillRatio: Math.min(1, (t - segment.duration) / segment.recovery), fillColor: 'var(--dc-info)', text: `${(t - segment.duration).toFixed(2)}s`}
                        : emptyCell(segment.recovery > 0 ? `${segment.recovery.toFixed(2)}s` : '-')

                    /* 冷却计时：从段触发时刻开始（段冷却递减），就绪/无冷却时显示 0.0 */
                    skillTimers.push({
                        label: segmentDisplayName(segment),
                        action,
                        recovery,
                        cooldown: cooldownCell(segmentCooldownRemaining(player.state.combat, segment.id), segment.cooldown),
                    })
                }

                const local = characterSystem.getPlayerRenderPosition() ?? player.mesh.position
                const pos = origin?.coordinates.toWorld({space: 'runtime', x: local.x, y: local.y, z: local.z}) ?? local
                camera.getWorldDirection(cameraDir)
                const cameraYawDeg = (MathUtils.radToDeg(Math.atan2(cameraDir.x, cameraDir.z)) + 360) % 360
                const cameraPitchDeg = MathUtils.radToDeg(Math.asin(Math.max(-1, Math.min(1, cameraDir.y))))

                debugHud.update({
                    stateName: player.stateMachine.currentState,
                    stateTime: player.stateMachine.stateTime,
                    timers,
                    skillTimers,
                    weaponLabel: weaponDisplayName(player.state.combat.weapon),
                    attackModuleLabel: translate(player.state.combat.attackModules.get(player.state.combat.attackModule)?.def.nameKey ?? 'character.idle'),
                    positionX: pos.x,
                    positionY: pos.y,
                    positionZ: pos.z,
                    facingDeg: characterSystem.getFacing(player.state.identity.id),
                    cameraYawDeg,
                    cameraPitchDeg,
                })
            }
        } else {
            debugHud.setVisible(false)
            if (hadPlayer && !playerDied) {
                playerDied = true
                deathScreen.show()
            }
        }
    }

    const dispose = (): void => {
        if (disposed) return
        disposed = true
        options.signal?.removeEventListener('abort', onOuterAbort)
        offDebugHud()
        characterSystem.setPlayerHitstop(false)
        playAbort.abort()
        healthBars.dispose()
        debugHud.destroy()
        deathScreen.destroy()
    }

    playAbort.signal.addEventListener('abort', () => {
        if (!disposed) dispose()
    }, {once: true})

    const origin = options.worldOrigin
    const focus = new Vector3()
    const beforePhysicsStep = origin && (() => {
        const player = characterSystem.getPlayerCharacter()
        origin.beforePhysicsStep(player ? player.body.translation(focus) : camera.position)
    })
    return {...controller, beforePhysicsStep, renderUpdate, dispose}
}
