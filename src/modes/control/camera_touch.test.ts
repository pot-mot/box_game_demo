import {nextTick} from 'vue'
import {expect, it, vi} from 'vitest'
import {PerspectiveCamera, Vector3} from 'three'
import {createInputRegistry} from '../../input/registry.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {bindCameraTouch} from './camera_touch.ts'
import {createCameraControl} from './camera_control.ts'
import {createPlayerControl} from './player_control.ts'
import {createFreeFlightTouch} from './free_flight.ts'

const touch = (canvas: HTMLElement, type: string, ...points: number[]) => {
    const event = new Event(type, {cancelable: true})
    Object.defineProperty(event, 'targetTouches', {value: points.map(clientX => ({clientX, clientY: 10}))})
    canvas.dispatchEvent(event)
    return event.defaultPrevented
}

it('触点增减时重设基准，双指中心平移与捏合独立于单指旋转', () => {
    const canvas = document.createElement('canvas')
    const abort = new AbortController()
    const orbit = vi.fn(), zoom = vi.fn(), pan = vi.fn()
    bindCameraTouch(canvas, {orbit, zoom, pan}, abort.signal)
    touch(canvas, 'touchstart', 20)
    expect(touch(canvas, 'touchstart', 20, 80)).toBe(true)
    touch(canvas, 'touchmove', 120, 0)
    expect(zoom).toHaveBeenCalledWith(0.5)
    expect(pan).toHaveBeenCalledWith(10, 0)
    touch(canvas, 'touchend', 120)
    expect(orbit).not.toHaveBeenCalled()
    touch(canvas, 'touchmove', 140)
    expect(orbit).toHaveBeenCalledWith(20, 0)
    abort.abort()
})

it.each(['play', 'edit'] as const)('%s 镜头保留轻触，拖动消费事件，取消与退出后不再转向', mode => {
    createInputRegistry()
    const canvas = document.createElement('canvas'), camera = new PerspectiveCamera()
    const abort = new AbortController()
    const options = {pointerActions: MOUSE_ACTIONS_BY_MODE[mode], signal: abort.signal}
    const control = mode === 'edit' ? createCameraControl(camera, canvas, options)
        : createPlayerControl(camera, canvas, {...options, getTarget: () => new Vector3(), move: vi.fn()})
    const initial = control.getYaw()
    expect(touch(canvas, 'touchstart', 10)).toBe(false)
    expect(touch(canvas, 'touchend')).toBe(false)
    expect(control.getYaw()).toBe(initial)
    touch(canvas, 'touchstart', 10)
    expect(touch(canvas, 'touchmove', 90)).toBe(true)
    const rotated = control.getYaw()
    expect(rotated).not.toBe(initial)
    touch(canvas, 'touchcancel')
    touch(canvas, 'touchmove', 200)
    expect(control.getYaw()).toBe(rotated)
    abort.abort()
    touch(canvas, 'touchstart', 40)
    touch(canvas, 'touchmove', 140)
    expect(control.getYaw()).toBe(rotated)
})

const pointerEvent = (type: string, init: PointerEventInit = {}) => {
    const event = new Event(type, {bubbles: true, cancelable: true})
    Object.assign(event, {button: 0, pointerId: 1, clientX: 0, clientY: 0, ...init})
    return event
}

const patchPointerCapture = (el: Element) => {
    const target = el as HTMLElement & {setPointerCapture?: (id: number) => void}
    if (typeof target.setPointerCapture !== 'function') target.setPointerCapture = vi.fn()
}

it('createFreeFlightTouch 带死区归一化摇杆方向并支持 reset 清空', () => {
    const touch = createFreeFlightTouch()
    touch.move(0.05, 0.05)
    expect(touch.right).toBe(0)
    expect(touch.forward).toBe(0)
    touch.move(0.6, -0.8)
    expect(touch.right).toBeCloseTo(0.6)
    expect(touch.forward).toBeCloseTo(0.8)
    touch.lift = 1
    touch.boost = true
    touch.reset()
    expect(touch).toMatchObject({right: 0, forward: 0, lift: 0, boost: false})
})

it('createCameraControl 挂载 CameraTouch，驱动移动并在聚焦/跟随/禁用时隐藏重置，abort 卸载', async () => {
    createInputRegistry()
    const canvas = document.createElement('canvas')
    const camera = new PerspectiveCamera()
    const abort = new AbortController()
    const control = createCameraControl(camera, canvas, {
        pointerActions: MOUSE_ACTIONS_BY_MODE.edit,
        signal: abort.signal,
    })
    await nextTick()
    const root = document.querySelector('.camera-touch') as HTMLElement | null
    expect(root).not.toBeNull()
    expect(root!.style.display).not.toBe('none')

    const upBtn = root!.querySelector('.camera-touch__up') as HTMLButtonElement
    const boostBtn = root!.querySelector('.camera-touch__boost') as HTMLButtonElement
    patchPointerCapture(upBtn)
    patchPointerCapture(boostBtn)
    const startY = control.target.y
    upBtn.dispatchEvent(pointerEvent('pointerdown', {pointerId: 1}))
    boostBtn.dispatchEvent(pointerEvent('pointerdown', {pointerId: 2}))
    control.update(0.1)
    expect(control.target.y).toBeGreaterThan(startY)

    control.focusTo(new Vector3(0, 2, 0))
    await nextTick()
    expect(root!.style.display).toBe('none')
    expect(upBtn.getAttribute('aria-pressed')).toBe('false')
    expect(boostBtn.getAttribute('aria-pressed')).toBe('false')

    control.focusTo(null)
    await nextTick()
    expect(root!.style.display).not.toBe('none')

    control.setFollow(new Vector3(0, 0, 0))
    await nextTick()
    expect(root!.style.display).toBe('none')

    control.setFollow(null)
    await nextTick()
    expect(root!.style.display).not.toBe('none')

    control.setEnabled(false)
    await nextTick()
    expect(root!.style.display).toBe('none')

    abort.abort()
    await nextTick()
    expect(document.querySelector('.camera-touch')).toBeNull()
})

it('createPlayerControl 无玩家兜底时显示 CameraTouch 并驱动自由飞行，恢复目标后隐藏重置', async () => {
    createInputRegistry()
    const canvas = document.createElement('canvas')
    const camera = new PerspectiveCamera()
    const abort = new AbortController()
    let target: Vector3 | undefined
    const control = createPlayerControl(camera, canvas, {
        pointerActions: MOUSE_ACTIONS_BY_MODE.play,
        getTarget: () => target,
        move: vi.fn(),
        signal: abort.signal,
    })
    await nextTick()
    const root = document.querySelector('.camera-touch') as HTMLElement | null
    expect(root).not.toBeNull()
    expect(root!.style.display).toBe('none')

    control.update(0.016)
    await nextTick()
    expect(root!.style.display).not.toBe('none')

    const upBtn = root!.querySelector('.camera-touch__up') as HTMLButtonElement
    patchPointerCapture(upBtn)
    const startY = camera.position.y
    upBtn.dispatchEvent(pointerEvent('pointerdown', {pointerId: 3}))
    control.update(0.1)
    expect(camera.position.y).toBeGreaterThan(startY)

    target = new Vector3(0, 1, 0)
    control.update(0.016)
    await nextTick()
    expect(root!.style.display).toBe('none')
    expect(upBtn.getAttribute('aria-pressed')).toBe('false')

    abort.abort()
    await nextTick()
    expect(document.querySelector('.camera-touch')).toBeNull()
})
