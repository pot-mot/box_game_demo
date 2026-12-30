import {PerspectiveCamera, Vector3, type Object3D} from 'three'
import type {AttackTendency, Faction} from '../../character/faction.ts'
import type {LockPointConfig} from '../../character/lock_point.ts'
import type {CharacterConfig} from '../../character/types.ts'
import {LOCK_ON_HALF_ANGLE_COS, LOCK_ON_RADIUS, LOCK_ON_RELEASE_RADIUS} from './constants.ts'
import type {LineOfSightChecker} from '../../entity/character/ai/line_of_sight.ts'
import {formEyeHeight} from '../../entity/character/body_form/common/geometry.ts'

/** 锁定候选：角色 + 该角色的某个锁定点（世界坐标） */
export interface LockOnCandidate {
    readonly actorId: number
    /** 锁定点在角色锁定点序列中的下标（0 = 默认身体中心点） */
    readonly pointIndex: number
    readonly x: number
    readonly z: number
    readonly y: number
}

/** 锁定所需的目标角色最小接口（避免直接依赖 CharacterEntity 全量类型） */
export interface LockOnActor {
    readonly state: {
        readonly identity: {readonly id: number}
        readonly config: CharacterConfig
        /** 额外锁定点（默认身体中心点不在数组内，运行时恒存在且下标为 0） */
        readonly lockPoints: readonly LockPointConfig[]
        readonly combat: {
            readonly isDead: boolean
            readonly faction: Faction
            readonly attackTendency: AttackTendency
        }
    }
    readonly body: {
        readonly translation: () => { readonly x: number; readonly y: number; readonly z: number }
    }
    /** 外观模型根节点：按关节 id（Group.name）解析额外锁定点的世界坐标 */
    readonly appearanceGroup: Object3D
    readonly mesh: Object3D
}

/** 锁定所需的角色系统最小接口（便于测试注入） */
export interface LockOnCharacterSource {
    readonly getPlayerCharacter: () => LockOnActor | undefined
    readonly getAll: () => readonly LockOnActor[]
    readonly getLineOfSight?: () => LineOfSightChecker | null
}

export const screenCenterDirection = (camera: LockOnCamera, out: Vector3): Vector3 => {
    camera.getWorldDirection(out)
    // 偏轴构图的画面中心和相机光轴不重合。
    if (camera instanceof PerspectiveCamera && camera.view?.enabled) {
        out.set(0, 0, 0).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld)
    }
    return out
}

/** 锁定所需的相机最小接口，返回世界空间的前向单位向量。 */
export interface LockOnCamera {
    readonly getWorldPosition?: (target: Vector3) => Vector3
    readonly getWorldDirection: (target: Vector3) => Vector3
}

/**
 * 从候选锁定点中挑选锁定对象：与玩家的三维距离 ≤ `LOCK_ON_RADIUS`、
 * 相对镜头三维朝向的偏角 ≤ 60°；取偏角最小者（偏角相同取更近者）。
 */
export const selectLockOnTarget = (
    playerPos: Readonly<Pick<Vector3, 'x' | 'y' | 'z'>>,
    viewDirection: Readonly<Vector3>,
    candidates: readonly LockOnCandidate[],
    eye = playerPos,
): LockOnCandidate | undefined => {
    let best: LockOnCandidate | undefined
    let bestCosine = -Infinity
    let bestDistSq = Infinity
    for (const candidate of candidates) {
        const dx = candidate.x - playerPos.x
        const dy = candidate.y - playerPos.y
        const dz = candidate.z - playerPos.z
        const distSq = dx * dx + dy * dy + dz * dz
        if (distSq > LOCK_ON_RADIUS * LOCK_ON_RADIUS) continue
        /* 角度以镜头为顶点，独立于玩家身边的距离与视线判断。 */
        const vx = candidate.x - eye.x
        const vy = candidate.y - eye.y
        const vz = candidate.z - eye.z
        const length = Math.hypot(vx, vy, vz)
        if (length === 0 && eye !== playerPos) continue
        const cosine = length === 0 ? 1 : (vx * viewDirection.x + vy * viewDirection.y + vz * viewDirection.z) / length
        if (cosine < LOCK_ON_HALF_ANGLE_COS - Number.EPSILON) continue
        if (cosine > bestCosine || (cosine === bestCosine && distSq < bestDistSq)) {
            best = candidate
            bestCosine = cosine
            bestDistSq = distSq
        }
    }
    return best
}

/**
 * 解析角色全部锁定点的世界坐标并写入 out（下标 0 = 默认身体中心点，之后按配置顺序）。
 * 找不到对应关节的点跳过；复用 out 中的向量避免每帧分配；返回有效点数。
 */
