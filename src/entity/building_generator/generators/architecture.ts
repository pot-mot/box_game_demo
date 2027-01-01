import type {SurfaceMaterialId} from '../../../render/materials/index.ts'
import {encodeVoxelShape, VOXEL_SHAPE_SLAB_BOTTOM, VOXEL_SHAPE_SLAB_TOP} from '../grid/block_shape.ts'
import type {BlockWriter} from './structures.ts'

/** 填充轴对齐实心长方体（含端点，局部坐标） */
export const fillBox = (
    writer: BlockWriter,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    material: SurfaceMaterialId,
): void => {
    const minX = Math.min(x0, x1)
    const maxX = Math.max(x0, x1)
    const minY = Math.min(y0, y1)
    const maxY = Math.max(y0, y1)
    const minZ = Math.min(z0, z1)
    const maxZ = Math.max(z0, z1)
    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            for (let z = minZ; z <= maxZ; z++) writer.set(x, y, z, material)
        }
    }
}

/** 挖空轴对齐长方体（含端点，局部坐标） */
export const clearBox = (
    writer: BlockWriter,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
): void => {
    const minX = Math.min(x0, x1)
    const maxX = Math.max(x0, x1)
    const minY = Math.min(y0, y1)
    const maxY = Math.max(y0, y1)
    const minZ = Math.min(z0, z1)
    const maxZ = Math.max(z0, z1)
    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            for (let z = minZ; z <= maxZ; z++) writer.clear(x, y, z)
        }
    }
}

/** 建造中空墙体围合（不含地板/屋顶；可选底/顶缘装饰材质） */
export const wallShell = (
    writer: BlockWriter,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    material: SurfaceMaterialId,
    trimMaterial?: SurfaceMaterialId,
): void => {
    for (let y = y0; y <= y1; y++) {
        const mat = trimMaterial !== undefined && (y === y0 || y === y1) ? trimMaterial : material
        for (let x = x0; x <= x1; x++) {
            writer.set(x, y, z0, mat)
            writer.set(x, y, z1, mat)
        }
        for (let z = z0; z <= z1; z++) {
            writer.set(x0, y, z, mat)
            writer.set(x1, y, z, mat)
        }
    }
}

/** 把局部 (x,z) 绕原点顺时针旋转 q*90° */
export const rotateQuarter = (x: number, z: number, q: number): [number, number] => {
    const k = ((q % 4) + 4) % 4
    const nx = (v: number): number => (v === 0 ? 0 : v)
    if (k === 0) return [x, z]
    if (k === 1) return [nx(-z), x]
    if (k === 2) return [nx(-x), nx(-z)]
    return [z, nx(-x)]
}

/** 旋转放置单个体素（q 为 90° 偏航次数） */
const put = (
    writer: BlockWriter,
    ox: number, oy: number, oz: number,
    q: number,
    lx: number, ly: number, lz: number,
    material: SurfaceMaterialId,
): void => {
    const [rx, rz] = rotateQuarter(lx, lz, q)
    writer.set(ox + rx, oy + ly, oz + rz, material)
}

/** 直跑楼梯：沿局部 +X 前进 steps 级，每级高 1、进深 run，宽度沿 Z */
export const stairs = (
    writer: BlockWriter, ox: number, oy: number, oz: number,
    dirQuarter: number, steps: number, width: number, material: SurfaceMaterialId, run = 1,
): void => {
    const half = Math.floor(width / 2)
    for (let i = 0; i < steps; i++) {
        const lx = i * run
        for (let w = -half; w <= half; w++) {
            put(writer, ox, oy, oz, dirQuarter, lx, i, w, material)
            /* 立面支撑 */
            if (i > 0) put(writer, ox, oy, oz, dirQuarter, lx, i - 1, w, material)
        }
    }
}

/** 旋转楼梯：极坐标逐层落体素，中央留空可另置柱 */
export const spiralStairs = (
    writer: BlockWriter, ox: number, oy: number, oz: number,
    radius: number, totalRise: number, material: SurfaceMaterialId,
): void => {
    const turns = 1
    for (let h = 0; h < totalRise; h++) {
        const ang = (h / Math.max(totalRise - 1, 1)) * Math.PI * 2 * turns
        const r = radius * (0.55 + 0.45 * h / Math.max(totalRise - 1, 1))
        const x = Math.round(Math.cos(ang) * r)
        const z = Math.round(Math.sin(ang) * r)
        /* 两级宽踏步，保证连续可攀爬 */
        writer.set(ox + x, oy + h, oz + z, material)
        writer.set(ox + x, oy + h, oz + z + 1, material)
    }
}

