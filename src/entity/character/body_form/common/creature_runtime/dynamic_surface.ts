import {BufferAttribute, type BufferGeometry, DynamicDrawUsage, Sphere} from 'three'

/** 固定拓扑的动态曲面。逐三角形累加面积加权法线，同时在归一化阶段求包围半径。 */
export const createSurfaceUpdate = (geometry: BufferGeometry, position: BufferAttribute) => {
    const p = position.array
    const index = geometry.index!.array
    const n = new Float32Array(p.length)
    const normal = new BufferAttribute(n, 3).setUsage(DynamicDrawUsage)
    geometry.setAttribute('normal', normal)
    const sphere = new Sphere()
    geometry.boundingSphere = sphere
    return (): void => {
        n.fill(0)
        for (let i = 0; i < index.length; i += 3) {
            const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3
            const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
            const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
            const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
            n[a] += x; n[a + 1] += y; n[a + 2] += z
            n[b] += x; n[b + 1] += y; n[b + 2] += z
            n[c] += x; n[c + 1] += y; n[c + 2] += z
        }
        // 以挂点为球心，避免为同一帧的包围盒再扫描一遍顶点。
        let radiusSq = 0
        for (let i = 0; i < n.length; i += 3) {
            const x = n[i], y = n[i + 1], z = n[i + 2]
            const inv = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
            n[i] *= inv; n[i + 1] *= inv; n[i + 2] *= inv
            radiusSq = Math.max(radiusSq, p[i] * p[i] + p[i + 1] * p[i + 1] + p[i + 2] * p[i + 2])
        }
        sphere.center.setScalar(0)
        sphere.radius = Math.sqrt(radiusSq)
        normal.needsUpdate = true
        position.needsUpdate = true
    }
}
