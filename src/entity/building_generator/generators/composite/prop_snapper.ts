import type {BuildingPropKind} from '../../props/kinds.ts'
import type {PlacedPropSpec, PropAttachmentMode} from './types.ts'
import type {VoxelCanvas} from './canvas.ts'

/** 每种自由装饰件对应的物理表面吸附模式 */
export const propAttachmentModeOf = (kind: BuildingPropKind): PropAttachmentMode => {
    switch (kind) {
        case 'wall_torch':
        case 'tattered_banner':
        case 'gothic_window':
        case 'window':
            return 'wall'
        case 'iron_cage':
            return 'ceiling'
        case 'spire_finial':
            return 'roof_top'
        case 'brazier':
        case 'barrel_stack':
        case 'scaffold':
        case 'balustrade':
        case 'fence':
        case 'door':
        case 'lantern':
        default:
            return 'floor'
    }
}

/**
 * 局部 -Z 背墙方向随 yawQuarter 绕 Y 旋转后的世界偏移：
 * - yawQuarter = 0 → 背面在 (0, -1)（贴 -Z 墙，朝 +Z 空间）
 * - yawQuarter = 1 → 背面在 (-1, 0)（贴 -X 墙，朝 +X 空间）
 * - yawQuarter = 2 → 背面在 (0, +1)（贴 +Z 墙，朝 -Z 空间）
 * - yawQuarter = 3 → 背面在 (+1, 0)（贴 +X 墙，朝 -X 空间）
 */
const WALL_BACK_OFFSETS: ReadonlyArray<{readonly yawQuarter: number; readonly bx: number; readonly bz: number}> = [
    {yawQuarter: 0, bx: 0, bz: -1},
    {yawQuarter: 1, bx: -1, bz: 0},
    {yawQuarter: 2, bx: 0, bz: 1},
    {yawQuarter: 3, bx: 1, bz: 0},
]

const normQuarter = (q: number): number => ((Math.round(q) % 4) + 4) % 4

/** 校验单个装饰件在最终体素画布上是否严密贴合在真实固体表面（严禁悬空或嵌在实心体素/斜面块内部） */
export const verifyPropAttachment = (canvas: VoxelCanvas, prop: PlacedPropSpec): boolean => {
    const x = Math.floor(prop.position[0])
    const y = Math.floor(prop.position[1])
    const z = Math.floor(prop.position[2])
    if (!canvas.inBounds(x, y, z)) return false
    if (canvas.isSolid(x, y, z) || canvas.isSlopeOccupied(x, y, z)) return false

    const mode = propAttachmentModeOf(prop.kind)
    if (mode === 'floor' || mode === 'roof_top') {
        return y > 0 && canvas.isSolid(x, y - 1, z)
    }
    if (mode === 'ceiling') {
        return y + 1 < canvas.sizeY && canvas.isSolid(x, y + 1, z)
    }
    const q = normQuarter(prop.yawQuarter)
    const entry = WALL_BACK_OFFSETS[q]
    return canvas.isSolid(x + entry.bx, y, z + entry.bz)
}

/**
 * 终态装饰件表面吸附器（在所有开凿、斜坡与梯子落位后运行）：
 * - 地面件（火盆 / 桶堆 / 脚手架 / 栏杆）：自动向下落至实心地面，若被通道或斜坡挖空则放弃；
 * - 尖顶饰件（spire_finial）：沿竖直柱寻找最高实心体素顶面严密坐落；
 * - 墙面件（壁挂火把 / 战旗 / 尖拱花窗）：若原格落在实墙内自动退至邻近空位，优先保持原朝向背贴实墙，否则四向探测真实墙面并修正 yawQuarter；
 * - 悬吊件（铁笼）：强制要求正上方存在实心天花板或拱桥承托，无顶绝不悬空；
 * - 自动按体素格去重，避免多件装饰叠在同一格内。
 */
