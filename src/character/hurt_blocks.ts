/**
 * 受击子块领域模型（骨架驱动、纯数学，不建物理碰撞体）。
 *
 * 一个角色由若干受击子块组成，每块绑定一个关节（`jointId`），随骨骼动画世界化；
 * 支持盒 / 球 / 柱三种形状（默认人形用盒），供近战（OBB）/ 远程（点）/ 爆炸（球）统一检定。
 * 块 `id` 稳定且尽量对应骨骼，命中 / 死亡事件据此记录被命中的块数组（范围伤害可命中多块）。
 */

/** 纯数据三维向量（领域层自持，避免反向依赖物理/实体层） */
export interface HurtVec3 {
    x: number
    y: number
    z: number
}

/** 受击形状种类 */
export const HURT_SHAPE_KINDS = ['box', 'sphere', 'cylinder'] as const
export type HurtShapeKind = typeof HURT_SHAPE_KINDS[number]

/** 关节局部空间的受击形状 */
export type HurtShape =
    | {readonly kind: 'box'; readonly half: HurtVec3}
    | {readonly kind: 'sphere'; readonly radius: number}
    /** 轴向 = 关节局部 +Y */
    | {readonly kind: 'cylinder'; readonly radius: number; readonly height: number}

/** 受击子块定义（预设数据） */
export interface HurtBlock {
    /** 稳定 id（尽量 = 骨骼 id），用于事件记录与调试 */
    readonly id: string
    /** 控制的关节 id */
    readonly jointId: string
    readonly shape: HurtShape
    /** 相对关节局部的偏移 */
    readonly offsetLocal?: HurtVec3
    /** 相对关节局部的欧拉角旋转（弧度，XYZ；缺省 0） */
    readonly rotationLocal?: HurtVec3
}

export type HurtBlockProfile = readonly HurtBlock[]

/** 世界空间受击块（逐帧世界化，就地刷新；供命中检定） */
export interface WorldHurtBlock {
    id: string
    kind: HurtShapeKind
    center: HurtVec3
    /** 三个正交单位轴（盒 / 柱朝向） */
    axes: [HurtVec3, HurtVec3, HurtVec3]
    /** 盒半长（仅 kind==='box' 有效） */
    half: HurtVec3
    /** 球 / 柱半径 */
    radius: number
    /** 柱半高（仅 kind==='cylinder' 有效） */
    halfHeight: number
}

const zero = {x: 0, y: 0, z: 0}
const rotations = new WeakMap<HurtVec3, {x: number, y: number, z: number, axes: HurtVec3[]}>()
const writeAxis = (v: HurtVec3, x: number, y: number, z: number): number => {
    const length = Math.sqrt(x * x + y * y + z * z) || 1
    v.x = x / length
    v.y = y / length
    v.z = z / length
    return length
}

/** 运行时复用世界块。局部轴只依赖受击定义中的欧拉角。 */
export const worldizeHurtBlock = (
    block: HurtBlock, m: readonly number[], out: WorldHurtBlock = zeroWorldHurtBlock(block.id),
): WorldHurtBlock => {
    const {x, y, z} = block.offsetLocal ?? zero
    out.id = block.id
    out.kind = block.shape.kind
    out.center.x = m[12] + m[0] * x + m[4] * y + m[8] * z
    out.center.y = m[13] + m[1] * x + m[5] * y + m[9] * z
    out.center.z = m[14] + m[2] * x + m[6] * y + m[10] * z
    const a = writeAxis(out.axes[0], m[0], m[1], m[2])
    const b = writeAxis(out.axes[1], m[4], m[5], m[6])
    const c = writeAxis(out.axes[2], m[8], m[9], m[10])
    const r = block.rotationLocal
    if (r) {
        let rotation = rotations.get(r)
        if (!rotation || rotation.x !== r.x || rotation.y !== r.y || rotation.z !== r.z) {
            const axes = [{x: 1, y: 0, z: 0}, {x: 0, y: 1, z: 0}, {x: 0, y: 0, z: 1}]
                .map(v => rotateEuler(v, r.x, r.y, r.z))
            rotation = {x: r.x, y: r.y, z: r.z, axes}
            rotations.set(r, rotation)
        }
        for (let i = 0; i < 3; i++) {
            const v = rotation.axes[i]
            writeAxis(out.axes[i], m[0] * v.x + m[4] * v.y + m[8] * v.z,
                m[1] * v.x + m[5] * v.y + m[9] * v.z, m[2] * v.x + m[6] * v.y + m[10] * v.z)
        }
    }
    const shape = block.shape
    const half = shape.kind === 'box' ? shape.half : zero
    out.half.x = half.x * a
    out.half.y = half.y * b
    out.half.z = half.z * c
    out.radius = shape.kind === 'box' ? 0 : shape.radius * (shape.kind === 'sphere' ? (a + b + c) / 3 : (a + c) / 2)
    out.halfHeight = shape.kind === 'cylinder' ? shape.height * b / 2 : 0
    return out
}

/** 绕 XYZ 欧拉角旋转向量（与 three Euler 'XYZ' 一致的最小实现，领域层不依赖 three） */
const rotateEuler = (v: HurtVec3, rx: number, ry: number, rz: number): HurtVec3 => {
    const cx = Math.cos(rx); const sx = Math.sin(rx)
    const cy = Math.cos(ry); const sy = Math.sin(ry)
    const cz = Math.cos(rz); const sz = Math.sin(rz)
    /* 先 X，再 Y，再 Z */
    const y1 = v.y * cx - v.z * sx
    const z1 = v.y * sx + v.z * cx
    const x2 = v.x * cy + z1 * sy
    const z2 = -v.x * sy + z1 * cy
    const x3 = x2 * cz - y1 * sz
    const y3 = x2 * sz + y1 * cz
    return {x: x3, y: y3, z: z2}
}

/** 生成占位世界受击块（预分配到 entity.hurtBlocks，逐帧就地刷新，避免每帧分配） */
export const zeroWorldHurtBlock = (id: string): WorldHurtBlock => ({
    id,
    kind: 'box',
    center: {x: 0, y: 0, z: 0},
    axes: [{x: 1, y: 0, z: 0}, {x: 0, y: 1, z: 0}, {x: 0, y: 0, z: 1}],
    half: {x: 0, y: 0, z: 0},
    radius: 0,
    halfHeight: 0,
})
