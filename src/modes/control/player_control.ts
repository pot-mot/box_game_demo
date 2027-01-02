import {ref} from 'vue'
import {createPlayerTouch, type PlayerTouchInput} from './player_touch.ts'
import {bindCameraTouch} from './camera_touch.ts'
import {createOrbitGuard} from './orbit_collision.ts'
import {createFraming, createPlayerView, framingDistance} from './framing.ts'
import {Vector3, type PerspectiveCamera} from 'three'
import {getInputRegistry} from '../../input/registry.ts'
import type {InputAction} from '../../input/types.ts'
import {mountVue} from '../../ui/mount.ts'
import {ORBIT_SENSITIVITY} from '../constants.ts'
import CameraTouch from './CameraTouch.vue'
import {advanceFreeFlightSpeed, applyFreeFlightMovement, createFreeFlightTouch} from './free_flight.ts'
import {
    CAMERA_ORBIT_FOCUS_DISTANCE,
    CAMERA_ORBIT_FOCUS_LERP,
    PLAYER_CAMERA_COLLISION_MAX_RECOVER_SPEED,
    PLAYER_CAMERA_COLLISION_PULL_IN_FACTOR,
    PLAYER_CAMERA_COLLISION_RECOVER_DELAY,
    PLAYER_CAMERA_COLLISION_RECOVER_FACTOR,
    PLAYER_CAMERA_DEFAULT_DISTANCE,
    PLAYER_CAMERA_DEFAULT_PITCH,
    PLAYER_CAMERA_DEFAULT_YAW,
    PLAYER_CAMERA_MAX_DISTANCE,
    PLAYER_CAMERA_MIN_DISTANCE,
    PLAYER_CAMERA_RETURN_MAX_TIME,
    PLAYER_CAMERA_ROTATE_BLOCK_EPS,
    PLAYER_CAMERA_ROTATE_SEARCH_STEPS,
    PLAYER_CAMERA_WALL_PUSH_SHRINK_PER_PX,
    PLAYER_CAMERA_WALL_PUSH_THRESHOLD,
    PLAYER_CAMERA_WHEEL_SENSITIVITY,
    PLAYER_CAMERA_ZOOM_SMOOTH_FACTOR,
    PLAYER_CLICK_DRAG_THRESHOLD,
    PLAYER_FLY_DOUBLE_TAP_WINDOW,
    PLAYER_ROLL_SPRINT_HOLD_THRESHOLD,
} from './constants.ts'
import {CAMERA_COLLISION_MIN_DISTANCE} from '../../physics/constants.ts'
import type {CameraDistanceResolver} from '../../physics/camera_collision.ts'
import type {FocusController} from './camera_control.ts'

/** 鼠标攻击回调：轻击（左键）/ 重击（右键）均携带按住时长供蓄力守卫区分点按 / 长按 */
export interface MouseAttackCallbacks {
    /** 左键按下：可蓄力攻击（远程弓/投掷、近战重击）进入蓄力（按住期间冻结并累积力度） */
    onLightAttackStart?: () => void
    /** 轻击（左键松开且未拖拽），参数 = 按住时长（秒） */
    onLightAttack: (holdSeconds: number) => void
    /** 左键按下后拖拽旋转视角（或失焦）：取消蓄力，不触发攻击 */
    onLightAttackCancel?: () => void
    /** 右键按下：可蓄力的重击（近战重击）进入蓄力 */
    onHeavyAttackStart?: () => void
    /** 重击（右键松开），参数 = 按住时长（秒） */
    onHeavyAttack: (holdSeconds: number) => void
    /** 右键蓄力被取消（失焦等）：不触发攻击 */
    onHeavyAttackCancel?: () => void
}

/** 镜头锁定回调：中键切换目标、逐帧提供瞄准点、手动旋转视角时解除 */
export interface CameraLockTarget {
    readonly onToggle: () => void
    readonly getAimPoint: () => Vector3 | undefined
    readonly onOrbit: () => void
}

