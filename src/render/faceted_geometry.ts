import {BufferGeometry, Float32BufferAttribute} from 'three'
import {FACET_CUT, FACET_PROFILES} from './constants.ts'

export type FacetProfile = keyof typeof FACET_PROFILES

/** 以八边截面放样。保留六个材质槽的面序，正面独占完整脸部 UV。 */
export const createFacetedGeometry = (
    width: number, height: number, depth: number, profile: FacetProfile, topScale = 1, bottomScale = 1,
): BufferGeometry => {
    const cut = profile === 'helmet' || profile === 'plate' || profile === 'gem' || profile === 'head' || profile === 'blade'
        ? FACET_CUT[profile] : FACET_CUT.organic
    const outline = [[-cut, 1], [cut, 1], [1, cut], [1, -cut], [cut, -1], [-cut, -1], [-1, -cut], [-1, cut]]
    const slots = [4, 0, 0, 0, 5, 1, 1, 1]
    const positions: number[] = []
    const uvs: number[] = []
    const groups: number[][] = [[], [], [], [], [], []]
    const sections = FACET_PROFILES[profile]
    const count = outline.length
    // 每条棱分开写顶点，让相邻面有独立法线和纹理坐标。
    const vertex = (row: number, corner: number, u?: number): number => {
        const [level, w, d, offset = 0] = sections[row]
        const [x, z] = outline[corner]
        const scale = bottomScale + (topScale - bottomScale) * level
        positions.push(width * x * w * scale / 2, height * (level - .5), depth * (offset + z * d * scale / 2))
        if (u === undefined) uvs.push(x * .5 + .5, z * .5 + .5)
        else uvs.push(u, level)
        return positions.length / 3 - 1
    }
    for (let i = 0; i < count; i++) {
        const next = (i + 1) % count
        for (let row = 0; row < sections.length; row++) {
            const a = vertex(row, i, 0)
            const b = vertex(row, next, 1)
            if (row > 0) groups[slots[i]].push(a - 2, b - 2, b, a - 2, b, a)
        }
    }
    const bottom = outline.map((_, i) => vertex(0, i))
    const top = outline.map((_, i) => vertex(sections.length - 1, i))
    for (let i = 1; i < count - 1; i++) {
        groups[2].push(top[0], top[i], top[i + 1])
        groups[3].push(bottom[0], bottom[i + 1], bottom[i])
    }
    const geometry = new BufferGeometry()
    const indices: number[] = []
    groups.forEach((group, slot) => {
        geometry.addGroup(indices.length, group.length, slot)
        indices.push(...group)
    })
    geometry.setIndex(indices)
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geometry.computeVertexNormals()
    return geometry
}
