import {describe, expect, it} from 'vitest'
import {createVoxelCanvas} from './canvas.ts'
import {buildAndVerifyWalkConnection, verifySlopeEdges} from './navigation.ts'

describe('复合体素坡道', () => {
    it.each(['+x', '-x', '+z', '-z'] as const)('%s 方向整段预留净空，两端可双向通行', dir => {
        const canvas = createVoxelCanvas(32, 24, 32)
        const slope = canvas.placeSlopeRamp('ramp', 5, 2, 5, 4, dir, 'wood', 'wood', 3, 6)
        if (slope === undefined) throw new Error('坡道放置失败')
        const alongX = slope.axis === 'x'
        const endX = alongX ? 17 : 11
        const endZ = alongX ? 11 : 17
        expect(slope.origin).toEqual(dir.startsWith('-') ? [endX, 2, endZ] : [5, 2, 5])
        expect(canvas.isSlopeOccupied(endX - 1, 6, endZ - 1)).toBe(true)
        expect(canvas.isSlopeOccupied(endX, 6, endZ)).toBe(false)
        const edges = verifySlopeEdges(canvas, slope)
        expect(edges).toHaveLength(12)
        expect(edges).toContainEqual(expect.objectContaining({from: slope.lowStand, to: slope.highStand}))
        expect(edges).toContainEqual(expect.objectContaining({to: slope.lowStand, from: slope.highStand}))
    })

    it('横向受限时保留坡长并收窄坡面', () => {
        const canvas = createVoxelCanvas(32, 24, 5)
        const result = buildAndVerifyWalkConnection(canvas, 'path', [4, 2, 2], [20, 6, 2], 'wood', false, 3, 6)
        expect(result.path).toBeDefined()
        expect(canvas.slopes[0]).toMatchObject({size: 4, width: 3, runRatio: 3})
    })

    it.each([1, 2, 3] as const)('按跨度回退到可容纳的 1:%i 坡道', ratio => {
        const canvas = createVoxelCanvas(32, 24, 32)
        const result = buildAndVerifyWalkConnection(canvas, 'path', [4, 2, 8], [8 + 4 * ratio, 6, 8], 'wood')
        expect(result.path).toBeDefined()
        expect(canvas.slopes.map(slope => slope.runRatio)).toEqual([ratio])
    })
})
