import type {SurfaceMaterialId} from '../../../../render/materials/index.ts'
import type {BuildingPropKind} from '../../props/kinds.ts'
import {createRng} from '../rng.ts'
import type {VoxelCanvas} from '../composite/index.ts'
import type {MacroCastleNode, PlacedPropSpec, Vec3Tuple} from './types.ts'

interface ScatterEntry {
    readonly kind: BuildingPropKind
    readonly material: SurfaceMaterialId
    readonly weight: number
}

const FLOOR_POOL_BY_ROLE: Readonly<Record<MacroCastleNode['role'], readonly ScatterEntry[]>> = {
    gatehouse: [
        {kind: 'brazier', material: 'wrought_iron', weight: 3},
        {kind: 'barrel_stack', material: 'aged_wood', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'scaffold', material: 'aged_wood', weight: 1},
        {kind: 'balustrade', material: 'dark_stone', weight: 2},
    ],
    courtyard: [
        {kind: 'barrel_stack', material: 'aged_wood', weight: 3},
        {kind: 'scaffold', material: 'aged_wood', weight: 2},
        {kind: 'fence', material: 'aged_wood', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'brazier', material: 'wrought_iron', weight: 2},
        {kind: 'balustrade', material: 'dark_stone', weight: 2},
    ],
    rampart: [
        {kind: 'balustrade', material: 'dark_stone', weight: 3},
        {kind: 'brazier', material: 'wrought_iron', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'barrel_stack', material: 'aged_wood', weight: 2},
        {kind: 'fence', material: 'aged_wood', weight: 1},
    ],
    bell_tower: [
        {kind: 'brazier', material: 'wrought_iron', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'barrel_stack', material: 'aged_wood', weight: 2},
        {kind: 'balustrade', material: 'dark_stone', weight: 2},
    ],
    rooftop_ward: [
        {kind: 'scaffold', material: 'aged_wood', weight: 3},
        {kind: 'barrel_stack', material: 'aged_wood', weight: 3},
        {kind: 'fence', material: 'aged_wood', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'balustrade', material: 'dark_stone', weight: 1},
    ],
    cliff_walkway: [
        {kind: 'balustrade', material: 'dark_stone', weight: 3},
        {kind: 'fence', material: 'aged_wood', weight: 3},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'scaffold', material: 'aged_wood', weight: 2},
    ],
    dark_wing: [
        {kind: 'barrel_stack', material: 'aged_wood', weight: 3},
        {kind: 'brazier', material: 'wrought_iron', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'scaffold', material: 'aged_wood', weight: 1},
    ],
    chapel: [
        {kind: 'brazier', material: 'wrought_iron', weight: 3},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'balustrade', material: 'gilded_stone', weight: 2},
    ],
    boss_citadel: [
        {kind: 'brazier', material: 'wrought_iron', weight: 4},
        {kind: 'balustrade', material: 'gilded_stone', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 1},
    ],
    undercroft_exit: [
        {kind: 'barrel_stack', material: 'aged_wood', weight: 2},
        {kind: 'brazier', material: 'wrought_iron', weight: 2},
        {kind: 'lantern', material: 'wrought_iron', weight: 2},
        {kind: 'fence', material: 'aged_wood', weight: 2},
    ],
    cliff_base: [
        {kind: 'brazier', material: 'wrought_iron', weight: 2},
        {kind: 'barrel_stack', material: 'aged_wood', weight: 2},
        {kind: 'balustrade', material: 'dark_stone', weight: 2},
        {kind: 'fence', material: 'aged_wood', weight: 2},
    ],
}

const WALL_POOL: readonly ScatterEntry[] = [
    {kind: 'wall_torch', material: 'wrought_iron', weight: 3},
    {kind: 'tattered_banner', material: 'banner_cloth', weight: 3},
    {kind: 'gothic_window', material: 'dark_stone', weight: 2},
    {kind: 'window', material: 'aged_wood', weight: 2},
]

const WALL_DIRS: ReadonlyArray<{readonly yawQuarter: number; readonly bx: number; readonly bz: number}> = [
    {yawQuarter: 0, bx: 0, bz: -1},
    {yawQuarter: 1, bx: -1, bz: 0},
    {yawQuarter: 2, bx: 0, bz: 1},
    {yawQuarter: 3, bx: 1, bz: 0},
]

const pickWeighted = (pool: readonly ScatterEntry[], rng: () => number): ScatterEntry => {
    let total = 0
    for (const entry of pool) total += entry.weight
    let roll = rng() * total
    for (const entry of pool) {
        roll -= entry.weight
        if (roll <= 0) return entry
    }
    return pool[pool.length - 1]
}

const isNearAny = (x: number, y: number, z: number, points: readonly Vec3Tuple[], minDistSq: number): boolean => {
    for (const [px, py, pz] of points) {
        if (Math.abs(py - y) > 3) continue
        const dx = px - x
        const dz = pz - z
        if (dx * dx + dz * dz < minDistSq) return true
    }
    return false
}

