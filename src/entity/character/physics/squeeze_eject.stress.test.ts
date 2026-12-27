import {beforeAll, describe, it, expect} from 'vitest'
import {initRapier, createHarnessWorld, makeChar, makeDynamicBox, makeSlope, tickMulti, hDist, initGS, type CharFrameState} from './harness.ts'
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

describe('坡面挤压 — 水平位移收敛至最小间距', () => {
    const MIN_DIST = 0.25
    const SLOPE_ANGLES = [10, 45, 85] as const

    for (const deg of SLOPE_ANGLES) {
        it(`两个角色在 ${deg}° 坡上重叠后仅移动到不重叠距离`, () => {
            const hw = createHarnessWorld()
            const slope = Math.tan((deg * Math.PI) / 180)
            makeSlope(hw, slope, 60, 2)

            const x = 60
            const y = slope * x + 0.51
            const a = makeChar(hw, 1, x, y, -20)
            /* b 放在 a 右侧略微重叠的位置 */
            const b = makeChar(hw, 2, x + 0.15, y, -20)

            const stA: CharFrameState = {gs: initGS(), entity: a}
            const stB: CharFrameState = {gs: initGS(), entity: b}

            /* 记录初始重叠和最终位移 */
            const initialOverlap = Math.max(0, MIN_DIST - hDist(a, b))

            /* 预热 0.5s 让角色落稳 */
            for (let i = 0; i < 30; i++) {
                tickMulti(hw, [stA, stB], [{dx: 0, dz: 0}, {dx: 0, dz: 0}])
            }

            const preSepX_A = a.body.translation().x
            const preSepX_B = b.body.translation().x

            /* 运行分离 */
            for (let i = 0; i < 30; i++) {
                tickMulti(hw, [stA, stB], [{dx: 0, dz: 0}, {dx: 0, dz: 0}])
            }

            /* 最终应分离 */
            expect(hDist(a, b)).toBeGreaterThanOrEqual(MIN_DIST)

            /* 水平位移应在合理范围内（重叠量 + 速度踢衰减余量） */
            const dispA = Math.abs(a.body.translation().x - preSepX_A)
            const dispB = Math.abs(b.body.translation().x - preSepX_B)
            /* 每边位移不应超过 3 × (overlap/2) + 缓冲（速度踢衰减导致的额外位移） */
            const maxDisp = initialOverlap * 0.5 * 3 + 0.5
            expect(dispA).toBeLessThanOrEqual(maxDisp)
            expect(dispB).toBeLessThanOrEqual(maxDisp)
        })
    }

    for (const deg of SLOPE_ANGLES) {
        it(`三个角色在 ${deg}° 坡上重叠全部被分离`, () => {
            const hw = createHarnessWorld()
            const slope = Math.tan((deg * Math.PI) / 180)
            makeSlope(hw, slope, 60, 2)

            const x = 60
            const y = slope * x + 0.51
            const a = makeChar(hw, 1, x, y, -20)
            const b = makeChar(hw, 2, x + 0.12, y, -20)
            const c = makeChar(hw, 3, x + 0.24, y, -20)

            const stA: CharFrameState = {gs: initGS(), entity: a}
            const stB: CharFrameState = {gs: initGS(), entity: b}
            const stC: CharFrameState = {gs: initGS(), entity: c}

            /* 预热 */
            for (let i = 0; i < 30; i++) {
                tickMulti(
                    hw,
                    [stA, stB, stC],
                    [
                        {dx: 0, dz: 0},
                        {dx: 0, dz: 0},
                        {dx: 0, dz: 0},
                    ],
                )
            }

            /* 运行分离 */
            for (let i = 0; i < 60; i++) {
                tickMulti(
                    hw,
                    [stA, stB, stC],
                    [
                        {dx: 0, dz: 0},
                        {dx: 0, dz: 0},
                        {dx: 0, dz: 0},
                    ],
                )
            }

            expect(hDist(a, b)).toBeGreaterThanOrEqual(MIN_DIST)
            expect(hDist(b, c)).toBeGreaterThanOrEqual(MIN_DIST)
            expect(hDist(a, c)).toBeGreaterThanOrEqual(MIN_DIST)
        })
    }
})

/* 质量 200 时 Rapier 求解后水平位移可达约 14.4，单独设置稳定性上界。 */
it.each([[10, 10], [50, 10], [200, 16]])('质量 %i 箱子高速撞击后角色位移与速度有界', (mass, maxX) => {
    const hw = createHarnessWorld()
    const ch = makeChar(hw, 1, 1, 0.5, 0)
    const box = makeDynamicBox(hw, -2, 0.5, 0, 1, 0.5, 1, mass)
    box.setLinvel({x: 15, y: 0, z: 0}, true)

    const st: CharFrameState = {gs: initGS(), entity: ch}

    for (let i = 0; i < 120; i++) {
        tickMulti(hw, [st], [{dx: 0, dz: 0}])
    }

    expect(ch.body.translation().y).toBeLessThanOrEqual(5)
    expect(Math.abs(ch.body.translation().x)).toBeLessThanOrEqual(maxX)
    expect(v3Length(ch.body.linvel())).toBeLessThanOrEqual(50)
})
