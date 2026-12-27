import {GRAVITY} from '../../physics/constants.ts'
import {
    SLOPE_WALK_THRESHOLD,
    ICE_FRICTION_MAX, ICE_RESPONSE_RATE, MUD_FRICTION_MIN, MUD_SPEED_FACTOR,
    STEEP_SLOPE_Y, STEEP_SPEED_FACTOR, SHALLOW_WATER_FACTOR,
    SLOPE_RECOVER_THRESHOLD,
    GROUND_KEEP_TIME,
    SLOPE_SINK_SPEED, SLOPE_TRANSIENT_MIN_NY,
} from './constants.ts'
import type {CharacterEntity} from '../types.ts'

/** 支撑面法线 Y 分量是否达到阈值（isOnGround 且足够平坦） */
export const isSupportedOn = (entity: CharacterEntity, minNy: number): boolean =>
    entity.state.physics.isOnGround && entity.state.physics.groundNormal.y > minNy
    && (!entity.state.stateMachine.air.airborne || entity.state.physics.groundNormal.y < STEEP_SLOPE_Y)

/** 无支撑或坡度过陡（≤ SLOPE_WALK_THRESHOLD），应进入 falling */
export const shouldFall = (entity: CharacterEntity): boolean =>
    !entity.state.physics.isOnGround || entity.state.physics.groundNormal.y <= SLOPE_WALK_THRESHOLD

/**
 * 每帧维护连续悬空/支撑计时（状态机 update 开头调用）：
 * airborneTime 连续 shouldFall 时长，groundedTime 连续可恢复支撑时长。
 * 用于状态切换防抖：下坡弹跳等短暂悬空（< 阈值）不会触发 falling。
 */
export const updateGroundTimers = (entity: CharacterEntity, dt: number): void => {
    if (shouldFall(entity)) entity.state.physics.airborneTime += dt
    else entity.state.physics.airborneTime = 0
    if (isSupportedOn(entity, SLOPE_RECOVER_THRESHOLD)) entity.state.physics.groundedTime += dt
    else entity.state.physics.groundedTime = 0
}

/**
 * 宽限期内（郊狼时间中，实际已悬空）向支撑面吸附：
 * 下坡弹跳会把角色抬高，投影速度严格沿坡（v·n = 0）导致角色平行于坡面移动、永不落回。
 * 吸附速度沿支撑面法线向内，让弹跳角色快速回到坡面（接触后 groundKeepTimer 刷新，吸附自动停止）。
 */
export const applySlopeSink = (entity: CharacterEntity): void => {
    if (!isSupportedOn(entity, SLOPE_WALK_THRESHOLD)) return
    if (entity.state.physics.groundKeepTimer >= GROUND_KEEP_TIME) return
    const n = entity.state.physics.groundNormal
    const linvel = entity.body.linvel()
    entity.body.setLinvel({
        x: linvel.x - n.x * SLOPE_SINK_SPEED,
        y: linvel.y - n.y * SLOPE_SINK_SPEED,
        z: linvel.z - n.z * SLOPE_SINK_SPEED,
    }, true)
}

/** 沿支撑面投影速度（v·n = 0，保持水平速度分量）；无支撑或法线低于 minNy 时不投影，返回 false */
export const projectToSlope = (entity: CharacterEntity, vx: number, vz: number, minNy: number): boolean => {
    if (!isSupportedOn(entity, minNy)) return false
    const n = entity.state.physics.groundNormal
    const vy = -(vx * n.x + vz * n.z) / n.y
    entity.body.setLinvel({x: vx, y: vy, z: vz}, true)
    return true
}

/**
 * 总速度固定沿坡投影（v·n = 0，速度大小 = speed，方向保留水平朝向）：
 * 陡坡（如 85°）上水平速度 6 会产生 vy ≈ 68 m/s 的爆炸速度，此函数保证总速度恒为 speed。
 * 平地（n = (0,1,0)）时退化为普通水平速度。
 */
export const projectToSlopeAtSpeed = (
    entity: CharacterEntity,
    dx: number,
    dz: number,
    speed: number,
    minNy: number,
): boolean => {
    if (!isSupportedOn(entity, minNy)) return false
    const n = entity.state.physics.groundNormal
    const t = dx * n.x + dz * n.z
    const k = speed / Math.sqrt(1 + (t * t) / (n.y * n.y))
    entity.body.setLinvel({x: dx * k, y: -t * k / n.y, z: dz * k}, true)
    return true
}

/**
 * 施加反重力完全抵消重力（合力为零），彻底防滑（仅站立时调用）：
 * cannon 每步把重力累加到 body.force 后再积分，抵消后静止角色速度保持 0、无任何位移。
 * 平地（n = (0,1,0)）同样生效；被推离支撑面后 isSupportedOn 失效，重力自动恢复。
 */
export const applySlopeAntiGravity = (entity: CharacterEntity): void => {
    if (!isSupportedOn(entity, SLOPE_WALK_THRESHOLD)) return
    entity.body.resetForces(true)
    entity.body.addForce({x: 0, y: -entity.body.mass() * GRAVITY, z: 0}, true)
}

/** 冰面减缓加速、停止和反向，泥地及浅水影响移动速度。 */
export const iceResponse = (entity: CharacterEntity, dt: number): number =>
    (entity.state.physics.groundFriction ?? Infinity) <= ICE_FRICTION_MAX
        ? 1 - Math.exp(-ICE_RESPONSE_RATE * dt) : 1

export const moveOnGround = (entity: CharacterEntity, inputX: number, inputZ: number, baseSpeed: number, dt: number): void => {
    const len = Math.hypot(inputX, inputZ)
    if (len === 0) return
    const friction = entity.state.physics.groundFriction
    const mud = friction !== undefined && friction >= MUD_FRICTION_MIN ? MUD_SPEED_FACTOR : 1
    const fluid = entity.state.environment.fluidFraction
    const water = 1 - fluid * (1 - SHALLOW_WATER_FACTOR)
    const normal = entity.state.physics.groundNormal
    const slope = normal.y < STEEP_SLOPE_Y ? STEEP_SPEED_FACTOR : 1
    const speed = baseSpeed * mud * water * slope
    const vx = inputX * speed / len
    const vz = inputZ * speed / len
    const current = entity.body.linvel()
    const response = iceResponse(entity, dt)
    const x = current.x + (vx - current.x) * response
    const z = current.z + (vz - current.z) * response
    const horizontal = Math.hypot(x, z)
    if (horizontal > 0 && projectToSlopeAtSpeed(entity, x / horizontal, z / horizontal, horizontal, SLOPE_TRANSIENT_MIN_NY)) {
        applySlopeSink(entity)
    } else {
        entity.body.setLinvel({x, y: current.y, z}, true)
    }
}
