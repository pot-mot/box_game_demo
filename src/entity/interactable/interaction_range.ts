import {CLOSE_INTERACTION_REACH, INTERACTION_STANDING_HEIGHT, LADDER_EXIT_TOP_OFFSET} from './constants.ts'
import type {InteractableEntity, LadderEntry} from './types.ts'

export const LADDER_ENTRIES = ['bottom', 'middle', 'top'] as const satisfies readonly LadderEntry[]

const DOOR_SIDES = ['front', 'back'] as const
const DOOR_FRONT = ['front'] as const
const DOOR_BACK = ['back'] as const
type DoorSide = typeof DOOR_SIDES[number]
export type InteractionRegion = LadderEntry | DoorSide | undefined
const BASE_REGION = [undefined] as const
const FOLDED_LADDER_REGIONS = ['top'] as const satisfies readonly LadderEntry[]

export const isDoorRegion = (region: InteractionRegion): region is DoorSide =>
    region === 'front' || region === 'back'

/** 单扇门可以横向建在局部 Z 轴上，此时两侧沿局部 X 区分。 */
export const doorFacesLocalX = (entity: InteractableEntity): boolean =>
    entity.config.kind === 'push_door_single' && entity.config.size[0] < entity.config.size[2]

export const interactionRegions = (entity: InteractableEntity): readonly InteractionRegion[] => {
    const {config} = entity
    if (config.kind === 'ladder') return entity.on ? LADDER_ENTRIES : FOLDED_LADDER_REGIONS
    if (config.kind === 'gate' || config.kind === 'push_door_single' || config.kind === 'push_door_double') {
        if ((config.oneWaySide || config.lockOpen) && (entity.target > 0.5 || entity.progress > 0.5)) return []
        return config.oneWaySide === '+z' ? DOOR_FRONT : config.oneWaySide === '-z' ? DOOR_BACK : DOOR_SIDES
    }
    return BASE_REGION
}

export const createInteractionRange = () => ({
    minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0,
    aimHalfX: 0, aimHalfZ: 0, anchorY: 0,
})
export type InteractionRange = ReturnType<typeof createInteractionRange>

/** 本地 XZ 和世界 Y 范围，交互判定与紫色展示线框共用。 */
export const writeInteractionRange = (
    entity: InteractableEntity, range: InteractionRange, end?: InteractionRegion,
): void => {
    const {base, config, progress} = entity
    const [width, height, depth] = config.size
    const reach = CLOSE_INTERACTION_REACH
    const halfX = width / 2
    const halfZ = depth / 2
    const platform = config.kind === 'elevator' ? progress * config.travel : 0
    const ladderTop = config.kind === 'ladder' && end === 'top' ? config.climbHeight : 0
    const anchorY = base.y + platform + ladderTop
    range.anchorY = anchorY
    range.aimHalfX = halfX
    range.aimHalfZ = config.kind === 'ladder' ? 0 : halfZ
    range.minX = -halfX - reach
    range.maxX = halfX + reach
    range.minY = anchorY - reach
    range.maxY = anchorY + Math.max(config.kind === 'ladder' ? 0 : height, INTERACTION_STANDING_HEIGHT)
    range.minZ = -halfZ - reach
    range.maxZ = halfZ + reach
    if (isDoorRegion(end)) {
        if (doorFacesLocalX(entity)) {
            range.minZ = -halfZ
            range.maxZ = halfZ
            if (end === 'front') range.minX = halfX
            else range.maxX = -halfX
        } else {
            range.minX = -halfX
            range.maxX = halfX
            if (end === 'front') range.minZ = halfZ
            else range.maxZ = -halfZ
        }
    } else if (config.kind === 'chest') range.minZ = halfZ
    else if (config.kind === 'ladder') {
        if (end === 'top') {
            /* 顶台交互覆盖上梯后的着陆点及其后方一步。 */
            range.minZ = -Math.max(halfZ, LADDER_EXIT_TOP_OFFSET) - reach
            range.maxZ = 0
        }
        else {
            range.minZ = 0
            if (end === 'middle') {
                range.minY = base.y + INTERACTION_STANDING_HEIGHT
                range.maxY = base.y + config.climbHeight + INTERACTION_STANDING_HEIGHT
            }
        }
    }
}
