import {
    INTERACTION_MAX_DISTANCE,
    INTERACTION_MAX_ANGLE_COS,
    type InteractionTarget,
} from '../../../character/interaction/types.ts'

/** 范围决定列表成员，镜头朝向仅用于推荐默认目标。 */
export const collectInteractions = (
    eligible: InteractionTarget[],
    targets: readonly InteractionTarget[],
    actorX: number,
    actorY: number,
    actorZ: number,
    dirX: number,
    dirZ: number,
    maxDistance = INTERACTION_MAX_DISTANCE,
    minCos = INTERACTION_MAX_ANGLE_COS,
): InteractionTarget | undefined => {
    eligible.length = 0
    const dirLen = Math.hypot(dirX, dirZ)
    let preferred: InteractionTarget | undefined
    let closest = Infinity
    for (const t of targets) {
        const dx = t.x - actorX
        const dy = t.y - actorY
        const dz = t.z - actorZ
        const dist = Math.hypot(dx, dz)
        if (dist > maxDistance) continue
        if (Math.abs(dy) > maxDistance) continue
        eligible.push(t)
        if (dist < closest && dx * dirX + dz * dirZ >= minCos * dist * dirLen) {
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