/** 支撑柱 */
export const pillar = (
    writer: BlockWriter, ox: number, oy: number, oz: number,
    height: number, material: SurfaceMaterialId, thick = 1,
): void => {
    for (let y = 0; y < height; y++) {
        for (let dx = 0; dx < thick; dx++) {
            for (let dz = 0; dz < thick; dz++) {
                writer.set(ox + dx, oy + y, oz + dz, material)
            }
        }
    }
}

/** 斗拱：柱顶 3×3 基座 + 交叉横拱 + 上层 3×3（檐下承托） */
export const dougong = (
    writer: BlockWriter, ox: number, oy: number, oz: number, material: SurfaceMaterialId,
): void => {
    for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
            writer.set(ox + dx, oy, oz + dz, material)
            writer.set(ox + dx, oy + 2, oz + dz, material)
        }
        writer.set(ox + dx, oy + 1, oz, material)
        writer.set(ox, oy + 1, oz + dx, material)
    }
}

/** 斜屋顶（悬山双坡）：ridgeAxis='x' 时屋脊沿 X、向 ±Z 下坡 */
export const pitchedRoof = (
    writer: BlockWriter, ox: number, oy: number, oz: number,
    sizeX: number, sizeZ: number, height: number,
    material: SurfaceMaterialId, ridgeAxis: 'x' | 'z' = 'x',
): void => {
    const steps = Math.max(1, height)
    const eave = 1
    for (let y = 0; y < steps; y++) {
        /* y=0 为最下层檐口（最宽，外扩 eave）；越高越收拢 */
        if (ridgeAxis === 'x') {
            const z0 = oz + y
            const z1 = oz + sizeZ - 1 - y
            if (z0 > z1) continue
            for (let x = ox - eave; x <= ox + sizeX - 1 + eave; x++) {
                for (let z = z0; z <= z1; z++) writer.set(x, oy + y, z, material)
            }
        } else {
            const x0 = ox + y
            const x1 = ox + sizeX - 1 - y
            if (x0 > x1) continue
            for (let z = oz - eave; z <= oz + sizeZ - 1 + eave; z++) {
                for (let x = x0; x <= x1; x++) writer.set(x, oy + y, z, material)
            }
        }
    }
}

/** 走道 / 廊桥：从 (x0,z0) 到 (x1,z1) 的曼哈顿折线，可带栏杆、清空上方净空并落支柱 */
export const corridor = (
    writer: BlockWriter, x0: number, z0: number, x1: number, z1: number,
    y: number, width: number, material: SurfaceMaterialId,
    railing = true, railMaterial?: SurfaceMaterialId,
): void => {
    const rail = railMaterial ?? material
    const half = Math.floor(width / 2)
    const carveAxis = (tx: number, tz: number, along: 'x' | 'z'): void => {
        for (let w = -half; w <= half; w++) {
            const bx = along === 'x' ? tx : tx + w
            const bz = along === 'x' ? tz + w : tz
            writer.set(bx, y, bz, material)
            for (let h = 1; h <= 3; h++) writer.clear(bx, y + h, bz)
            if (railing && half >= 1 && (w === -half || w === half)) writer.set(bx, y + 1, bz, rail)
        }
    }
    const xStart = Math.min(x0, x1)
    const xEnd = Math.max(x0, x1)
    for (let x = xStart; x <= xEnd; x++) carveAxis(x, z0, 'x')
    const zStart = Math.min(z0, z1)
    const zEnd = Math.max(z0, z1)
    for (let z = zStart; z <= zEnd; z++) carveAxis(x1, z, 'z')
    /* 拐角平台补齐并清空中央净空，防止 X/Z 交汇处被栏杆挡路 */
    for (let dx = -half; dx <= half; dx++) {
        for (let dz = -half; dz <= half; dz++) {
            writer.set(x1 + dx, y, z0 + dz, material)
            for (let h = 1; h <= 3; h++) writer.clear(x1 + dx, y + h, z0 + dz)
        }
    }
    /* 支柱：沿路径每 4 格下落至地面（局部 y=0） */
    for (let x = xStart; x <= xEnd; x += 4) {
        for (let yy = 0; yy < y; yy++) writer.set(x, yy, z0, material)
    }
    for (let z = zStart; z <= zEnd; z += 4) {
        for (let yy = 0; yy < y; yy++) writer.set(x1, yy, z, material)
    }
}

