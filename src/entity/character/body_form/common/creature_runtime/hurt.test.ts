import {Matrix4, Vector3} from 'three'
import {expect, it} from 'vitest'
import {worldizeHurtBlock} from '../../../../../character/hurt_blocks.ts'
import {segmentHurt} from './hurt.ts'

it('骨段受击柱在关节旋转、平移和统一缩放后仍以两端关节为轴端点', () => {
    const transform = new Matrix4().makeRotationX(0.7).scale(new Vector3(1.7, 1.7, 1.7)).setPosition(1, 2, 3)
    const start = [0.2, 0.1, -0.3] as const
    for (const end of [[-1, -2, 1], [1, 2, -1], [0.2, 0.1, 1]] as const) {
        const block = worldizeHurtBlock(segmentHurt('limb', 'joint', end, 0.08, start), transform.elements)
        const axis = new Vector3().copy(block.axes[1])
        for (const [point, sign] of [[start, -1], [end, 1]] as const) {
            const actual = new Vector3().copy(block.center).addScaledVector(axis, sign * block.halfHeight)
            expect(actual.distanceTo(new Vector3(...point).applyMatrix4(transform))).toBeLessThan(1e-6)
        }
    }
})
