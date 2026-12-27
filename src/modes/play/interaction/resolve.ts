import {
    CLOSE_INTERACTION_ANGLE_COS,
    INTERACTION_MAX_DISTANCE,
    INTERACTION_MAX_ANGLE_COS,
    type InteractionTarget,
} from '../../../character/interaction/types.ts'

export const facesInteraction = (
    dx: number, dz: number, dirX: number, dirZ: number, minCos = CLOSE_INTERACTION_ANGLE_COS,
): boolean => {
    const distance = Math.hypot(dx, dz)
    const direction = Math.hypot(dirX, dirZ)
    return distance === 0 || (direction > 0 && dx * dirX + dz * dirZ >= minCos * distance * direction)
}

/** 近身交互同时限制朝向，掉落物的朝向仅参与默认推荐。 */
export const collectInteractions = (
    eligible: InteractionTarget[],
    targets: readonly InteractionTarget[],
    actorX: number,
    actorY: number,
    actorZ: number,
    cameraX: number,
    cameraZ: number,
    actorYaw: number,
    maxDistance = INTERACTION_MAX_DISTANCE,
    minCos = INTERACTION_MAX_ANGLE_COS,
): InteractionTarget | undefined => {
    eligible.length = 0
    const actorXDir = Math.sin(actorYaw)
    const actorZDir = Math.cos(actorYaw)
    let preferred: InteractionTarget | undefined
    let closest = Infinity
    for (const t of targets) {
        const dx = t.x - actorX
        const dy = t.y - actorY
        const dz = t.z - actorZ
        const dist = Math.hypot(dx, dz)
        if (!t.requiresFacing && (dist > maxDistance || Math.abs(dy) > maxDistance)) continue
        const facing = t.requiresFacing
            ? facesInteraction(dx, dz, actorXDir, actorZDir)
            : facesInteraction(dx, dz, cameraX, cameraZ, minCos)
        if (t.requiresFacing && !facing) continue
        eligible.push(t)
        if (dist < closest && facing) {
            preferred = t
            closest = dist
        }
    }
    if (eligible.length > 1) {
        const distance = (t: InteractionTarget) => (t.x - actorX) ** 2 + (t.z - actorZ) ** 2
        eligible.sort((a, b) => distance(a) - distance(b))
    }
    return preferred ?? eligible[0]
}