export const snapPropsToSurfaces = (
    canvas: VoxelCanvas,
    rawProps: readonly PlacedPropSpec[],
    maxCount?: number,
): PlacedPropSpec[] => {
    const out: PlacedPropSpec[] = []
    const occupied = new Set<string>()
    const pushIfFree = (spec: PlacedPropSpec): void => {
        const key = `${spec.position[0]},${spec.position[1]},${spec.position[2]}`
        if (occupied.has(key)) return
        if (!verifyPropAttachment(canvas, spec)) return
        occupied.add(key)
        out.push(spec)
    }

    for (const raw of rawProps) {
        if (maxCount !== undefined && out.length >= maxCount) break
        const x = Math.floor(raw.position[0])
        const y = Math.floor(raw.position[1])
        const z = Math.floor(raw.position[2])
        if (!canvas.inBounds(x, Math.max(0, Math.min(canvas.sizeY - 1, y)), z)) continue

        const mode = propAttachmentModeOf(raw.kind)
        if (mode === 'floor') {
            /* 先向下吸附至实心地面（允许最多下探 3 格或上抬 1 格贴齐台阶） */
            let snappedY: number | undefined
            for (const dy of [0, -1, 1, -2, -3]) {
                const cy = y + dy
                if (cy <= 0 || cy >= canvas.sizeY) continue
                if (!canvas.isSolid(x, cy, z) && !canvas.isSlopeOccupied(x, cy, z) && canvas.isSolid(x, cy - 1, z)) {
                    snappedY = cy
                    break
                }
            }
            if (snappedY !== undefined) {
                pushIfFree({kind: raw.kind, material: raw.material, position: [x, snappedY, z], yawQuarter: normQuarter(raw.yawQuarter)})
            }
            continue
        }

        if (mode === 'roof_top') {
            /* 寻找该竖列靠近目标高度的最高实心屋顶/尖塔顶面 */
            let topY: number | undefined
            const topSearch = Math.min(canvas.sizeY - 2, y + 6)
            const botSearch = Math.max(1, y - 8)
            for (let cy = topSearch; cy >= botSearch; cy--) {
                if (!canvas.isSolid(x, cy, z) && !canvas.isSlopeOccupied(x, cy, z) && canvas.isSolid(x, cy - 1, z)) {
                    topY = cy
                    break
                }
            }
            if (topY !== undefined) {
                pushIfFree({kind: raw.kind, material: raw.material, position: [x, topY, z], yawQuarter: normQuarter(raw.yawQuarter)})
            }
            continue
        }

        if (mode === 'ceiling') {
            /* 向上搜寻 0..3 格内正上方紧贴的实心天花板或石拱底面 */
            let hangY: number | undefined
            for (const dy of [0, 1, -1, 2, -2]) {
                const cy = y + dy
                if (cy <= 1 || cy + 1 >= canvas.sizeY) continue
                if (!canvas.isSolid(x, cy, z) && !canvas.isSlopeOccupied(x, cy, z) && canvas.isSolid(x, cy + 1, z)) {
                    hangY = cy
                    break
                }
            }
            if (hangY !== undefined) {
                pushIfFree({kind: raw.kind, material: raw.material, position: [x, hangY, z], yawQuarter: normQuarter(raw.yawQuarter)})
            }
            continue
        }

        /* 墙面件：若目标格本身是实墙，则推至紧邻该实墙一侧的空气格并背贴该实墙 */
        const preferredQ = normQuarter(raw.yawQuarter)
        const order = [
            WALL_BACK_OFFSETS[preferredQ],
            ...WALL_BACK_OFFSETS.filter(o => o.yawQuarter !== preferredQ),
        ]
        if (canvas.isSolid(x, y, z)) {
            /* 从墙体向外推 1 格到空气面，使背墙正是 (x, y, z) */
            for (const o of order) {
                const ax = x - o.bx
                const az = z - o.bz
                if (!canvas.inBounds(ax, y, az)) continue
                if (!canvas.isSolid(ax, y, az) && !canvas.isSlopeOccupied(ax, y, az)) {
                    pushIfFree({kind: raw.kind, material: raw.material, position: [ax, y, az], yawQuarter: o.yawQuarter})
                    break
                }
            }
        } else if (!canvas.isSlopeOccupied(x, y, z)) {
            for (const o of order) {
                if (canvas.isSolid(x + o.bx, y, z + o.bz)) {
                    pushIfFree({kind: raw.kind, material: raw.material, position: [x, y, z], yawQuarter: o.yawQuarter})
                    break
                }
            }
        }
    }

    return out
}
