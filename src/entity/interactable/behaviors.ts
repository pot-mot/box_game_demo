import type {Object3D} from 'three'
import type {LadderClimbState} from '../../character/state/types.ts'
import type {DoorLockConfig, InteractableConfig, InteractableEntity, InteractableRuntimeContext} from './types.ts'
import type {LadderEntry} from './types.ts'
import type {BreakableSource} from './kinds.ts'
import {
    DOOR_OPEN_SPEED,
    GATE_DEFAULT_SPEED,
    LADDER_DEFAULT_CLEARANCE,
    LADDER_DEPLOY_SPEED,
    LADDER_EXIT_BOTTOM_EXTRA,
    LADDER_EXIT_TOP_OFFSET,
    LADDER_MIN_HALF_DEPTH,
    ladderLayoutOf,
    ROLL_BREAK_DAMAGE,
    SWITCH_MOMENTARY_HOLD,
} from './constants.ts'
import {translate} from '../../i18n/index.ts'
import {findItemDef, itemDisplayName} from '../../inventory/items.ts'

export interface PromptContext {
    readonly actorSide?: '+z' | '-z'
    readonly ladderEnd?: LadderEntry
    readonly hasKey?: (keyDefId: string) => boolean
}

export interface InteractableBehavior {
    /** 是否可被玩家交互（默认 true） */
    readonly interactable: boolean
    /** 交互提示；返回 undefined 表示当前不可交互 */
    prompt: (e: InteractableEntity, info?: PromptContext) => string | undefined
    interact?: (e: InteractableEntity, ctx: InteractableRuntimeContext) => void
    /** 信号（channel on/off）到达 */
    onSignal?: (e: InteractableEntity, on: boolean, ctx: InteractableRuntimeContext) => void
    /** 每帧推进（动画、载客、破坏判定） */
    update: (dt: number, e: InteractableEntity, ctx: InteractableRuntimeContext) => void
    /** 受到攻击（仅 breakable 生效）；返回是否消费本次命中 */
    onAttacked?: (
        e: InteractableEntity,
        source: BreakableSource,
        damageType: string,
        amount: number,
        ctx: InteractableRuntimeContext,
    ) => boolean
}

const isLockOpenDoor = (cfg: DoorLockConfig): boolean =>
    cfg.lockOpen === true || cfg.oneWaySide !== undefined

const keyDisplayLabel = (keyDefId: string): string => {
    const def = findItemDef(keyDefId)
    return def === undefined ? keyDefId : itemDisplayName(def)
}

const doorPrompt = (
    e: InteractableEntity,
    cfg: DoorLockConfig,
    openKey: 'interact.prompt.door_open' | 'interact.prompt.gate_open',
    closeKey: 'interact.prompt.door_close' | 'interact.prompt.gate_close',
    info?: PromptContext,
): string | undefined => {
    const opened = e.progress > 0.5 || e.target > 0.5
    if (opened) return isLockOpenDoor(cfg) ? undefined : translate(closeKey)
    if (cfg.oneWaySide !== undefined && info?.actorSide !== undefined && info.actorSide !== cfg.oneWaySide) {
        return translate('interact.prompt.door_one_way_blocked')
    }
    if (cfg.requiredKeyId !== undefined && cfg.requiredKeyId !== '' && !e.unlocked) {
        const keyLabel = keyDisplayLabel(cfg.requiredKeyId)
        if (info?.hasKey?.(cfg.requiredKeyId) === true) return translate({key: 'interact.prompt.door_unlock', args: [keyLabel]})
        return translate({key: 'interact.prompt.door_locked', args: [keyLabel]})
    }
    return translate(openKey)
}

const tryInteractDoor = (e: InteractableEntity, cfg: DoorLockConfig, ctx: InteractableRuntimeContext): void => {
    const opened = e.target > 0.5
    if (opened) {
        /* 单向门或锁定常开门：开启后无法再关闭 */
        if (isLockOpenDoor(cfg)) return
        e.target = 0
        return
    }
    if (cfg.oneWaySide !== undefined && ctx.actorSide !== undefined && ctx.actorSide !== cfg.oneWaySide) {
        ctx.hooks.onBlocked?.(e, 'wrong_side')
        return
    }
    if (cfg.requiredKeyId !== undefined && cfg.requiredKeyId !== '' && !e.unlocked) {
        if (ctx.hooks.hasKey !== undefined && !ctx.hooks.hasKey(cfg.requiredKeyId)) {
            ctx.hooks.onBlocked?.(e, 'locked_key', cfg.requiredKeyId)
            return
        }
        if (cfg.consumeKey === true) ctx.hooks.consumeKey?.(cfg.requiredKeyId)
        e.unlocked = true
        ctx.hooks.onUnlock?.(e, cfg.requiredKeyId)
    }
    e.unlocked = true
    e.target = 1
}

