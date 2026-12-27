import {expect, it} from 'vitest'
import {createFixedStepClock} from './fixed_step.ts'
import {FIXED_TIME_STEP, MAX_SUB_STEPS} from './constants.ts'

it('60Hz 帧间隔在 16.6 / 16.7ms 抖动时不产生 1↔2 步跳变导致的仿真超速', () => {
    const clock = createFixedStepClock()
    let simSeconds = 0
    let realSeconds = 0
    let totalSteps = 0
    for (let i = 0; i < 600; i++) {
        const delta = i % 2 === 0 ? 0.0166 : 0.0167
        const {steps, alpha} = clock.advance(delta)
        realSeconds += delta
        /* 实际推进的仿真时间只由物理步数决定；alpha 仅是渲染插值余量 */
        simSeconds += steps * FIXED_TIME_STEP
        totalSteps += steps
        expect(steps).toBeLessThanOrEqual(MAX_SUB_STEPS)
        expect(alpha).toBeGreaterThanOrEqual(0)
        expect(alpha).toBeLessThan(1)
    }
    /* 仿真时间必须跟随真实时间（误差 < 一个物理步）；旧的 ceil 方案会跑成约 1.5 倍速 */
    expect(Math.abs(simSeconds - realSeconds)).toBeLessThan(FIXED_TIME_STEP)
    expect(totalSteps).toBeLessThanOrEqual(Math.ceil(realSeconds / FIXED_TIME_STEP) + MAX_SUB_STEPS)
})