export interface PlayerControlOptions {
    /** 相机跟随目标（玩家身体中心等）；返回 undefined 时退化为自由飞行 */
    readonly getTarget: () => Vector3 | undefined
    /**
     * 移动输出：dx/dz 为相机水平基准方向上的合成输入，roll 为本次翻滚边沿，swimLift 为游泳竖直意图（-1..1），
     * sprint 为长按翻滚键的跑步保持，fly 为双击跳跃键切换飞行的边沿，flyLift 为飞行升降意图（-1..1）。
     */
    readonly move: (dx: number, dz: number, jump: boolean, forwardX: number, forwardZ: number, roll: boolean, swimLift: number, sprint: boolean, fly: boolean, flyLift: number) => void
    /** 持握模式切换（默认 Ctrl）回调；缺省不处理 */
    readonly cycleAttackModule?: () => void
    /** 攻击回调（含蓄力）；缺省 = 无战斗 */
    readonly combat?: MouseAttackCallbacks
    /** 镜头锁定回调；缺省 = 无锁定 */
    readonly lock?: CameraLockTarget
    /** 可重绑的指针动作集合（让位给「修饰键+鼠标」绑定动作） */
    readonly pointerActions: readonly InputAction[]
    readonly getHeight?: () => number
    readonly isAirborne?: () => boolean
    readonly isEngaged?: () => boolean
    readonly initialYaw?: number
    readonly initialPitch?: number
    readonly initialDistance?: number
    /** 释放所有窗口级监听（缺省不释放，随模式生命周期存续） */
    readonly signal?: AbortSignal
    /** 可选的第三人称镜头障碍距离解析器（缺省不做物理避障） */
    readonly resolveCameraDistance?: CameraDistanceResolver
    /** 沿环绕轨迹可移动的距离，不参与镜头拉近和恢复。 */
    readonly resolveOrbitTravel?: CameraDistanceResolver
}

/**
 * 玩家主控控制器：统一「相对相机的移动 + 翻滚 + 跳跃 + 第三人称环绕相机」。
 * 相机围绕玩家平滑跟随、左键拖拽旋转、滚轮缩放；可选攻击 / 锁定 / 聚焦。**不提供右键平移**。
 *
 * - `move()`：读取 WASD / 跳跃 / 翻滚（`roll` 动作）/ 持握切换并写入角色，应在角色状态机更新前调用；
 * - `update(dt)`：相机跟随 / 环绕 / 锁定 / 聚焦，应在角色同步后调用。
 */
export interface PlayerControl extends FocusController {
    readonly touch: PlayerTouchInput
    shiftOrigin: (dx: number, dz: number) => void
    /** 返回当前偏航角（供外部计算移动 / 朝向基准） */
    readonly getYaw: () => number
    /** 读取移动输入并写入角色（每帧、角色状态机更新前调用） */
    move: () => void
    /** 更新相机（每帧、角色同步后调用） */
    update: (dt: number) => void
}

