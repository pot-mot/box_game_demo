import {ConeGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3} from 'three'
import {biomeCover, sampleBiome, type WorldPosition} from '../../../world'
import type {BaseTerrainEntity} from '../../../entity/terrain/base/types'
import {STREAM_RADII} from '../../../world/constants.ts'
import {GROUND_COVER as cover, TERRAIN_STRIDE} from './constants.ts'

/** 地表只改顶点色。灌木放在远近两种索引都保留的格点上，随地形根一起换原点。 */
const decorate = ({mesh, config}: BaseTerrainEntity, origin: WorldPosition, seed: number) => {
    const positions = mesh.geometry.getAttribute('position')
    const colors = mesh.geometry.getAttribute('color')
    const original = colors.array.slice()
    const point = new Vector3()
    const matrix = new Matrix4()
    const {gridSize: n, cellSize} = config
    const step = Math.ceil(Math.max(cover.spacing / cellSize, n / Math.sqrt(cover.max)) / TERRAIN_STRIDE) * TERRAIN_STRIDE
    const shrubs = new InstancedMesh(new ConeGeometry(cover.radius, cover.height, cover.sides),
        new MeshStandardMaterial({color: cover.tint}), Math.ceil(n / step) ** 2)
    shrubs.count = 0
    mesh.updateWorldMatrix(true, false)
    const sample = (i: number) => {
        point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
        const x = point.x + origin.x, z = point.z + origin.z
        const {surface} = sampleBiome(x, z, seed)
        colors.setXYZ(i, ...surface)
        const a = Math.floor(i / n), b = i % n
        if (a % step || b % step || a === n - 1 || b === n - 1 || !biomeCover(x, z, seed)) return
        point.fromBufferAttribute(positions, i)
        point.y += cover.height / 2
        shrubs.setMatrixAt(shrubs.count++, matrix.makeTranslation(point))
    }
    // 两次线性插值。外沿逐点计算，确保相邻地形局部轴向、步幅不同时共边同色。
    const interpolate = (start: number, end: number, stride: number) => {
        const data = colors.array
        for (let i = start + stride; i < end; i += stride) {
            const t = (i - start) / (end - start)
            for (let c = 0; c < 3; c++) data[i * 3 + c] = (1 - t) * data[start * 3 + c] + t * data[end * 3 + c]
        }
    }
    for (let a = 0; a < n; a++) {
        const row = a * n
        if (a === 0 || a === n - 1) {
            for (let b = 0; b < n; b++) sample(row + b)
        } else if (a % TERRAIN_STRIDE === 0) {
            sample(row)
            for (let b = 0; b < n - 1; b += TERRAIN_STRIDE) {
                const end = row + Math.min(n - 1, b + TERRAIN_STRIDE)
                sample(end)
                interpolate(row + b, end, 1)
            }
        } else {
            sample(row)
            sample(row + n - 1)
            continue
        }
        if (a === 0) continue
        const previous = Math.floor((a - 1) / TERRAIN_STRIDE) * TERRAIN_STRIDE * n
        for (let b = 1; b < n - 1; b++) interpolate(previous + b, row + b, n)
    }
    colors.needsUpdate = true
    if (shrubs.count) mesh.add(shrubs)
    return () => {
        colors.array.set(original)
        colors.needsUpdate = true
        shrubs.removeFromParent()
        shrubs.dispose()
        shrubs.geometry.dispose()
        shrubs.material.dispose()
    }
}

/** 近处沿用原三角形，远处扇面仍使用每一个边界采样，混合精度时没有悬空边。 */
export const createTerrainLod = (terrain: BaseTerrainEntity, origin: WorldPosition, seed: number) => {
    const {mesh, config} = terrain
    const {gridSize: n, cellSize} = config
    const geometry = mesh.geometry
    const index = geometry.getIndex()
    if (!index) throw new Error('地形缺少索引')
    const restore = decorate(terrain, origin, seed)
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
            restore()
            index.array.set(original)
            index.needsUpdate = true
            geometry.setDrawRange(0, Infinity)
            mesh.castShadow = shadows
            terrain.edges.visible = edges
        },
    }
}