/** 地台 / 楼板：y 层长方形填充 */
export const floorSlab = (
    writer: BlockWriter, ox: number, oy: number, oz: number,
    sizeX: number, sizeZ: number, material: SurfaceMaterialId,
): void => {
    for (let x = 0; x < sizeX; x++) {
        for (let z = 0; z < sizeZ; z++) writer.set(ox + x, oy, oz + z, material)
    }
}

/**
 * 哥特尖拱开洞：在沿 axis 延伸的墙体上按宽度 width × 高度 height 挖出尖拱门洞/窗洞，
 * 可选在拱门外围铺设 frameMaterial 装饰拱框。
 * (cx, by, cz) 为门洞底部中心，depth 为穿墙厚度（沿墙法线方向）。
 */
export const pointedArchOpening = (
    writer: BlockWriter,
    cx: number, by: number, cz: number,
    spanAxis: 'x' | 'z',
    width: number,
    height: number,
    depth = 1,
    frameMaterial?: SurfaceMaterialId,
): void => {
    const w = Math.max(2, Math.floor(width))
    const h = Math.max(3, Math.floor(height))
    const d = Math.max(1, Math.floor(depth))
    const half = Math.floor(w / 2)
    const maxShrink = Math.floor((w - 1) / 2)
    const archStart = Math.max(2, h - maxShrink - 1)
    const halfD = Math.floor(d / 2)
    const setOrClear = (s: number, y: number, n: number, mat?: SurfaceMaterialId): void => {
        const x = spanAxis === 'x' ? cx + s : cx + n
        const z = spanAxis === 'x' ? cz + n : cz + s
        if (mat === undefined) writer.clear(x, by + y, z)
        else writer.set(x, by + y, z, mat)
    }
    for (let y = 0; y < h; y++) {
        const shrink = y < archStart ? 0 : Math.min(maxShrink, y - archStart + 1)
        const sMin = -half + shrink
        const sMax = (w - 1 - half) - shrink
        if (sMin > sMax) break
        for (let n = -halfD; n <= d - 1 - halfD; n++) {
            for (let s = sMin; s <= sMax; s++) setOrClear(s, y, n)
            if (frameMaterial !== undefined) {
                setOrClear(sMin - 1, y, n, frameMaterial)
                setOrClear(sMax + 1, y, n, frameMaterial)
            }
        }
    }
    if (frameMaterial !== undefined) {
        for (let n = -halfD; n <= d - 1 - halfD; n++) {
            setOrClear(0, h, n, frameMaterial)
        }
    }
}

/**
 * 锯齿垛口城墙段：沿局部 +X 延伸 length 格，含实心墙体、顶部马道、锯齿女墙垛口。
 * dirQuarter 控制走向（0=+X, 1=+Z, 2=-X, 3=-Z）。
 */
export const crenellationWall = (
    writer: BlockWriter,
    ox: number, oy: number, oz: number,
    dirQuarter: number,
    length: number,
    height: number,
    thickness: number,
    wallMaterial: SurfaceMaterialId,
    trimMaterial: SurfaceMaterialId = wallMaterial,
): void => {
    const len = Math.max(2, Math.floor(length))
    const h = Math.max(3, Math.floor(height))
    const thick = Math.max(1, Math.floor(thickness))
    for (let i = 0; i < len; i++) {
        for (let y = 0; y < h; y++) {
            for (let t = 0; t < thick; t++) {
                put(writer, ox, oy, oz, dirQuarter, i, y, t, y === h - 1 ? trimMaterial : wallMaterial)
            }
        }
        /* 外侧（t = 0）建锯齿垛口：实心低墙 + 隔格凸起垛头 */
        put(writer, ox, oy, oz, dirQuarter, i, h, 0, wallMaterial)
        if (i % 2 === 0) put(writer, ox, oy, oz, dirQuarter, i, h + 1, 0, trimMaterial)
        /* 若马道宽 >= 3，内侧也加矮护栏 */
        if (thick >= 3 && i % 3 !== 1) put(writer, ox, oy, oz, dirQuarter, i, h, thick - 1, trimMaterial)
    }
}

/**
 * 哥特飞扶壁：从低处起点沿 dirQuarter 跨过 span 格升至高处终点（高度差 rise），
 * 形成可承重亦可作为窄道跑酷路径的阶梯斜桥，底部在起点端落石墩支撑。
 */
