import {INVENTORY_CELL_PX as CELL, type PlacementRot} from '../../../inventory/types.ts'
import {shapeInfo} from '../../../inventory/grid.ts'

/** 裁剪同时限定绘制和指针命中，边线仅沿外轮廓生成，空洞可透点。 */
export const footprint = (shape: readonly string[], rot: PlacementRot) => {
    const {w, h, mask} = shapeInfo(shape, rot)
    let clip = ''
    let edges = ''
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (!mask[y][x]) continue
            const l = x * CELL
            const t = y * CELL
            const r = l + CELL
            const b = t + CELL
            clip += `M${l} ${t}H${r}V${b}H${l}Z`
            if (!mask[y - 1]?.[x]) edges += `M${l} ${t}H${r}`
            if (!mask[y + 1]?.[x]) edges += `M${l} ${b}H${r}`
            if (!mask[y][x - 1]) edges += `M${l} ${t}V${b}`
            if (!mask[y][x + 1]) edges += `M${r} ${t}V${b}`
        }
    }
    return {
        edges,
        style: {width: `${w * CELL}px`, height: `${h * CELL}px`, clipPath: `path('${clip}')`},
    }
}