const approach = (current: number, target: number, step: number): number => {
    if (current < target) return Math.min(current + step, target)
    if (current > target) return Math.max(current - step, target)
    return current
}

const animNode = (e: InteractableEntity, name: string): Object3D | undefined => e.group.getObjectByName(name)

/* ── 存档点 ── */
const savePointBehavior: InteractableBehavior = {
    interactable: true,
    prompt: (e) => e.config.kind === 'save_point' && e.on ? translate('interact.prompt.save_point_lit') : translate('interact.prompt.save_point_light'),
    interact: (e, ctx) => {
        e.on = true
        ctx.hooks.onSavePoint?.(e)
    },
    update: (dt, e) => {
        /* 已点燃的篝火缓慢旋转 / 呼吸 */
        const flame = animNode(e, 'flame')
        if (flame !== undefined) {
            flame.rotation.y += dt * 1.2
            flame.scale.setScalar(e.on ? 1 : 0)
        }
        const glow = animNode(e, 'glow')
        if (glow !== undefined) glow.scale.setScalar(e.on ? 1 : 0)
    },
}

/* ── 传送点 ── */
const teleportBehavior: InteractableBehavior = {
    interactable: true,
    prompt: () => translate('interact.prompt.teleport'),
    interact: (e, ctx) => {
        e.on = true
        ctx.hooks.onTeleport?.(e)
    },
    update: (_dt, e) => {
        const ring = animNode(e, 'ring')
        if (ring !== undefined) ring.visible = e.on
    },
}

/* ── 开关 ── */
const switchBehavior: InteractableBehavior = {
    interactable: true,
    prompt: (e) => e.on ? translate('interact.prompt.switch_off') : translate('interact.prompt.switch_on'),
    interact: (e, ctx) => {
        if (e.config.kind !== 'switch') return
        e.on = !e.on
        if (e.on && e.config.mode === 'momentary') e.momentaryTimer = SWITCH_MOMENTARY_HOLD
        if (e.config.channel !== '') ctx.setSignal(e.config.channel, e.on)
    },
    update: (dt, e, ctx) => {
        if (e.config.kind !== 'switch' || e.config.mode !== 'momentary' || e.momentaryTimer <= 0) {
            const lever = animNode(e, 'lever')
            if (lever !== undefined) lever.rotation.x = -Math.PI / 4 * (e.on ? 1 : 0)
            return
        }
        e.momentaryTimer -= dt
        const lever = animNode(e, 'lever')
        if (lever !== undefined) lever.rotation.x = -Math.PI / 4
        if (e.momentaryTimer <= 0) {
            e.on = false
            if (e.config.kind === 'switch' && e.config.channel !== '') ctx.setSignal(e.config.channel, false)
        }
    },
}

/** 门 / 闸门 / 升降梯共用：按目标进度推进，并同步视觉与运动学碰撞体 */
const moveTowardTarget = (
    dt: number,
    e: InteractableEntity,
    speed: number,
    applyVisual: (progress: number) => void,
    applyBody?: (progress: number) => void,
): void => {
    e.progress = approach(e.progress, e.target, speed * dt)
    applyVisual(e.progress)
    applyBody?.(e.progress)
}

const setCollidersEnabled = (e: InteractableEntity, enabled: boolean): void => {
    for (const collider of e.colliders) collider.setEnabled(enabled)
}

/* ── 推门 ── */
const pushDoorBehavior: InteractableBehavior = {
    interactable: true,
    prompt: (e, info) => (e.config.kind === 'push_door_single' || e.config.kind === 'push_door_double')
        ? doorPrompt(e, e.config, 'interact.prompt.door_open', 'interact.prompt.door_close', info)
        : undefined,
    interact: (e, ctx) => {
        if (e.config.kind !== 'push_door_single' && e.config.kind !== 'push_door_double') return
        tryInteractDoor(e, e.config, ctx)
    },
    onSignal: (e, on) => {
        if ((e.config.kind === 'push_door_single' || e.config.kind === 'push_door_double') && !on && isLockOpenDoor(e.config) && e.target > 0.5) {
            return
        }
        if (on) e.unlocked = true
        e.target = on ? 1 : 0
    },
    update: (dt, e) => {
        moveTowardTarget(dt, e, DOOR_OPEN_SPEED, (p) => {
            if (e.config.kind === 'push_door_single') {
                const door = animNode(e, 'door')
                if (door !== undefined) door.rotation.y = -p * Math.PI / 2
            } else {
                const left = animNode(e, 'doorLeft')
                const right = animNode(e, 'doorRight')
                if (left !== undefined) left.rotation.y = -p * Math.PI / 2
                if (right !== undefined) right.rotation.y = p * Math.PI / 2
            }
        })
        /* 完全打开后禁用碰撞体，避免挡住通路 */
        setCollidersEnabled(e, e.progress < 0.98)
    },
}