const resolveLockPointPositions = (actor: LockOnActor, out: Vector3[]): number => {
    let count = 0
    const acquire = (): Vector3 => {
        const existing = out[count]
        if (existing !== undefined) {
            count++
            return existing
        }
        const created = new Vector3()
        out[count] = created
        count++
        return created
    }
    const center = actor.body.translation()
    acquire().set(center.x, center.y, center.z)
    for (const point of actor.state.lockPoints) {
        const joint = actor.appearanceGroup.getObjectByName(point.jointId)
        if (joint === undefined) continue
        /* 关节 matrixWorld 可能滞后于本帧动画写入，先刷新祖先与自身 */
        joint.updateWorldMatrix(true, false)
        const target = acquire().set(point.offset[0], point.offset[1], point.offset[2])
        joint.localToWorld(target)
    }
    return count
}

/** 游玩模式玩家锁定控制器 */
export interface PlayerLockOn {
    /** 切换锁定：已锁定 → 解除；未锁定 → 在镜头前方搜索并锁定（无目标时保持未锁定） */
    readonly toggle: () => void
    /** 解除锁定（未锁定时为空操作） */
    readonly release: () => void
    /** 当前锁定目标的瞄准点（即命中的锁定点，复用向量，勿长期持有）；未锁定或目标失效时返回 undefined */
    readonly getAimPoint: () => Vector3 | undefined
}

/**
 * 创建玩家锁定控制器：只持有「当前锁定目标 id + 锁定点下标」，逐帧校验目标存活与距离并输出瞄准点。
 * 候选 = 玩家可攻击角色的全部锁定点（默认身体中心 + 关节额外点），镜头侧不感知阵营与结算细节。
 */
export const createPlayerLockOn = (
    characterSystem: LockOnCharacterSource,
    camera: LockOnCamera,
): PlayerLockOn => {
    let targetId: number | undefined
    let targetPointIndex = 0
    const aimPoint = new Vector3()
    const viewDirection = new Vector3()
    /* 复用的候选缓冲与锁定点坐标池，避免切换锁定 / 逐帧解析时反复分配 */
    const cameraEye = new Vector3()
    const candidates: LockOnCandidate[] = []
    const pointPool: Vector3[] = []

    const release = (): void => {
        targetId = undefined
    }

    const toggle = (): void => {
        if (targetId !== undefined) {
            release()
            return
        }
        const player = characterSystem.getPlayerCharacter()
        if (!player) return
        const playerPos = player.body.translation()
        screenCenterDirection(camera, viewDirection)
        const los = characterSystem.getLineOfSight?.() ?? null
        los?.collectBlockers()
        const eyeY = playerPos.y + formEyeHeight(player.state.config)
        candidates.length = 0
        for (const other of characterSystem.getAll()) {
            if (other.state.identity.id === player.state.identity.id || other.state.combat.isDead) continue
            if (!player.state.combat.attackTendency(player.state.combat.faction, other.state.combat.faction)) continue
            const pointCount = resolveLockPointPositions(other, pointPool)
            for (let index = 0; index < pointCount; index++) {
                const point = pointPool[index]
                if (point.distanceToSquared(playerPos) > LOCK_ON_RADIUS * LOCK_ON_RADIUS) continue
                if (los && !los.hasLOSPrepared(playerPos.x, eyeY, playerPos.z, point.x, point.y, point.z, other.mesh, player.mesh)) continue
                candidates.push({actorId: other.state.identity.id, pointIndex: index, x: point.x, y: point.y, z: point.z})
            }
        }
        const best = selectLockOnTarget(playerPos, viewDirection, candidates, camera.getWorldPosition?.(cameraEye))
        if (best) {
            targetId = best.actorId
            targetPointIndex = best.pointIndex
        }
    }

    const getAimPoint = (): Vector3 | undefined => {
        if (targetId === undefined) return undefined
        const player = characterSystem.getPlayerCharacter()
        const target = characterSystem.getAll().find(actor => actor.state.identity.id === targetId)
        if (!player || !target || target.state.combat.isDead) {
            release()
            return undefined
        }
        const pointCount = resolveLockPointPositions(target, pointPool)
        /* 锁定期间配置被改小：锁定点已不存在，解除锁定避免对错误位置硬拉镜头 */
        if (targetPointIndex >= pointCount) {
            release()
            return undefined
        }
        const playerPos = player.body.translation()
        const eyeY = playerPos.y + formEyeHeight(player.state.config)
        const los = characterSystem.getLineOfSight?.() ?? null
        los?.collectBlockers()
        const visible = (point: Vector3): boolean => {
            if (point.distanceToSquared(playerPos) > LOCK_ON_RELEASE_RADIUS * LOCK_ON_RELEASE_RADIUS) return false
            return los === null || los.hasLOSPrepared(playerPos.x, eyeY, playerPos.z, point.x, point.y, point.z, target.mesh, player.mesh)
        }
        if (visible(pointPool[targetPointIndex])) return aimPoint.copy(pointPool[targetPointIndex])
        for (let index = 0; index < pointCount; index++) {
            if (index === targetPointIndex || !visible(pointPool[index])) continue
            targetPointIndex = index
            return aimPoint.copy(pointPool[index])
        }
        release()
        return undefined
    }

    return {toggle, release, getAimPoint}
}
