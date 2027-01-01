import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {PerspectiveCamera, Vector3} from 'three'
import {createInputRegistry} from '../../input/registry.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {MOVE_STEP} from '../constants.ts'
import {FREE_FLIGHT_ACCEL_DURATION, FREE_FLIGHT_MAX_SPEED_MULTIPLIER} from './constants.ts'
import {createCameraControl} from './camera_control.ts'

describe('纯摄像机：setOrientation / 缩放门控', () => {
    let events: AbortController

    beforeEach(() => {
        createInputRegistry()
        events = new AbortController()
    })

    afterEach(() => {
        events.abort()
    })

    const make = (): {camera: PerspectiveCamera; control: ReturnType<typeof createCameraControl>} => {
        const camera = new PerspectiveCamera()
        const control = createCameraControl(camera, document.createElement('canvas'), {
            pointerActions: MOUSE_ACTIONS_BY_MODE.edit,
            signal: events.signal,
        })
        control.update(0)
        return {camera, control}
    }

    it('自由镜头加速键只改变目标速度，起步和中途松按均不跳速', () => {
        const {control} = make()
        const step = (dt: number) => {
            const z = control.target.z
            control.update(dt)
            return z - control.target.z
        }
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'ShiftLeft'}))
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyW'}))
        expect(step(0)).toBeCloseTo(MOVE_STEP)
        const boosted = step(FREE_FLIGHT_ACCEL_DURATION)
        window.dispatchEvent(new KeyboardEvent('keyup', {code: 'ShiftLeft'}))
        expect(step(0)).toBeCloseTo(boosted)
        const normal = step(FREE_FLIGHT_ACCEL_DURATION)
        expect(normal).toBeLessThan(boosted)
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'ShiftLeft'}))
        expect(step(0)).toBeCloseTo(normal)
        expect(step(FREE_FLIGHT_ACCEL_DURATION / 2)).toBeGreaterThan(normal)
    })

    it('setOrientation 保持相机位置不动（第一人称）', () => {
        const {camera, control} = make()
        camera.position.set(1, 2, 3)
        control.setOrientation(Math.PI / 2, 0)
        expect(camera.position.x).toBeCloseTo(1)
        expect(camera.position.y).toBeCloseTo(2)
        expect(camera.position.z).toBeCloseTo(3)
    })

    it('setZoomEnabled(false) 时滚轮缩放失效', () => {
        const {camera, control} = make()
        const before = camera.position.distanceTo(control.target.clone())
        control.setZoomEnabled(false)
        control.zoomBy(200)
        control.update(0)
        expect(camera.position.distanceTo(control.target.clone())).toBeCloseTo(before)
    })

    it('zoomBy 在启用时改变观察距离（平滑收敛）', () => {
        const {camera, control} = make()
        const before = camera.position.distanceTo(control.target.clone())
        control.zoomBy(200)
        /* 渲染距离逐帧平滑逼近目标距离 */
        for (let i = 0; i < 120; i++) control.update(1 / 60)
        expect(camera.position.distanceTo(control.target.clone())).not.toBeCloseTo(before)
    })

    it('setFollow 跟随时 WASD 不移动目标', () => {
        const {control} = make()
        const follow = new Vector3(4, 1, 4)
        control.setFollow(follow)
        for (let i = 0; i < 120; i++) control.update(1 / 60)
        expect(control.target.distanceTo(follow)).toBeLessThan(0.1)
    })

    it('自由浏览持续移动时速度从 1× 平滑加速至 4× 封顶，松开后重置', () => {
        const {control} = make()
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyW'}))

        const startZ = control.target.z
        control.update(0)
        const firstStep = startZ - control.target.z
        expect(firstStep).toBeCloseTo(MOVE_STEP, 5)

        /* 持续按住达到加速时长后达到 4× 封顶 */
        control.update(FREE_FLIGHT_ACCEL_DURATION)
        const beforeCap = control.target.z
        control.update(FREE_FLIGHT_ACCEL_DURATION)
        const cappedStep = beforeCap - control.target.z
        expect(cappedStep).toBeCloseTo(MOVE_STEP * FREE_FLIGHT_MAX_SPEED_MULTIPLIER, 5)

        /* 松开后重置回 1× */
        window.dispatchEvent(new KeyboardEvent('keyup', {code: 'KeyW'}))
        control.update(1 / 60)
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyW'}))
        const resetZ = control.target.z
        control.update(0)
        expect(resetZ - control.target.z).toBeCloseTo(MOVE_STEP, 5)
    })
})
