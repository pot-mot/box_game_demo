import {expect, it, vi} from 'vitest'
import {PerspectiveCamera, Vector3} from 'three'
import {createInputRegistry} from '../../input/registry.ts'
import {MOUSE_ACTIONS_BY_MODE} from '../../input/types.ts'
import {bindCameraTouch} from './camera_touch.ts'
import {createCameraControl} from './camera_control.ts'
import {createPlayerControl} from './player_control.ts'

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
