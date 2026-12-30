import {expect, it} from 'vitest'
import {lowArcPitch} from './trajectory.ts'

it.each([[3, -1], [7, 0], [6, 1]])('低抛落点匹配距离 %i、高差 %i', (distance, height) => {
    const speed = 10, gravity = 8
    const pitch = lowArcPitch(speed, gravity, distance, height, 4)
    const t = distance / (speed * Math.cos(pitch))
    expect(speed * Math.sin(pitch) * t - gravity * t * t / 2).toBeCloseTo(height, 6)
    expect(pitch).toBeLessThan(Math.PI / 4)
})

it('超程时取最远落点，并受弹丸寿命约束', () => {
    expect(lowArcPitch(10, 10, 100, 0, 4)).toBeCloseTo(Math.PI / 4)
    const pitch = lowArcPitch(10, 10, 100, 0, 1)
    const t = 2 * Math.sin(pitch)
    expect(t).toBeLessThan(1)
    expect(t).toBeGreaterThan(0.97)
})
