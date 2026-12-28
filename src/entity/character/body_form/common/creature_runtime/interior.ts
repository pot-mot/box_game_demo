import {Box3, type BufferGeometry, type Mesh, Plane, Vector3} from 'three'
import type {CreaturePartSpec} from './model.ts'

// 不可变部件表共享裁剪结果。每个角色仍拥有独立的几何与索引缓冲。
const cache = new WeakMap<readonly CreaturePartSpec[], Map<CreaturePartSpec, number[]>>()

const describe = ([spec, mesh]: [CreaturePartSpec, Mesh]) => {
    mesh.updateMatrix()
    const position = mesh.geometry.getAttribute('position')
    const vertices = Array.from({length: position.count}, (_, i) =>
        new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrix))
    const bounds = new Box3().setFromPoints(vertices)
    const indices = mesh.geometry.index!.array
    const planes: Plane[] = []
    // 放样可能弯曲或开口，只允许封闭的基础几何充当遮挡体。
    if (spec.shape.kind !== 'sweep') {
        for (let i = 0; i < indices.length; i += 3) {
            const plane = new Plane().setFromCoplanarPoints(
                vertices[indices[i]], vertices[indices[i + 1]], vertices[indices[i + 2]])
            if (plane.normal.lengthSq() > 0.9) planes.push(plane)
        }
        if (planes.some(p => vertices.some(v => p.distanceToPoint(v) > 1e-5))) planes.length = 0
    }
    return {spec, vertices, indices, planes, bounds}
}

/** 同一骨骼下三个顶点都严格在同一凸体内部，才可保证整面在任意动作下都不可见。 */
export const trimInterior = (
    specs: readonly CreaturePartSpec[], rigid: Map<CreaturePartSpec, Mesh>,
    track: (geometry: BufferGeometry) => void,
): void => {
    let cuts = cache.get(specs)
    if (!cuts) {
        cuts = new Map()
        const parts = Array.from(rigid, describe)
        for (const part of parts) {
            const others = parts.filter(b => b !== part && b.spec.jointId === part.spec.jointId
                && b.planes.length && b.bounds.intersectsBox(part.bounds))
            if (!others.length) continue
            const {indices, vertices} = part
            const keep: number[] = []
            for (let i = 0; i < indices.length; i += 3) {
                const a = indices[i], b = indices[i + 1], c = indices[i + 2]
                if (!others.some(o => o.planes.every(p => p.distanceToPoint(vertices[a]) < -1e-5
                    && p.distanceToPoint(vertices[b]) < -1e-5 && p.distanceToPoint(vertices[c]) < -1e-5))) {
                    keep.push(a, b, c)
                }
            }
            if (keep.length < indices.length) cuts.set(part.spec, keep)
        }
        cache.set(specs, cuts)
    }
    for (const [spec, keep] of cuts) {
        const mesh = rigid.get(spec)
        if (!mesh) continue
        // 同尺寸的部件可能共享几何，但各自的遮挡关系不同。
        const geometry = mesh.geometry.clone()
        track(geometry)
        mesh.geometry = geometry
        geometry.clearGroups()
        geometry.setIndex(keep)
    }
}
