import type {BlockWriter} from './structures.ts'

/**
 * 把体素写入限制在请求的局部范围内。
 *
 * 生成器内部的房间扩展、竖井、楼梯、廊道可能超出配置尺寸，
 * 这里统一兜底，保证实际体素永远落在
 * `(0,0,0)..(sizeX-1,sizeY-1,sizeZ-1)` 内。
 */
export const clampBlockWriter = (
    writer: BlockWriter,
    sizeX: number,
    sizeY: number,
    sizeZ: number,
): BlockWriter => {
    const inside = (x: number, y: number, z: number): boolean =>
        x >= 0 && x < sizeX && y >= 0 && y < sizeY && z >= 0 && z < sizeZ
    return {
        set: (x, y, z, material, shape) => {
            if (inside(x, y, z)) writer.set(x, y, z, material, shape)
        },
        clear: (x, y, z) => {
            if (inside(x, y, z)) writer.clear(x, y, z)
        },
    }
}
