import {Vector3} from 'three'
import type {BaseTerrainEntity} from '../../../entity/terrain/base/types'
import {STREAM_RADII} from '../../../world/constants.ts'
import {TERRAIN_STRIDE} from './constants.ts'

/** 近处沿用原三角形，远处扇面仍使用每一个边界采样，混合精度时没有悬空边。 */
export const createTerrainLod = (terrain: BaseTerrainEntity) => {
    const {mesh, config} = terrain
    const {gridSize: n, cellSize} = config
    const geometry = mesh.geometry
    const index = geometry.getIndex()
    if (!index) throw new Error('地形缺少索引')
    const original = index.array.slice()
    const shadows = mesh.castShadow
    const edges = terrain.edges.visible
    const local = new Vector3()
    const last = new Vector3(Infinity, Infinity, Infinity)
    const half = (n - 1) * cellSize / 2
    const step = TERRAIN_STRIDE
    const update = (camera: Vector3) => {
        mesh.worldToLocal(local.copy(camera))
        if (last.distanceToSquared(local) < cellSize * cellSize * step * step) return
        last.copy(local)
        let count = 0, near = false
        const triangle = (a: number, b: number, c: number) => {
            index.array[count++] = a
            index.array[count++] = b
            index.array[count++] = c
        }
        for (let x = 0; x < n - 1; x += step) for (let z = 0; z < n - 1; z += step) {
            const endX = Math.min(n - 1, x + step), endZ = Math.min(n - 1, z + step)
            const dx = Math.max(0, x * cellSize - half - local.x, local.x + half - endX * cellSize)
            const dz = Math.max(0, z * cellSize - half - local.z, local.z + half - endZ * cellSize)
            const full = dx * dx + dz * dz <= STREAM_RADII.visible ** 2
            near ||= full
            if (full || endX - x < 2 || endZ - z < 2) {
                for (let a = x; a < endX; a++) for (let b = z; b < endZ; b++) {
                    const i = a * n + b
                    triangle(i, i + 1, i + n)
                    triangle(i + 1, i + n + 1, i + n)
                }
            } else {
                const mid = Math.floor((x + endX) / 2) * n + Math.floor((z + endZ) / 2)
                for (let a = x; a < endX; a++) {
                    triangle(mid, a * n + endZ, (a + 1) * n + endZ)
                    triangle(mid, (a + 1) * n + z, a * n + z)
                }
                for (let b = z; b < endZ; b++) {
                    triangle(mid, x * n + b, x * n + b + 1)
                    triangle(mid, endX * n + b + 1, endX * n + b)
                }
            }
        }
        geometry.setDrawRange(0, count)
        index.needsUpdate = true
        mesh.castShadow = shadows && near
        terrain.edges.visible = edges && near
    }
    return {
        geometry, update,
        dispose: () => {
            index.array.set(original)
            index.needsUpdate = true
            geometry.setDrawRange(0, Infinity)
            mesh.castShadow = shadows
            terrain.edges.visible = edges
        },
    }
}