export const flyingButtress = (
    writer: BlockWriter,
    ox: number, oy: number, oz: number,
    dirQuarter: number,
    span: number,
    rise: number,
    width: number,
    material: SurfaceMaterialId,
    trimMaterial: SurfaceMaterialId = material,
): void => {
    const len = Math.max(3, Math.floor(span))
    const totalRise = Math.max(0, Math.floor(rise))
    const half = Math.floor(Math.max(1, width) / 2)
    /* 起点落柱墩 */
    for (let y = 0; y <= Math.max(2, totalRise); y++) {
        for (let w = -half; w <= half; w++) put(writer, ox, oy, oz, dirQuarter, 0, y - Math.max(2, totalRise), w, material)
    }
    for (let i = 0; i < len; i++) {
        const t = len <= 1 ? 1 : i / (len - 1)
        const ly = Math.round(t * totalRise)
        for (let w = -half; w <= half; w++) {
            put(writer, ox, oy, oz, dirQuarter, i, ly, w, trimMaterial)
            put(writer, ox, oy, oz, dirQuarter, i, ly - 1, w, material)
            /* 下缘拱肋 */
            if (i === 0 || i === len - 1 || i === Math.floor(len / 2)) {
                put(writer, ox, oy, oz, dirQuarter, i, ly - 2, w, material)
            }
        }
    }
}

/**
 * 哥特尖塔屋顶：在 (ox, oy, oz) 基底 sizeX × sizeZ 上逐层收分形成高耸石板瓦尖顶，
 * 四角可带小尖墩增强哥特轮廓剪影。
 */
export const gothicSpire = (
    writer: BlockWriter,
    ox: number, oy: number, oz: number,
    sizeX: number, sizeZ: number,
    height: number,
    roofMaterial: SurfaceMaterialId,
    trimMaterial: SurfaceMaterialId = 'dark_stone',
): void => {
    const sx = Math.max(3, Math.floor(sizeX))
    const sz = Math.max(3, Math.floor(sizeZ))
    const h = Math.max(4, Math.floor(height))
    /* 檐口外扩 1 格装饰石带 */
    for (let x = ox - 1; x <= ox + sx; x++) {
        writer.set(x, oy, oz - 1, trimMaterial)
        writer.set(x, oy, oz + sz, trimMaterial)
    }
    for (let z = oz; z < oz + sz; z++) {
        writer.set(ox - 1, oy, z, trimMaterial)
        writer.set(ox + sx, oy, z, trimMaterial)
    }
    /* 四角小尖墩 */
    for (const [cx, cz] of [[ox, oz], [ox + sx - 1, oz], [ox, oz + sz - 1], [ox + sx - 1, oz + sz - 1]] as const) {
        writer.set(cx, oy + 1, cz, trimMaterial)
        writer.set(cx, oy + 2, cz, trimMaterial)
    }
    for (let y = 0; y < h; y++) {
        const ratio = y / Math.max(1, h - 1)
        const insetX = Math.floor(ratio * Math.floor((sx - 1) / 2))
        const insetZ = Math.floor(ratio * Math.floor((sz - 1) / 2))
        const x0 = ox + insetX
        const x1 = ox + sx - 1 - insetX
        const z0 = oz + insetZ
        const z1 = oz + sz - 1 - insetZ
        if (x0 > x1 || z0 > z1) continue
        for (let x = x0; x <= x1; x++) {
            for (let z = z0; z <= z1; z++) {
                const isEdge = x === x0 || x === x1 || z === z0 || z === z1 || y === h - 1
                if (isEdge) writer.set(x, oy + y, z, roofMaterial)
            }
        }
    }
    /* 顶端石尖 */
    const midX = ox + Math.floor(sx / 2)
    const midZ = oz + Math.floor(sz / 2)
    writer.set(midX, oy + h, midZ, trimMaterial)
    writer.set(midX, oy + h + 1, midZ, 'wrought_iron')
}

/**
 * 确定性风化侵蚀算子：在非承重候选坐标列表上施加缺口坍塌或石材风化混拼（苔藓/残砖）。
 * 调用方通过 candidates 明确给出可侵蚀位置（如墙顶垛口、外墙装饰层），绝不触及可通行主路。
 */
