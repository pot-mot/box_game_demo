import {GROUND_KEEP_TIME} from '../../../character/state_machine/constants.ts'

export interface GroundState {
    isOnGround: boolean
    groundNormal: {x: number; y: number; z: number}
    groundKeepTimer: number
    /** 真实接触中被判定为支撑的对方刚体 handle；无真实接触（含郊狼宽限）= null/undefined */
    groundBodyHandle?: number | null
}

/** 无接触时的默认法线（朝上） */
export const DEFAULT_GROUND_NORMAL = {x: 0, y: 1, z: 0}

/** 接触信息最小接口（兼容 Rapier contact 信息） */
export interface GroundContactLike {
    normal: { readonly x: number; readonly y: number; readonly z: number }
    bodyAHandle: number
    bodyBHandle: number
}

/**
 * 根据接触列表解析地面状态（含郊狼时间）：
 * - 有朝上接触 → 刷新法线并重置郊狼计时
 * - 无接触但宽限期未过 → 保持着地与上一帧法线，递减计时
 * - 持续脱离超过宽限期 → 真正判定为脱离地面
 */
/** 法线方向簇判定阈值（点积 > 0.9 视为同一方向，夹角 < 26°） */
const VOTE_CONSISTENCY = 0.9

interface NormalVote {
    x: number
    y: number
    z: number
    count: number
    /** 该法线簇优先保留原有支撑，其次选最小刚体 handle（供移动平台携带判定） */
    handle: number
}

export const resolveGroundState = (
    contacts: readonly GroundContactLike[],
    bodyHandle: number,
    prev: GroundState,
    dt: number,
): GroundState => {
    /* 任意向上法线的接触即算着地，不设坡度阈值（坡度判定在状态机层） */
    const groups: NormalVote[] = []

    for (const c of contacts) {
        if (c.bodyAHandle !== bodyHandle && c.bodyBHandle !== bodyHandle) continue
        const flip = c.bodyAHandle === bodyHandle ? -1 : 1
        const ny = c.normal.y * flip
        if (ny <= 0) continue
        const nx = c.normal.x * flip
        const nz = c.normal.z * flip
        /* 对方刚体 handle（用于识别移动支撑） */
        const otherHandle = c.bodyAHandle === bodyHandle ? c.bodyBHandle : c.bodyAHandle
        /* 法线方向簇投票：多数投票抑制孤立异常法线（Box 棱-三角形棱、Box 底面面接触伪影） */
        let group: NormalVote | undefined
        for (const g of groups) {
            if (nx * g.x + ny * g.y + nz * g.z > VOTE_CONSISTENCY * Math.hypot(g.x, g.y, g.z)) {
                group = g
                break
            }
        }
        if (group) {
            group.x += nx
            group.y += ny
            group.z += nz
            group.count++
            if (otherHandle === prev.groundBodyHandle || (group.handle !== prev.groundBodyHandle && otherHandle < group.handle)) {
                group.handle = otherHandle
            }
        } else {
            groups.push({x: nx, y: ny, z: nz, count: 1, handle: otherHandle})
        }
    }

    /* 选数量最多的方向簇；平局时取 ny 最大（更水平的支撑优先） */
    let best: NormalVote | undefined
    for (const g of groups) {
        if (!best || g.count > best.count || (g.count === best.count && g.y > best.y)) best = g
    }

    if (best) {
        const len = Math.hypot(best.x, best.y, best.z)
        const inv = 1 / len
        return {
            isOnGround: true,
            groundNormal: {
                /* +0 消除 -0（0 × flip 可能产生 -0，toEqual 严格区分） */
                x: best.x * inv + 0,
                y: best.y * inv,
                z: best.z * inv + 0,
            },
            groundKeepTimer: GROUND_KEEP_TIME,
            groundBodyHandle: best.handle,
        }
    }
    if (prev.groundKeepTimer > 0) {
        /* 郊狼时间：短暂脱离仍判定为着地，保持上一帧法线 */
        const remaining = Math.max(0, prev.groundKeepTimer - dt)
        if (remaining > 0) {
            return {
                isOnGround: true,
                groundNormal: prev.groundNormal,
                groundKeepTimer: remaining,
                /* 郊狼宽限无真实接触：不赋支撑 handle（避免跳跃后仍被平台拖拽） */
                groundBodyHandle: null,
            }
        }
        /* 持续脱离超过宽限期：真正判定为脱离地面 */
        return {
            isOnGround: false,
            groundNormal: DEFAULT_GROUND_NORMAL,
            groundKeepTimer: 0,
            groundBodyHandle: null,
        }
    }
    return {
        isOnGround: false,
        groundNormal: DEFAULT_GROUND_NORMAL,
        groundKeepTimer: 0,
        groundBodyHandle: null,
    }
}
