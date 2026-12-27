import {describe, expect, it} from 'vitest'
import {PerspectiveCamera, Vector3} from 'three'
import {FRAMING} from './constants.ts'
import {createFraming, framingDistance} from './framing.ts'

describe('第三人称构图', () => {
    const camera = new PerspectiveCamera(60, 1)
    const center = new Vector3()

    it('默认俯角下头脚透视投影符合探索占比', () => {
        const pitch = Math.PI / 6
        const distance = framingDistance(2, 60, FRAMING.exploration, pitch)
        camera.position.set(0, distance * Math.sin(pitch), distance * Math.cos(pitch))
        camera.lookAt(center)
        camera.updateMatrixWorld()
        const top = new Vector3(0, 1, 0).project(camera)
        const bottom = new Vector3(0, -1, 0).project(camera)
        expect((top.y - bottom.y) / 2).toBeCloseTo(FRAMING.exploration)
    })

    it('死区边缘不转，越界有限拉远，极端距离才转动', () => {
        const framing = createFraming()
        const half = 6 * Math.tan(Math.PI / 6)
        const aim = new Vector3(half * 0.599, half * 0.399, 0)
        const update = () => framing.frame(camera, center, aim, 0, 0, 6, 1 / 60)
        expect(update()).toEqual({yaw: 0, pitch: 0, distance: 6})
        aim.x = half * 0.7
        expect(update().distance).toBeCloseTo(7)
        aim.x = 10
        expect(update().yaw).toBeLessThan(0)
        expect(update().distance).toBe(9)
        aim.set(0, 8, 0)
        expect(update().pitch).toBeLessThan(0)
    })

    it('偏轴构图按屏幕死区判断，目标越过与玩家重合的下边界时不靠拉远修正', () => {
        const shifted = new PerspectiveCamera(60, 1)
        shifted.setViewOffset(1, 1, 0.1, -0.2, 1, 1)
        const framing = createFraming()
        const distance = 6
        const half = distance * Math.tan(Math.PI / 6)
        const update = (x: number, y: number) => framing.frame(shifted, center,
            new Vector3(x * half, y * half, 0), 0, 0, distance, 1 / 60)
        expect(update(0.7, 0.7)).toEqual({yaw: 0, pitch: 0, distance})
        expect(update(-0.5, 0).distance).toBeGreaterThan(distance)
        const below = update(0, -0.05)
        expect(below.distance).toBe(distance)
        expect(below.pitch).toBeGreaterThan(0)
    })

    it('目标穿过镜头后方时回转，玩家仍是轨道中心', () => {
        const orbit = createFraming().frame(camera, center, new Vector3(0, 0, 10), 0, 0, 4, 1 / 60)
        expect(Math.abs(orbit.yaw)).toBeGreaterThan(0)
        expect(orbit.distance).toBe(6)
    })

    it('斜跑固定世界方向，手动转镜取消且不会在 0.2 秒后自行重启', () => {
        const framing = createFraming()
        let yaw = 0
        for (let i = 0; i < 100; i++) {
            expect(framing.steer(1, 1, yaw, i / 60)).toBeCloseTo(-Math.PI / 4)
            yaw = framing.frame(camera, center, undefined, yaw, 0, 6, 1 / 60).yaw
        }
        expect(yaw).toBeCloseTo(-Math.PI / 4)
        framing.manual(2)
        expect(framing.steer(1, -1, yaw, 2.1)).toBeUndefined()
        expect(framing.steer(1, -1, yaw, 3)).toBeUndefined()
        expect(framing.steer(0, 1, yaw, 4)).toBeUndefined()
        expect(framing.steer(-1, 1, yaw, 5)).toBeUndefined()
    })

    it('战斗构图平滑过渡，滚轮优先，离战后恢复探索占比', () => {
        const framing = createFraming()
        expect(framingDistance(2, 90, framing.advance(0, false))).toBeCloseTo(1 / FRAMING.exploration)
        expect(framing.advance(FRAMING.transition / 2, true)).toBeCloseTo((FRAMING.exploration + FRAMING.combat) / 2)
        expect(framing.advance(FRAMING.transition / 2, true)).toBeCloseTo(FRAMING.combat)
        framing.zoom(0.01)
        expect(framing.advance(5, true)).toBe(FRAMING.max)
        expect(framing.advance(FRAMING.transition, false)).toBeCloseTo(FRAMING.exploration)
        framing.zoom(100)
        expect(framing.advance(0, false)).toBe(FRAMING.min)
    })

    it('普通跳跃保持高度，长距离坠落与传送会追随', () => {
        const framing = createFraming()
        const pivot = new Vector3()
        framing.follow(pivot, new Vector3(0.1, 1.25, 0), 2, true, 1 / 60)
        expect(pivot.y).toBe(0)
        expect(pivot.x).toBeGreaterThan(0)
        expect(pivot.x).toBeLessThan(0.1)
        framing.follow(pivot, new Vector3(0, -4, 0), 2, true, 1 / 60)
        expect(pivot.y).toBeLessThan(0)
        framing.follow(pivot, new Vector3(0, -20, 0), 2, true, 1 / 60)
        expect(pivot.y).toBe(-20)
    })
})