/* ── 升降闸门 ── */
const gateBehavior: InteractableBehavior = {
    interactable: true,
    prompt: (e, info) => e.config.kind === 'gate'
        ? doorPrompt(e, e.config, 'interact.prompt.gate_open', 'interact.prompt.gate_close', info)
        : undefined,
    interact: (e, ctx) => {
        if (e.config.kind !== 'gate') return
        tryInteractDoor(e, e.config, ctx)
    },
    onSignal: (e, on) => {
        if (e.config.kind === 'gate' && !on && isLockOpenDoor(e.config) && e.target > 0.5) return
        if (on) e.unlocked = true
        e.target = on ? 1 : 0
    },
    update: (dt, e) => {
        if (e.config.kind !== 'gate') return
        const travel = e.config.travel
        const speed = e.config.speed > 0 ? e.config.speed : GATE_DEFAULT_SPEED
        moveTowardTarget(dt, e, speed / Math.max(travel, 0.001), (p) => {
            const node = animNode(e, 'gate')
            if (node !== undefined) node.position.y = p * travel
        }, (p) => {
            /* 瞬移平台（而非 setNextKinematicTranslation）：运动学体在多物理子步下会把整帧位移压到首个子步，
             * 顶到乘客产生 ~cm 级冲量 → 上升抖动；瞬移不产生运动学速度，携带完全交给 movingSupports 速度注册表 */
            e.body.setTranslation({x: e.base.x, y: e.base.y + p * travel, z: e.base.z}, true)
        })
        /* 上升（开启）后不挡路；下落过程与关闭时挡路 */
        setCollidersEnabled(e, e.progress < 0.9)
    },
}

/* ── 箱子 ── */
const chestBehavior: InteractableBehavior = {
    interactable: true,
    prompt: () => translate('interact.prompt.chest_open'),
    interact: (e, ctx) => {
        ctx.hooks.onOpenChest?.(e)
    },
    update: (dt, e) => {
        const lid = animNode(e, 'lid')
        if (lid !== undefined) {
            e.progress = approach(e.progress, e.target, dt * DOOR_OPEN_SPEED)
            lid.rotation.x = -e.progress * Math.PI / 3
        }
    },
}

/* ── 升降梯 ── */
const elevatorBehavior: InteractableBehavior = {
    interactable: true,
    prompt: (e) => {
        if (e.config.kind !== 'elevator') return undefined
        if (e.paused) return translate('interact.prompt.elevator_run')
        if (Math.abs(e.progress - e.target) > 1e-4) return translate('interact.prompt.elevator_stop')
        return e.progress > 0.5 ? translate('interact.prompt.elevator_down') : translate('interact.prompt.elevator_up')
    },
    /* F 语义：运行中 → 就地停止；已暂停 → 继续；停在端点 → 反向并运行 */
    interact: (e) => {
        if (e.config.kind !== 'elevator') return
        const moving = !e.paused && Math.abs(e.progress - e.target) > 1e-4
        if (moving) {
            e.paused = true
            return
        }
        if (e.paused) {
            e.paused = false
            return
        }
        e.target = e.target > 0.5 ? 0 : 1
        e.paused = false
    },
    onSignal: (e, on) => {
        e.target = on ? 1 : 0
        e.paused = false
    },
    update: (dt, e) => {
        if (e.config.kind !== 'elevator') return
        if (e.paused) return
        const travel = e.config.travel
        const speed = e.config.speed > 0 ? e.config.speed : 1
        moveTowardTarget(dt, e, speed / Math.max(travel, 0.001), (p) => {
            const platform = animNode(e, 'platform')
            if (platform !== undefined) platform.position.y = p * travel
        }, (p) => {
            e.body.setTranslation({x: e.base.x, y: e.base.y + p * travel, z: e.base.z}, true)
        })
    },
}

/* ── 可破坏道具 ── */
const breakableBehavior: InteractableBehavior = {
    interactable: false,
    prompt: () => undefined,
    update: (_dt, e) => {
        /* 受击闪烁衰减：group.scale 略缩 */
        const k = Math.max(e.health / Math.max((e.config.kind === 'breakable' ? e.config.health : 1), 1), 0)
        e.group.scale.setScalar(0.9 + 0.1 * k)
    },
    onAttacked: (e, source, _damageType, amount, ctx) => {
        if (e.config.kind !== 'breakable' || e.dead) return false
        if (!e.config.breakableBy.includes(source)) return false
        e.health -= amount
        if (e.health <= 0) {
            e.health = 0
            e.dead = true
            ctx.hooks.onBreak?.(e)
            ctx.despawn(e.id)
        }
        return true
    },
}

