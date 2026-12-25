import type {CharacterEntity} from '../../../character/types.ts'
import type {AIContext} from '../ai/types.ts'

/** 与贴地求解一致，默认地面与无刚体支撑使用绝对锚点，平台上的锚点保留局部坐标。 */
export const shiftCharacterOrigin = (
    entity: CharacterEntity, ai: AIContext | undefined, groundHandle: number, dx: number, dz: number,
): void => {
    const {support} = entity.state
    for (let i = 0; i < support.surface.length; i++) {
        if (!support.locked[i] && !(support.release[i] > 0 && support.release[i] < 1)) continue
        if (support.surface[i] !== groundHandle && support.surface[i] >= 0) continue
        support.anchorX[i] += dx
        support.anchorZ[i] += dz
    }
    const {interaction, combat, ai: memory} = entity.state
    if (entity.state.hurtBlocks) {
        for (const block of entity.state.hurtBlocks) {
            block.center.x += dx
            block.center.z += dz
        }
    }
    if (combat.muzzleX !== 0 || combat.muzzleY !== 0 || combat.muzzleZ !== 0) {
        combat.muzzleX += dx
        combat.muzzleZ += dz
    }
    interaction.targetX += dx
    interaction.targetZ += dz
    const ladder = interaction.ladder
    if (ladder) {
        interaction.ladder = {
            ...ladder,
            x: ladder.x + dx, z: ladder.z + dz,
            exitTopX: ladder.exitTopX + dx, exitTopZ: ladder.exitTopZ + dz,
            exitBottomX: ladder.exitBottomX + dx, exitBottomZ: ladder.exitBottomZ + dz,
            transitionStartX: ladder.transitionStartX + dx, transitionStartZ: ladder.transitionStartZ + dz,
            transitionEndX: ladder.transitionEndX + dx, transitionEndZ: ladder.transitionEndZ + dz,
        }
    }
    memory.lastSeenTarget.x += dx
    memory.lastSeenTarget.z += dz
    if (!ai) return
    for (const point of [ai.spawnPoint, ai.origin, ai.waypoint]) {
        point.x += dx
        point.z += dz
    }
    ai.stallAnchorX += dx
    ai.stallAnchorZ += dz
    ai.nav.lastPosX += dx
    ai.nav.lastPosZ += dz
}