export const createPlayerControl = (
    camera: PerspectiveCamera,
    element: HTMLElement,
    options: PlayerControlOptions,
): PlayerControl => {
    const input = getInputRegistry()
    const move = options.move
    const combat = options.combat
    const touch = createPlayerTouch(combat)
    const freeFlightTouch = createFreeFlightTouch()
    const freeFlightVisible = ref(false)
    const freeFlightTouchHandle = mountVue(CameraTouch, {touch: freeFlightTouch, visible: freeFlightVisible})
    const lock = options.lock
    const pointerActions = options.pointerActions
    const signal = options.signal
    signal?.addEventListener('abort', () => {
        freeFlightTouch.reset()
        freeFlightTouchHandle.unmount()
    }, {once: true})

    let yaw = options.initialYaw ?? PLAYER_CAMERA_DEFAULT_YAW
    let pitch = options.initialPitch ?? PLAYER_CAMERA_DEFAULT_PITCH
    let distance = options.initialDistance ?? PLAYER_CAMERA_DEFAULT_DISTANCE
    /** 渲染距离：逐帧平滑逼近逻辑距离（`distance`），消除滚轮跳变 */
    let renderDistance = distance
    /** 避障距离：旋转撞墙时拦截不缩放，角色退入障碍时即时硬夹紧，离开遮挡防抖后限速平滑恢复 */
    let collisionDistance = distance
    let collisionWasActive = false
    let collisionRecoverDelay = 0
    /** 撞墙后继续水平拖拽的累计像素与方向（用于有意识地缓慢缩近以在窄廊转身） */
    let wallPushAccum = 0
    let wallPushSign = 0

    const isOrientationClear = (testYaw: number, testPitch: number, checkDist: number): boolean => {
        const resolve = options.resolveCameraDistance
        if (resolve === undefined || checkDist <= 0) return true
        const dx = Math.sin(testYaw) * Math.cos(testPitch)
        const dy = Math.sin(testPitch)
        const dz = Math.cos(testYaw) * Math.cos(testPitch)
        return resolve(followTarget.x, followTarget.y, followTarget.z, dx, dy, dz, checkDist) >= checkDist - PLAYER_CAMERA_ROTATE_BLOCK_EPS
    }

    const findClosestClearAngle = (from: number, to: number, isClear: (angle: number) => boolean): number => {
        let lo = from
        let hi = to
        for (let i = 0; i < PLAYER_CAMERA_ROTATE_SEARCH_STEPS; i++) {
            const mid = (lo + hi) * 0.5
            if (isClear(mid)) lo = mid
            else hi = mid
        }
        return lo
    }

    /** 正在按住「旋转视角」绑定的鼠标按键（undefined = 未按下） */
    let orbitButton: number | undefined
    /** 旋转键按下后累计移动距离（像素），用于区分 click / drag */
    let dragDist = 0
    /** 攻击键按下时刻（performance.now()，undefined = 未按下），松开时算按住时长 */
    let leftDownAt: number | undefined
    let rightDownAt: number | undefined
    /** 触发轻击 / 重击的鼠标按键（攻击可重绑，松开时需比对同一按键） */
    let lightButton: number | undefined
    let heavyButton: number | undefined

    const framing = createFraming()
    const view = createPlayerView(camera)
    signal?.addEventListener('abort', view.reset, {once: true})
    const followTarget = new Vector3()
    let hasFollowTarget = false
    const guard = options.resolveOrbitTravel && createOrbitGuard(options.resolveOrbitTravel)
    const limitYaw = (next: number): number => guard && hasFollowTarget && focusPoint === null
        ? guard(followTarget, collisionDistance, yaw, pitch, 'yaw', next) : next
    const limitPitch = (nextYaw: number, next: number): number => guard && hasFollowTarget && focusPoint === null
        ? guard(followTarget, collisionDistance, nextYaw, pitch, 'pitch', next) : next
    let locked = false
    /** 聚焦目标（展示模式点击聚焦交互物 / 建筑等）；null = 未聚焦 */
    let focusPoint: Vector3 | null = null
    let focusDistance = CAMERA_ORBIT_FOCUS_DISTANCE
    /** 进入聚焦前的观察距离（取消聚焦后回归） */
    let savedDistance = distance
    /** 上一次跳跃键按下的时刻（performance.now()，用于双击切换飞行） */
    let lastJumpTapAt: number | undefined
    /** 翻滚键按下的时刻（undefined = 未按住）；达到阈值后本次按住转为跑步 */
    let rollHeldSince: number | undefined
    /** 本次按住翻滚键是否已转为跑步（转跑步后松开不再触发翻滚） */
    let sprintLatched = false
    let rollPressedInAir = false
    /** 取消聚焦后是否正在回归快照距离 */
    let returning = false
    let returnDistance = distance
    let freeFlightSpeed = 1
    /** 回归过渡已用时长：玩家持续移动时用时间上限保证过渡结束 */
    let returnTimer = 0

    const focusTo = (position: Vector3 | null, targetDistance?: number): void => {
        if (position === null) {
            if (focusPoint === null) return
            focusPoint = null
            returnDistance = savedDistance
            returning = true
            returnTimer = 0
            return
        }
        /* 首次进入聚焦时快照当前观察距离（连续切换聚焦目标不覆盖快照） */
        if (focusPoint === null) savedDistance = distance
        focusPoint = position.clone()
        focusDistance = targetDistance ?? CAMERA_ORBIT_FOCUS_DISTANCE
        returning = false
        returnTimer = 0
    }
    const isFocused = (): boolean => focusPoint !== null

    element.addEventListener('mousedown', (e: MouseEvent) => {
        if (lock !== undefined
            && input.matchesMouseButton('lock_target', e.button)
            && !input.isMouseButtonOverridden(e.button, pointerActions, 'lock_target')) {
            /* 阻止中键自动滚动 */
            e.preventDefault()
            lock.onToggle()
        }
        if (input.matchesMouseButton('mouse_orbit', e.button)
            && !input.isMouseButtonOverridden(e.button, pointerActions, 'mouse_orbit')) {
            orbitButton = e.button
            dragDist = 0
            element.focus()
        }
        if (combat !== undefined && input.matchesMouseButton('attack_light', e.button)
            && !input.isMouseButtonOverridden(e.button, pointerActions, 'attack_light')) {
            lightButton = e.button
            leftDownAt = performance.now()
            /* 轻击键按下即开始蓄力（可蓄力远程武器；非蓄力武器为空操作）。拖拽会取消。 */
            combat.onLightAttackStart?.()
        }
        if (combat !== undefined && input.matchesMouseButton('attack_heavy', e.button)
            && !input.isMouseButtonOverridden(e.button, pointerActions, 'attack_heavy')) {
            e.preventDefault()
            heavyButton = e.button
            rightDownAt = performance.now()
            /* 重击键按下即开始重击蓄力（近战重击；非蓄力武器为空操作）。失焦会取消。 */
            combat.onHeavyAttackStart?.()
        }
    }, {signal})
    element.addEventListener('contextmenu', (e: Event) => {
        /* 仅阻止浏览器右键菜单：不清空攻击键计时、不取消蓄力——
         * 部分平台 contextmenu 先于 mouseup 触发，若在此取消会中断右键重击 / 左键远程蓄力 */
        e.preventDefault()
    }, {signal})
    window.addEventListener('blur', () => {
        lastJumpTapAt = undefined
        rollHeldSince = undefined
        sprintLatched = false
        orbitButton = undefined
        leftDownAt = undefined
        rightDownAt = undefined
        lightButton = undefined
        heavyButton = undefined
        freeFlightSpeed = 1
        freeFlightTouch.reset()
        wallPushAccum = 0
        wallPushSign = 0
        combat?.onLightAttackCancel?.()
        combat?.onHeavyAttackCancel?.()
    }, {signal})
    window.addEventListener('mouseup', (e: MouseEvent) => {
        /* 本次拖拽是否达到点击阈值之外的位移（拖拽视角不触攻击） */
        // 交互物聚焦等操作可在画布上消费本次点击，仍需在此结束蓄力。
        const cancel = e.defaultPrevented || (e.button === orbitButton && dragDist >= PLAYER_CLICK_DRAG_THRESHOLD)
        if (e.button === orbitButton) {
            orbitButton = undefined
            wallPushAccum = 0
            wallPushSign = 0
        }
        if (e.button === lightButton && combat !== undefined) {
            if (!cancel && leftDownAt !== undefined) {
                combat.onLightAttack((performance.now() - leftDownAt) / 1000)
            } else {
                combat.onLightAttackCancel?.()
            }
            leftDownAt = undefined
            lightButton = undefined
        }
        if (e.button === heavyButton && combat !== undefined) {
            if (!cancel && rightDownAt !== undefined) {
                combat.onHeavyAttack((performance.now() - rightDownAt) / 1000)
            } else {
                combat.onHeavyAttackCancel?.()
            }
            rightDownAt = undefined
            heavyButton = undefined
        }
    }, {signal})
    const rotateBy = (mx: number, my: number) => {
        if (mx !== 0 || my !== 0) framing.manual(performance.now() / 1000)
        const desiredYaw = limitYaw(yaw - mx * ORBIT_SENSITIVITY)
        const requestedPitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, pitch - my * ORBIT_SENSITIVITY))
        if (focusPoint === null && hasFollowTarget && options.resolveCameraDistance !== undefined) {
            let checkDist = Math.min(renderDistance, collisionDistance)
            if (desiredYaw !== yaw) {
                if (isOrientationClear(desiredYaw, pitch, checkDist)) {
                    yaw = desiredYaw
                    wallPushAccum = 0
                    wallPushSign = 0
                } else {
                    const flushYaw = findClosestClearAngle(yaw, desiredYaw, a => isOrientationClear(a, pitch, checkDist))
                    if (flushYaw !== yaw) yaw = flushYaw
                    const sign = Math.sign(mx)
                    if (sign !== 0) {
                        if (sign !== wallPushSign) {
                            wallPushAccum = 0
                            wallPushSign = sign
                        }
                        const prevOver = Math.max(0, wallPushAccum - PLAYER_CAMERA_WALL_PUSH_THRESHOLD)
                        wallPushAccum += Math.abs(mx)
                        const nextOver = Math.max(0, wallPushAccum - PLAYER_CAMERA_WALL_PUSH_THRESHOLD)
                        const pushPx = nextOver - prevOver
                        if (pushPx > 0 && checkDist > CAMERA_COLLISION_MIN_DISTANCE) {
                            const shrunkDist = Math.max(CAMERA_COLLISION_MIN_DISTANCE, checkDist - pushPx * PLAYER_CAMERA_WALL_PUSH_SHRINK_PER_PX)
                            const pushedYaw = isOrientationClear(desiredYaw, pitch, shrunkDist)
                                ? desiredYaw
                                : findClosestClearAngle(yaw, desiredYaw, a => isOrientationClear(a, pitch, shrunkDist))
                            if (Math.abs(pushedYaw - desiredYaw) < Math.abs(yaw - desiredYaw)) {
                                collisionDistance = shrunkDist
                                collisionRecoverDelay = 0
                                checkDist = shrunkDist
                                yaw = pushedYaw
                            }
                        }
                    }
                }
            }
            const desiredPitch = limitPitch(yaw, requestedPitch)
            if (desiredPitch !== pitch) {
                if (isOrientationClear(yaw, desiredPitch, checkDist)) {
                    pitch = desiredPitch
                } else {
                    pitch = findClosestClearAngle(pitch, desiredPitch, p => isOrientationClear(yaw, p, checkDist))
                }
            }
        } else {
            yaw = desiredYaw
            pitch = limitPitch(yaw, requestedPitch)
            wallPushAccum = 0
            wallPushSign = 0
        }
    }
    const zoomBy = (ratio: number) => {
        returning = false
        if (options.getHeight && focusPoint === null) {
            framing.zoom(ratio)
            return
        }
        distance = Math.max(PLAYER_CAMERA_MIN_DISTANCE, Math.min(PLAYER_CAMERA_MAX_DISTANCE, distance * ratio))
    }
    bindCameraTouch(element, {
        orbit: (dx, dy) => {
            lock?.onOrbit()
            rotateBy(dx, dy)
        },
        zoom: ratio => { if (options.getTarget()) zoomBy(ratio) },
    }, signal)
    window.addEventListener('mousemove', (e: MouseEvent) => {
        if (orbitButton === undefined) return
        const mx = e.movementX
        const my = e.movementY
        dragDist += Math.hypot(mx, my)
        /* 达到点击阈值才算真实拖拽才解除锁定（与 click/drag 判定一致），避免攻击点击时的指针抖动误解除 */
        if (dragDist >= PLAYER_CLICK_DRAG_THRESHOLD) lock?.onOrbit()
        rotateBy(mx, my)
    }, {signal})
    element.addEventListener('wheel', (e: WheelEvent) => {
        if (!options.getTarget()) return
        e.preventDefault()
        zoomBy(Math.exp(e.deltaY * PLAYER_CAMERA_WHEEL_SENSITIVITY))
    }, {signal})

    /* 关闭面板动作（默认 Escape，支持改绑）解除聚焦：恢复跟随玩家 */
    const offCloseFocus = input.onActionDown('close_panel', () => {
        if (focusPoint !== null) focusTo(null)
    })
    signal?.addEventListener('abort', offCloseFocus, {once: true})

    const readMove = (): void => {
        /* 以相机偏航角为移动基准（水平前向 = -sin/-cos，右向 = cos/-sin） */
        const fwdX = -Math.sin(yaw)
        const fwdZ = -Math.cos(yaw)
        const rightX = Math.cos(yaw)
        const rightZ = -Math.sin(yaw)
        const forward = touch.forward + Number(input.isActionActive('move_forward')) - Number(input.isActionActive('move_backward'))
        const side = touch.right + Number(input.isActionActive('move_right')) - Number(input.isActionActive('move_left'))
        let dx = forward * fwdX + side * rightX
        let dz = forward * fwdZ + side * rightZ
        /* 游泳与飞行共用可改绑的升降键，镜头俯仰只影响取景。 */
        const lift = Math.sign(touch.lift + Number(input.isActionActive('move_up')) - Number(input.isActionActive('move_down')))
        const now = performance.now()
        if (options.getHeight && !locked && focusPoint === null) {
            const direction = framing.steer(forward, side, yaw, now / 1000)
            if (direction !== undefined) {
                const length = Math.hypot(dx, dz)
                dx = -Math.sin(direction) * length
                dz = -Math.cos(direction) * length
            }
        }
        /* 双击跳跃键切换飞行：两次按下间隔在窗口内即触发一次切换边沿 */
        let fly = false
        let tap = touch.takeJump() ?? (input.wasActionPressed('jump') ? now : undefined)
        const jump = tap !== undefined
        while (tap !== undefined) {
            if (lastJumpTapAt !== undefined && (tap - lastJumpTapAt) / 1000 <= PLAYER_FLY_DOUBLE_TAP_WINDOW) {
                fly = true
                lastJumpTapAt = undefined
            } else {
                lastJumpTapAt = tap
            }
            tap = touch.takeJump()
        }
        /* 空中按下立即登记落地卸力，松开不重复翻滚。地面短按松开 = 翻滚；按住超过阈值 = 跑步，且本次按住不再翻滚 */
        const rollHeld = input.isActionActive('roll')
        let roll = false
        let sprint = false
        if (rollHeld) {
            if (rollHeldSince === undefined) {
                rollPressedInAir = options.isAirborne?.() === true && input.wasActionPressed('roll')
                roll = rollPressedInAir
                rollHeldSince = now
                sprintLatched = false
            }
            if (!sprintLatched && (now - rollHeldSince) / 1000 >= PLAYER_ROLL_SPRINT_HOLD_THRESHOLD) {
                sprintLatched = true
            }
            sprint = sprintLatched
        } else if (rollHeldSince !== undefined) {
            roll = !sprintLatched && !rollPressedInAir
            rollHeldSince = undefined
            sprintLatched = false
        } else if (input.wasActionPressed('roll')) {
            /* 极短点击可能在同一渲染帧内完成按下 / 松开，按翻滚边沿兜底 */
            roll = true
        }
        move(
            dx,
            dz,
            jump,
            fwdX,
            fwdZ,
            touch.take('roll') || roll,
            lift,
            sprint || touch.sprint,
            fly,
            lift,
        )

        /* 持握模式切换（默认 Ctrl）：isActionActive 走最长组合遮蔽，
         * Ctrl+S / Ctrl+O 按下时该动作被更长组合覆盖，不会误触发切换 */
        if (touch.take('cycle_attack_module') ||
            (input.wasActionPressed('cycle_attack_module') && input.isActionActive('cycle_attack_module'))) {
            options.cycleAttackModule?.()
        }
    }

    const update = (dt: number): void => {
        /* 「锁定目标」支持键盘改绑：鼠标绑定在 mousedown 中经 matchesMouseButton 处理，键盘走动作边沿 */
        if (touch.take('lock_target') || input.wasActionPressed('lock_target')) lock?.onToggle()
        const target = options.getTarget()
        if (target === undefined) {
            view.reset()
            hasFollowTarget = false
            locked = false
            freeFlightVisible.value = true
            /* 无玩家：退化为自由飞行（与纯摄像机一致，持续移动平滑加速至 4×） */
            camera.rotation.order = 'YXZ'
            camera.rotation.set(pitch, yaw, 0)
            const speed = advanceFreeFlightSpeed(freeFlightSpeed, input.isActionActive('boost') || freeFlightTouch.boost, dt)
            freeFlightSpeed = applyFreeFlightMovement(camera, input, speed, freeFlightTouch) ? speed : 1
            return
        }
        if (freeFlightVisible.value) {
            freeFlightVisible.value = false
            freeFlightTouch.reset()
        }
        freeFlightSpeed = 1

        const focusK = 1 - Math.exp(-CAMERA_ORBIT_FOCUS_LERP * dt)
        view.update(focusPoint !== null, hasFollowTarget ? focusK : 1)
        const height = options.getHeight?.()
        const ratio = framing.advance(dt, options.isEngaged?.() === true)
        if (!hasFollowTarget) {
            if (height) renderDistance = distance = framingDistance(height, camera.getEffectiveFOV(), ratio, PLAYER_CAMERA_DEFAULT_PITCH)
            followTarget.copy(target)
            hasFollowTarget = true
        }
        if (focusPoint !== null) {
            /* 聚焦：平滑移向聚焦点并调整距离（展示模式点击聚焦） */
            followTarget.lerp(focusPoint, focusK)
            distance += (focusDistance - distance) * focusK
        } else {
            if (returning) {
                followTarget.lerp(target, focusK)
            } else if (height) {
                framing.follow(followTarget, target, height, options.isAirborne?.() === true, dt)
                distance = framingDistance(height, camera.getEffectiveFOV(), ratio, PLAYER_CAMERA_DEFAULT_PITCH)
            } else {
                followTarget.copy(target)
            }
            const aimPoint = lock?.getAimPoint()
            locked = aimPoint !== undefined
            if (height && aimPoint && !returning) {
                framing.constrainFollow(camera, followTarget, target, yaw, pitch, Math.min(distance, renderDistance))
            }
            const orbit = framing.frame(camera, followTarget, aimPoint, yaw, pitch, distance, dt)
            yaw = limitYaw(orbit.yaw)
            pitch = limitPitch(yaw, orbit.pitch)
            if (height) distance = orbit.distance
            /* 取消聚焦后观察距离平滑回归进入聚焦前的距离 */
            if (returning) {
                returnTimer += dt
                distance += (returnDistance - distance) * focusK
                const settled = Math.abs(distance - returnDistance) < 0.01
                    && followTarget.distanceToSquared(target) < 1e-6
                /* 玩家持续移动时 followTarget 始终落后于目标，位置条件永远不满足；
                 * 用时间上限兜底（1.5s 指数收敛后残余位移为亚毫米级） */
                if (settled || returnTimer >= PLAYER_CAMERA_RETURN_MAX_TIME) {
                    returning = false
                    returnTimer = 0
                    followTarget.copy(target)
                    distance = returnDistance
                }
            }
        }

        /* 渲染距离平滑逼近逻辑距离：滚轮 / 聚焦 / 回归改变距离时避免单帧跳变 */
        renderDistance += (distance - renderDistance) * (1 - Math.exp(-PLAYER_CAMERA_ZOOM_SMOOTH_FACTOR * dt))

        const dirX = Math.sin(yaw) * Math.cos(pitch)
        const dirY = Math.sin(pitch)
        const dirZ = Math.cos(yaw) * Math.cos(pitch)
        let actualDistance = renderDistance
        if (focusPoint === null && options.resolveCameraDistance !== undefined) {
            const rawSafeDist = options.resolveCameraDistance(
                followTarget.x, followTarget.y, followTarget.z,
                dirX, dirY, dirZ,
                renderDistance,
            )
            /* 始终保留最小距角色距离（0.9m）：避免窄缝/门框/矮顶/死角等任何场景下镜头钻进角色模型 */
            const minSafeDist = Math.min(renderDistance, CAMERA_COLLISION_MIN_DISTANCE)
            const safeDist = Math.max(minSafeDist, rawSafeDist)
            if (!collisionWasActive) {
                /* 首次激活直接对齐安全距离，避免出生帧卡在墙内 */
                collisionDistance = safeDist
                collisionWasActive = true
                collisionRecoverDelay = 0
            } else if (safeDist <= collisionDistance) {
                /* 拉近采用高速平滑而非单帧硬跳，消除擦过细柱/门框/箱子角时的瞬移抽搐 */
                const pullK = dt > 0 ? 1 - Math.exp(-PLAYER_CAMERA_COLLISION_PULL_IN_FACTOR * dt) : 1
                collisionDistance += (safeDist - collisionDistance) * pullK
                collisionRecoverDelay = 0
            } else {
                collisionRecoverDelay += Math.max(0, dt)
                if (collisionRecoverDelay >= PLAYER_CAMERA_COLLISION_RECOVER_DELAY && dt > 0) {
                    const expStep = (safeDist - collisionDistance) * (1 - Math.exp(-PLAYER_CAMERA_COLLISION_RECOVER_FACTOR * dt))
                    const maxStep = PLAYER_CAMERA_COLLISION_MAX_RECOVER_SPEED * dt
                    collisionDistance = Math.min(safeDist, collisionDistance + Math.min(expStep, maxStep))
                }
            }
            actualDistance = collisionDistance
        } else {
            collisionWasActive = false
            collisionRecoverDelay = 0
            collisionDistance = renderDistance
        }
        camera.position.set(
            followTarget.x + actualDistance * dirX,
            followTarget.y + actualDistance * dirY,
            followTarget.z + actualDistance * dirZ,
        )
        camera.lookAt(followTarget)
    }

    const shiftOrigin = (dx: number, dz: number): void => {
        followTarget.x += dx
        followTarget.z += dz
        if (focusPoint) {
            focusPoint.x += dx
            focusPoint.z += dz
        }
    }
    return {touch, focusTo, isFocused, getYaw: () => yaw, move: readMove, update, shiftOrigin}
}