/* ── 梯子（支持踢落捷径与上下攀爬） ── */
const ladderBehavior: InteractableBehavior = {
    interactable: true,
    prompt: (e, info) => {
        if (e.config.kind !== 'ladder') return undefined
        const end = info?.ladderEnd ?? 'bottom'
        if (!e.on) {
            return end === 'top' ? translate('interact.prompt.ladder_kick_down') : undefined
        }
        if (end === 'middle') return translate('interact.prompt.ladder_grab')
        return end === 'top' ? translate('interact.prompt.ladder_climb_down') : translate('interact.prompt.ladder_climb_up')
    },
    interact: (e, ctx) => {
        if (e.config.kind !== 'ladder') return
        const end = ctx.ladderEnd ?? (e.on ? 'bottom' : 'top')
        if (!e.on) {
            if (end === 'top') {
                e.on = true
                e.target = 1
            }
            return
        }
        ctx.hooks.onUseLadder?.(e, end === 'top' ? 'down' : 'up', end)
    },
    onSignal: (e, on) => {
        if (e.config.kind !== 'ladder') return
        if (on) {
            e.on = true
            e.target = 1
        }
    },
    update: (dt, e) => {
        if (e.config.kind !== 'ladder') return
        e.target = e.on ? 1 : 0
        e.progress = approach(e.progress, e.target, LADDER_DEPLOY_SPEED * dt)
        const rungs = animNode(e, 'rungs')
        if (rungs !== undefined) rungs.scale.y = Math.max(0.08, e.progress)
        /* 梯子为贴墙攀爬件，不阻挡角色靠墙进入梯口 */
        setCollidersEnabled(e, false)
    },
}

/* ── 梯子攀爬参数构造：主游玩链路与展示模式共用，消除几何公式重复 ── */
export const buildLadderClimbState = (e: InteractableEntity, clearance?: number): LadderClimbState | undefined => {
    if (e.config.kind !== 'ladder') return undefined
    const yaw = e.group.rotation.y
    /* 梯子局部 +Z 指向梯前空间（角色面向 -Z 贴梯攀爬，到达顶部向前 -Z 跨上平台） */
    const frontX = Math.sin(yaw)
    const frontZ = Math.cos(yaw)
    const ladderHalfDepth = Math.max(LADDER_MIN_HALF_DEPTH, e.config.size[2] * 0.5)
    const climbOffset = ladderHalfDepth + (clearance ?? LADDER_DEFAULT_CLEARANCE)
    const climbX = e.base.x + frontX * climbOffset
    const climbZ = e.base.z + frontZ * climbOffset
    const bottomY = e.base.y
    const topY = e.base.y + e.config.climbHeight
    return {
        x: climbX,
        z: climbZ,
        bottomY,
        topY,
        facingYaw: Math.atan2(-frontX, -frontZ),
        exitTopX: e.base.x - frontX * LADDER_EXIT_TOP_OFFSET,
        exitTopZ: e.base.z - frontZ * LADDER_EXIT_TOP_OFFSET,
        exitBottomX: e.base.x + frontX * (climbOffset + LADDER_EXIT_BOTTOM_EXTRA),
        exitBottomZ: e.base.z + frontZ * (climbOffset + LADDER_EXIT_BOTTOM_EXTRA),
        sprinting: false,
        rungSpacing: ladderLayoutOf(e.config.climbHeight).spacing,
        phase: 'mounting',
        entryEnd: 'bottom',
        exitEnd: 'top',
        transitionStartX: 0,
        transitionStartY: 0,
        transitionStartZ: 0,
        transitionEndX: climbX,
        transitionEndY: bottomY,
        transitionEndZ: climbZ,
        verticalSpeed: 0,
        centerOffsetY: 0,
    }
}

/* ── 翻滚破坏：由 world 侧在玩家翻滚无敌窗口内投递 ── */
export const rollBreakDamage = (): number => ROLL_BREAK_DAMAGE

export const BEHAVIORS: Record<InteractableConfig['kind'], InteractableBehavior> = {
    save_point: savePointBehavior,
    teleport: teleportBehavior,
    switch: switchBehavior,
    push_door_single: pushDoorBehavior,
    push_door_double: pushDoorBehavior,
    gate: gateBehavior,
    chest: chestBehavior,
    elevator: elevatorBehavior,
    breakable: breakableBehavior,
    ladder: ladderBehavior,
}
