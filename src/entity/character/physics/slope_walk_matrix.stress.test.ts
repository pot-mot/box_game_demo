import {beforeAll, describe, expect, it} from 'vitest'
import {createHarnessWorld, initRapier, makeSlope, makeWall, removeDefaultGround, makeChar, tick, DT, initGS} from './harness.ts'

const FRAMES = 3600
const WARMUP = 60
const WALKABLE = [10, 20, 30, 40, 50, 60, 70, 80, 85]

beforeAll(async () => { await initRapier() })

describe('斜坡长时间接触与移动稳定性', () => {
    for (const dx of [1, -1, 0]) {
        it.each(WALKABLE)(`方向 ${dx}，坡度 %i° 连续移动或静止`, deg => {
            const hw = createHarnessWorld()
            const slope = Math.tan(deg * Math.PI / 180)
            makeSlope(hw, slope, 140, 6)
            const x = dx > 0 ? 20 : 820
            const entity = makeChar(hw, 1, x, slope * x + 0.51, -50)
            let gs = initGS()
            let previous = entity.body.translation()
            let stuck = 0
            let falling = 0
            let maxDelta = 0
            let verticalFlips = 0
            let sign = 0
            for (let i = 0; i < FRAMES; i++) {
                gs = tick(hw, entity, gs, dx, 0)
                if (entity.stateMachine.currentState === 'falling') falling++
                const pos = entity.body.translation()
                const dy = pos.y - previous.y
                if (Math.abs(pos.x - previous.x) < 0.001) stuck++
                if (dx < 0 && i >= WARMUP) {
                    maxDelta = Math.max(maxDelta, Math.hypot(pos.x - previous.x, dy, pos.z - previous.z))
                    // 过滤网格接触产生的微小抖动，记录实际刚体竖直位移的反向次数。
                    if (Math.abs(dy) > 0.02) {
                        if (sign !== 0 && sign !== Math.sign(dy)) verticalFlips++
                        sign = Math.sign(dy)
                    }
                }
                previous = pos
            }
            expect(falling).toBe(0)
            expect(entity.stateMachine.currentState).toBe(dx === 0 ? 'idle' : 'walking')
            if (dx > 0) {
                const expected = FRAMES * DT * entity.state.config.speed * Math.cos(deg * Math.PI / 180)
                expect(previous.x - x).toBeGreaterThan(expected * 0.6)
                expect(stuck).toBeLessThan(FRAMES * 0.01)
            } else if (dx < 0) {
                expect(maxDelta).toBeLessThan(0.15)
                expect(verticalFlips).toBeLessThan(2)
            }
        })
    }

    for (const dx of [-1, 0]) {
        it.each([90, 100])(`方向 ${dx}，%i° 墙面不提供支撑`, deg => {
            const hw = createHarnessWorld()
            removeDefaultGround(hw)
            makeWall(hw, deg)
            const entity = makeChar(hw, 1, 0, deg === 90 ? 3 : 1, deg === 90 ? 0.1 : 0.5)
            let gs = initGS()
            let falling = 0
            for (let i = 0; i < FRAMES; i++) {
                gs = tick(hw, entity, gs, dx, 0)
                if (entity.stateMachine.currentState === 'falling') falling++
            }
            expect(falling).toBeGreaterThan(FRAMES * 0.9)
            expect(entity.stateMachine.currentState).toBe('falling')
        })
    }
})
