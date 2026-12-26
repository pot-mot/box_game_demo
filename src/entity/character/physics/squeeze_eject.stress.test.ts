import {beforeAll, describe, it, expect} from 'vitest'
import {initRapier, createHarnessWorld, makeChar, makeDynamicBox, makeSlope, tickMulti, hDist, initGS} from './harness.ts'
import {v3Length} from '../../../physics/rapier_utils.ts'

beforeAll(async () => { await initRapier() })

describe('多角色重箱挤压', () => {
    it.each([
        {angle: 0, x: 0, minDistance: 0.25},
        {angle: 30, x: 60, minDistance: 0.05},
        {angle: 85, x: 15, minDistance: 0.02},
    ])('$angle° 坡面重箱推动三角色后仍能分离', ({angle, x, minDistance}) => {
        const hw = createHarnessWorld()
        const slope = Math.tan(angle * Math.PI / 180)
        const y = slope * x + 0.51
        if (angle > 0) makeSlope(hw, slope, 80, 2)
        const actors = [0, 1, 2].map(i => angle === 0
            ? makeChar(hw, i + 1, i * 0.5, 0.5, [0, 0.1, -0.1][i])
            : makeChar(hw, i + 1, x - i * 0.8, y, -20))
        if (angle === 0) {
            const box = makeDynamicBox(hw, -3, 0.5, 0, 1.5, 0.5, 1.5, 100)
            box.setLinvel({x: 20, y: 0, z: 0}, true)
        } else {
            makeDynamicBox(hw, x + 3, slope * (x + 3) + 1, -20, 0.8, 0.5, 0.8, 50)
        }
        const states = actors.map(entity => ({gs: initGS(), entity}))
        const idle = actors.map(() => ({dx: 0, dz: 0}))
        const frames = angle === 0 ? 120 : 150
        for (let i = 0; i < frames; i++) tickMulti(hw, states, idle)
        for (const [index, actor] of actors.entries()) {
            for (const other of actors.slice(index + 1)) expect(hDist(actor, other)).toBeGreaterThanOrEqual(minDistance)
            expect(v3Length(actor.body.linvel())).toBeLessThanOrEqual(50)
            if (angle === 0) expect(actor.body.translation().y).toBeLessThanOrEqual(5)
        }
    })

    it.each([5, 20, 50, 100, 300])('质量 %i 箱子高速撞击后角色高度与速度有界', mass => {
        const hw = createHarnessWorld()
        const entity = makeChar(hw, 1, 2, 0.5, 0)
        const box = makeDynamicBox(hw, -2, 0.5, 0, 1, 0.5, 1, mass)
        box.setLinvel({x: 25, y: 0, z: 0}, true)
        const states = [{gs: initGS(), entity}]
        const idle = [{dx: 0, dz: 0}]
        for (let i = 0; i < 90; i++) tickMulti(hw, states, idle)
        expect(entity.body.translation().y).toBeGreaterThanOrEqual(-0.5)
        expect(entity.body.translation().y).toBeLessThanOrEqual(8)
        expect(v3Length(entity.body.linvel())).toBeLessThanOrEqual(60)
    })
})
