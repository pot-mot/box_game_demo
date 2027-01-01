import {Vector3, type PerspectiveCamera} from 'three'
import {MOVE_STEP} from '../constants.ts'
import type {InputAction} from '../../input/types.ts'
import {FREE_FLIGHT_ACCEL_DURATION, FREE_FLIGHT_BOOST_MULTIPLIER, FREE_FLIGHT_MAX_SPEED_MULTIPLIER} from './constants.ts'

const _forward = new Vector3()
const _right = new Vector3()

/** 自由飞行相机运动最小接口，避免直接依赖完整 InputRegistry */
interface FreeFlightInput {
    isActionActive(action: InputAction): boolean
}

/** 切换加速键只改变目标速度，从当前速度连续趋近。停止移动由调用方重置为基础速度。 */
export const advanceFreeFlightSpeed = (speed: number, boost: boolean, dt: number): number => {
    const maximum = FREE_FLIGHT_MAX_SPEED_MULTIPLIER * FREE_FLIGHT_BOOST_MULTIPLIER
    const target = boost ? maximum : FREE_FLIGHT_MAX_SPEED_MULTIPLIER
    const delta = Math.max(0, dt) / FREE_FLIGHT_ACCEL_DURATION
    return speed > target
        ? Math.max(target, speed - (maximum - 1) * delta)
        : Math.min(target, speed + (target - 1) * delta)
}

/**
 * 自由飞行相机每帧移动：根据按键更新 `camera.position`（第一人称，直接挪相机）。
 * 调用方传入包含加速键效果的当前速度倍率。
 * 玩家主控在无目标（无玩家）时作为兜底使用；返回本帧是否存在移动输入。
 */
export const applyFreeFlightMovement = (
    camera: PerspectiveCamera,
    input: FreeFlightInput,
    speedMultiplier = 1,
): boolean => {
    const fwd = input.isActionActive('move_forward')
    const bwd = input.isActionActive('move_backward')
    const left = input.isActionActive('move_left')
    const right = input.isActionActive('move_right')
    const up = input.isActionActive('move_up')
    const down = input.isActionActive('move_down')
    if (fwd === bwd && left === right && up === down) return false

    camera.getWorldDirection(_forward)
    _forward.y = 0
    _forward.normalize()
    _right.crossVectors(_forward, camera.up).normalize()

    const step = MOVE_STEP * speedMultiplier

    if (fwd) camera.position.addScaledVector(_forward, step)
    if (bwd) camera.position.addScaledVector(_forward, -step)
    if (left) camera.position.addScaledVector(_right, -step)
    if (right) camera.position.addScaledVector(_right, step)
    if (up) camera.position.addScaledVector(camera.up, step)
    if (down) camera.position.addScaledVector(camera.up, -step)
    return true
}
