import {obbIntersect, type OBB} from './obb.ts'
import type {WorldHurtBlock} from '../../../character/hurt_blocks.ts'

/**
 * 近战武器 OBB × 受击块（盒 / 球 / 柱）相交检定（实体层；需要 OBB SAT）。
 * 远程点 / 爆炸球的检定见领域层 `character/combat/shapes.ts`。
 * 柱以「沿轴线段 + 半径」近似（端部圆角，略保守）。
 */

const hurtBlockOBB = (b: WorldHurtBlock): OBB => ({center: b.center, half: b.half, axes: b.axes})

/** 点到 OBB 的最近距离平方（局部 clamp） */
const pointToObbDistanceSq = (obb: OBB, px: number, py: number, pz: number): number => {
    const dx = px - obb.center.x
    const dy = py - obb.center.y
    const dz = pz - obb.center.z
    const lx = dx * obb.axes[0].x + dy * obb.axes[0].y + dz * obb.axes[0].z
    const ly = dx * obb.axes[1].x + dy * obb.axes[1].y + dz * obb.axes[1].z
    const lz = dx * obb.axes[2].x + dy * obb.axes[2].y + dz * obb.axes[2].z
    const cx = Math.max(-obb.half.x, Math.min(obb.half.x, lx))
    const cy = Math.max(-obb.half.y, Math.min(obb.half.y, ly))
    const cz = Math.max(-obb.half.z, Math.min(obb.half.z, lz))
    return (lx - cx) ** 2 + (ly - cy) ** 2 + (lz - cz) ** 2
}

/** 武器 OBB 是否与受击块相交 */
export const obbIntersectsHurt = (obb: OBB, b: WorldHurtBlock): boolean => {
    // 在武器局部轴上做保守剔除。盒投影不超过半长之和，保留 SAT 的每轴容差。
    const extent = b.kind === 'box' ? (b.half.x + b.half.y + b.half.z) * (1 + 1e-6)
        : b.kind === 'cylinder' ? b.halfHeight + b.radius : b.radius
    const dx = b.center.x - obb.center.x, dy = b.center.y - obb.center.y, dz = b.center.z - obb.center.z
    for (let i = 0; i < 3; i++) {
        const axis = obb.axes[i]
        const half = i === 0 ? obb.half.x : i === 1 ? obb.half.y : obb.half.z
        if (Math.abs(axis.x * dx + axis.y * dy + axis.z * dz) > half + extent + 1e-9) return false
    }
    if (b.kind === 'box') return obbIntersect(obb, hurtBlockOBB(b))
    if (b.kind === 'sphere') return pointToObbDistanceSq(obb, b.center.x, b.center.y, b.center.z) <= b.radius * b.radius
    const axis = b.axes[1]
    const SAMPLES = 8
    for (let i = 0; i <= SAMPLES; i++) {
        const along = b.halfHeight * (1 - 2 * i / SAMPLES)
        const px = b.center.x + axis.x * along
        const py = b.center.y + axis.y * along
        const pz = b.center.z + axis.z * along
        if (pointToObbDistanceSq(obb, px, py, pz) <= b.radius * b.radius) return true
    }
    return false
}