const isLightKind = (kind: BuildingPropKind): boolean =>
    kind === 'brazier' || kind === 'wall_torch' || kind === 'lantern'

/**
 * 基于真实体素几何与节点角色语义的程序化装饰散布器：
 * - 地面与屋顶层：在远离主枢纽、门、梯子与实体生成点的可站立边缘撒放火盆、灯笼、木桶堆、脚手架、护栏、栅栏与木门；
 * - 墙面层：探测背贴实墙的空气格，撒放火把、残旗、尖拱花窗与木窗；
 * - 室内顶面：少量悬吊铁笼；屋脊角落：少量尖顶饰件；
 * - 结果交由 `snapPropsToSurfaces` 统一做终态表面贴合校验。
 */
export const scatterCastleProps = (
    canvas: VoxelCanvas,
    nodes: readonly MacroCastleNode[],
    reservedPoints: readonly Vec3Tuple[],
    seed: number,
    maxProps = 240,
    existingPositions: readonly Vec3Tuple[] = [],
): PlacedPropSpec[] => {
    const rng = createRng(seed ^ 0x4b91d2f3)
    const out: PlacedPropSpec[] = []
    const placed: Vec3Tuple[] = [...existingPositions]
    let lightCount = 0
    const maxExtraLights = Math.min(28, Math.max(12, nodes.length * 2))

    const tryPush = (spec: PlacedPropSpec, minSpacingSq: number): boolean => {
        if (out.length >= maxProps) return false
        if (isLightKind(spec.kind) && lightCount >= maxExtraLights) return false
        const [x, y, z] = spec.position
        if (isNearAny(x, y, z, placed, minSpacingSq)) return false
        out.push(spec)
        placed.push([x, y, z])
        if (isLightKind(spec.kind)) lightCount++
        return true
    }

    for (const node of nodes) {
        if (out.length >= maxProps) break
        const floorPool = FLOOR_POOL_BY_ROLE[node.role]
        const x0 = node.x0 + 1
        const x1 = node.x0 + node.sizeX - 2
        const z0 = node.z0 + 1
        const z1 = node.z0 + node.sizeZ - 2
        if (x1 < x0 || z1 < z0) continue

        /* 1. 地面与屋顶地面件散布 */
        const levels = node.roofY !== undefined ? [node.floorY, node.roofY] : [node.floorY]
        for (const ly of levels) {
            const budget = ly === node.floorY ? 7 : 5
            let added = 0
            for (let attempt = 0; attempt < budget * 6 && added < budget; attempt++) {
                const x = x0 + Math.floor(rng() * (x1 - x0 + 1))
                const z = z0 + Math.floor(rng() * (z1 - z0 + 1))
                if (!canvas.isWalkableStand(x, ly, z) || canvas.isSlopeOccupied(x, ly, z)) continue
                if (isNearAny(x, ly, z, reservedPoints, 4)) continue
                const entry = pickWeighted(floorPool, rng)
                if (tryPush({kind: entry.kind, material: entry.material, position: [x, ly, z], yawQuarter: Math.floor(rng() * 4)}, 9)) {
                    added++
                }
            }
        }

        /* 2. 墙面装饰散布（火把 / 残旗 / 尖拱花窗 / 木窗） */
        let wallAdded = 0
        for (let attempt = 0; attempt < 36 && wallAdded < 5; attempt++) {
            const x = x0 + Math.floor(rng() * (x1 - x0 + 1))
            const z = z0 + Math.floor(rng() * (z1 - z0 + 1))
            const y = node.floorY + 2 + Math.floor(rng() * 3)
            if (!canvas.inBounds(x, y, z) || canvas.isSolid(x, y, z) || canvas.isSlopeOccupied(x, y, z)) continue
            if (isNearAny(x, y, z, reservedPoints, 4)) continue
            const dir = WALL_DIRS.find(d => canvas.isSolid(x + d.bx, y, z + d.bz))
            if (dir === undefined) continue
            const entry = pickWeighted(WALL_POOL, rng)
            if (tryPush({kind: entry.kind, material: entry.material, position: [x, y, z], yawQuarter: dir.yawQuarter}, 9)) {
                wallAdded++
            }
        }

        /* 3. 屋顶悬吊铁笼 / 尖顶饰件点缀 */
        if (node.roofY !== undefined) {
            const cageY = node.roofY - 2
            const cx = node.x0 + Math.floor(node.sizeX / 2)
            const cz = node.z0 + Math.floor(node.sizeZ / 2)
            if (cageY > node.floorY + 2 && !canvas.isSolid(cx, cageY, cz) && !canvas.isSlopeOccupied(cx, cageY, cz) && canvas.isSolid(cx, cageY + 1, cz)) {
                tryPush({kind: 'iron_cage', material: 'wrought_iron', position: [cx, cageY, cz], yawQuarter: 0}, 16)
            }
            if (rng() < 0.75) {
                tryPush({kind: 'spire_finial', material: 'gilded_stone', position: [x0, node.roofY, z0], yawQuarter: 0}, 16)
            }
        }
    }

    return out
}