export const weatheringErode = (
    writer: BlockWriter,
    candidates: ReadonlyArray<readonly [number, number, number]>,
    seed: number,
    erosionRatio: number,
    weatherMaterial: SurfaceMaterialId = 'mossy_stone',
    crackedMaterial: SurfaceMaterialId = 'cracked_brick',
): void => {
    let state = (seed ^ 0x9e3779b9) >>> 0
    const next = (): number => {
        state = (state + 0x6D2B79F5) >>> 0
        let t = state
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const ratio = Math.max(0, Math.min(0.8, erosionRatio))
    for (const [x, y, z] of candidates) {
        const r = next()
        if (r < ratio * 0.45) {
            writer.clear(x, y, z)
        } else if (r < ratio * 0.85) {
            writer.set(x, y, z, weatherMaterial)
        } else if (r < ratio * 1.15) {
            writer.set(x, y, z, crackedMaterial)
        }
    }
}

/**
 * 体素级斜坡：沿 `dirQuarter` 上升 `rise` 格、宽度 `width` 格。
 * `ratio = 1` 为 1:1 陡坡，`ratio = 2` 为 1:2 缓坡（每升 1 格水平占 2 格），自动补齐坡下实心底座。
 */
export const voxelSlopeRamp = (
    writer: BlockWriter,
    ox: number, oy: number, oz: number,
    dirQuarter: number,
    rise: number,
    width: number,
    material: SurfaceMaterialId,
    ratio: 1 | 2 = 2,
): void => {
    const steps = Math.max(1, Math.floor(rise))
    const w = Math.max(1, Math.floor(width))
    const half = Math.floor(w / 2)
    const slope1 = encodeVoxelShape('slope_1_1', dirQuarter)
    const slopeLow = encodeVoxelShape('slope_1_2_low', dirQuarter)
    const slopeHigh = encodeVoxelShape('slope_1_2_high', dirQuarter)
    for (let s = 0; s < steps; s++) {
        const y = s
        for (let t = -half; t < w - half; t++) {
            if (ratio === 1) {
                for (let fillY = 0; fillY < y; fillY++) put(writer, ox, oy, oz, dirQuarter, s, fillY, t, material)
                const [rx, rz] = rotateQuarter(s, t, dirQuarter)
                writer.set(ox + rx, oy + y, oz + rz, material, slope1)
            } else {
                const xLow = s * 2
                const xHigh = s * 2 + 1
                for (let fillY = 0; fillY < y; fillY++) {
                    put(writer, ox, oy, oz, dirQuarter, xLow, fillY, t, material)
                    put(writer, ox, oy, oz, dirQuarter, xHigh, fillY, t, material)
                }
                const [rx0, rz0] = rotateQuarter(xLow, t, dirQuarter)
                const [rx1, rz1] = rotateQuarter(xHigh, t, dirQuarter)
                writer.set(ox + rx0, oy + y, oz + rz0, material, slopeLow)
                writer.set(ox + rx1, oy + y, oz + rz1, material, slopeHigh)
            }
        }
    }
}

/**
 * 体素级分数台阶：沿 `dirQuarter` 上升 `rise` 格、宽度 `width` 格。
 * 默认 `'quarter'`（每格 4 级 0.25 格细台阶，匹配角色自动跨阶高度），自动补齐梯下实心底座。
 */
export const voxelStairs = (
    writer: BlockWriter,
    ox: number, oy: number, oz: number,
    dirQuarter: number,
    rise: number,
    width: number,
    material: SurfaceMaterialId,
    granularity: 'quarter' | 'half' = 'quarter',
): void => {
    const steps = Math.max(1, Math.floor(rise))
    const w = Math.max(1, Math.floor(width))
    const half = Math.floor(w / 2)
    const shape = encodeVoxelShape(granularity === 'half' ? 'stair_half' : 'stair_quarter', dirQuarter)
    for (let s = 0; s < steps; s++) {
        for (let t = -half; t < w - half; t++) {
            for (let fillY = 0; fillY < s; fillY++) put(writer, ox, oy, oz, dirQuarter, s, fillY, t, material)
            const [rx, rz] = rotateQuarter(s, t, dirQuarter)
            writer.set(ox + rx, oy + s, oz + rz, material, shape)
        }
    }
}

/** 铺设半砖楼板 / 栈道面（`top = false` 贴底 `y∈[0,0.5]`，`top = true` 贴顶 `y∈[0.5,1]`） */
export const halfSlabFloor = (
    writer: BlockWriter,
    ox: number, oy: number, oz: number,
    sizeX: number, sizeZ: number,
    material: SurfaceMaterialId,
    top = false,
): void => {
    const shape = top ? VOXEL_SHAPE_SLAB_TOP : VOXEL_SHAPE_SLAB_BOTTOM
    for (let x = ox; x < ox + sizeX; x++) {
        for (let z = oz; z < oz + sizeZ; z++) writer.set(x, oy, z, material, shape)
    }
}
