import {BoxGeometry, Mesh} from 'three'
import {expect, it} from 'vitest'
import {trimInterior} from './interior.ts'
import type {CreaturePartSpec} from './model.ts'

it('只裁同关节完全内藏的面，保留共用源几何、跨界面和其他关节', () => {
    const box = (jointId: string, size: number): CreaturePartSpec => ({
        jointId, material: 'hide', shape: {kind: 'box', w: size, h: size, d: size},
    })
    const specs = [box('root', 4), box('root', 1), box('root', 1), box('other', 1)]
    const source = new BoxGeometry()
    const count = source.index!.count
    for (let i = 0; i < 2; i++) {
        const meshes = specs.map((_, j) => new Mesh(j ? source : new BoxGeometry(4, 4, 4)))
        meshes[1].position.x = 2
        meshes[2].position.x = 3
        trimInterior(specs, new Map(specs.map((s, j) => [s, meshes[j]])), () => {})
        const clipped = meshes[1].geometry
        expect(clipped.index!.count).toBeLessThan(count)
        expect(clipped.index!.count).toBeGreaterThan(0)
        expect(meshes[2].geometry.index!.count).toBe(count)
        expect(meshes[3].geometry.index!.count).toBe(count)
        expect(source.index!.count).toBe(count)
    }
})
