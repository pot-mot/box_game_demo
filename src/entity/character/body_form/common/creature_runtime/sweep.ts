import {createSurfaceUpdate} from './dynamic_surface.ts'
import {BufferAttribute, BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, type Group, type Object3D, Matrix4, Vector3} from 'three'
import {FACET_SEGMENTS} from '../../../../../render/constants.ts'

/** 关节局部中心、横向半径、纵向半径和可选的驱动关节。 */
export type SweepRing = readonly [x: number, y: number, z: number, width: number, depth: number, joint?: string]
export type SweepPath = readonly [SweepRing, SweepRing, ...SweepRing[]]

/** 毛束、角和多关节尾巴共用的连续截面。只在路径两端封口，相邻骨段共享同一圈顶点。 */
export const createSweeps = (
    paths: readonly SweepPath[], parent: Group, groups: ReadonlyMap<string, Group>, openEnd = false,
): {geometry: BufferGeometry, update?: () => void} => {
    const sides = FACET_SEGMENTS
    const circle = Array.from({length: sides}, (_, i) => {
        const angle = i * Math.PI * 2 / sides
        return {x: Math.cos(angle), y: Math.sin(angle)}
    })
    // 装配时按父子顺序绑定。变形只需要相对挂点的矩阵，无需反复刷新整棵子树。
    const drivers = new Map<Object3D, Matrix4>()
    const bindings: {node: Object3D, matrix: Matrix4, ancestor?: Matrix4}[] = []
    const bind = (node: Object3D): Matrix4 => {
        const existing = drivers.get(node)
        if (existing) return existing
        if (!node.parent) throw new Error('放样驱动关节不在挂点下')
        const ancestor = node.parent === parent ? undefined : bind(node.parent)
        const matrix = new Matrix4()
        bindings.push({node, matrix, ancestor})
        drivers.set(node, matrix)
        return matrix
    }
    const indices: number[] = []
    const uv: number[] = []
    const strands = paths.map(path => path.map(([x, y, z, width, depth, joint], row) => {
        const driver = joint === undefined ? undefined : groups.get(joint)
        if (joint !== undefined && !driver) throw new Error('缺少放样驱动关节 ' + joint)
        const matrix = driver && driver !== parent ? bind(driver) : undefined
        const base = uv.length / 2
        for (let i = 0; i < sides; i++) {
            uv.push(i / sides, row / (path.length - 1))
            const a = base + i
            const b = base + (i + 1) % sides
            if (row > 0) indices.push(a - sides, b - sides, b, a - sides, b, a)
            if (i > 0 && i < sides - 1) {
                if (row === 0) indices.push(base, b, a)
                if (!openEnd && row === path.length - 1) indices.push(base, a, b)
            }
        }
        return {local: new Vector3(x, y, z), center: new Vector3(), width, depth, matrix}
    }))
    const geometry = new BufferGeometry()
    const position = new BufferAttribute(new Float32Array(uv.length / 2 * 3), 3)
    if (drivers.size) position.setUsage(DynamicDrawUsage)
    geometry.setAttribute('position', position)
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    const refreshSurface = createSurfaceUpdate(geometry, position)
    const tangent = new Vector3()
    const across = new Vector3()
    const normal = new Vector3()
    const point = new Vector3()
    const update = (): void => {
        for (const {node, matrix, ancestor} of bindings) {
            if (node.matrixAutoUpdate) node.updateMatrix()
            if (ancestor) matrix.multiplyMatrices(ancestor, node.matrix)
            else matrix.copy(node.matrix)
        }
        let vertex = 0
        for (const strand of strands) {
            for (const ring of strand) {
                ring.center.copy(ring.local)
                if (ring.matrix) ring.center.applyMatrix4(ring.matrix)
            }
            across.set(1, 0, 0)
            for (let i = 0; i < strand.length; i++) {
                const ring = strand[i]
                const prev = strand[Math.max(0, i - 1)]
                const next = strand[Math.min(strand.length - 1, i + 1)]
                tangent.subVectors(next.center, prev.center).normalize()
                normal.crossVectors(tangent, across)
                if (normal.lengthSq() < Number.EPSILON) normal.crossVectors(tangent, across.set(0, 1, 0))
                normal.normalize()
                across.crossVectors(normal, tangent).normalize()
                for (const radial of circle) {
                    point.copy(ring.center).addScaledVector(across, radial.x * ring.width).addScaledVector(normal, radial.y * ring.depth)
                    position.setXYZ(vertex++, point.x, point.y, point.z)
                }
            }
        }
        refreshSurface()
    }
    update()
    return drivers.size ? {geometry, update} : {geometry}
}
