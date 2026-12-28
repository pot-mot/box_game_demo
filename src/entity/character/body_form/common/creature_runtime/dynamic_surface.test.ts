import {BufferAttribute, BufferGeometry, Vector3} from 'three'
import {expect, it} from 'vitest'
import {createSurfaceUpdate} from './dynamic_surface.ts'

it('连续变形与标准索引法线一致，退化面不产生残留，包围球覆盖全部顶点', () => {
    const g = new BufferGeometry()
    const p = new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3)
    g.setAttribute('position', p)
    g.setIndex([0, 1, 2, 1, 3, 2])
    const update = createSurfaceUpdate(g, p)
    const normal = g.getAttribute('normal')
    for (const z of [2, 0, -3]) {
        p.setXYZ(3, 1, 0, z)
        update()
        const reference = g.clone()
        reference.computeVertexNormals()
        expect(g.getAttribute('normal')).toBe(normal)
        for (let i = 0; i < p.count; i++) {
            const expected = new Vector3().fromBufferAttribute(reference.getAttribute('normal'), i)
            expect(new Vector3().fromBufferAttribute(normal, i).distanceTo(expected)).toBeLessThan(1e-6)
            expect(g.boundingSphere!.containsPoint(new Vector3().fromBufferAttribute(p, i))).toBe(true)
        }
    }
})
