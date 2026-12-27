import {BoxGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, type Scene} from 'three'
import {createInteractionRange, interactionRegions, writeInteractionRange} from '../../../entity/interactable/interaction_range.ts'
import {BEHAVIORS} from '../../../entity/interactable/behaviors.ts'
import type {InteractableEntity} from '../../../entity/interactable/types.ts'
import {INTERACTABLE_RANGE_COLOR} from '../constants.ts'

export const createInteractableRangeView = (scene: Scene) => {
    const box = new BoxGeometry(1, 1, 1)
    const edges = new EdgesGeometry(box)
    box.dispose()
    const material = new LineBasicMaterial({color: INTERACTABLE_RANGE_COLOR, depthTest: false, depthWrite: false})
    const group = new Group()
    scene.add(group)
    const lines: LineSegments[] = []
    const range = createInteractionRange()
    group.name = 'showcase-interaction-ranges'
    group.visible = false

    const update = (enabled: boolean, entities: readonly InteractableEntity[]): void => {
        group.visible = enabled
        if (!enabled) return
        let index = 0
        for (const entity of entities) {
            if (entity.dead || !BEHAVIORS[entity.config.kind].interactable) continue
            const yaw = entity.group.rotation.y
            const c = Math.cos(yaw)
            const s = Math.sin(yaw)
            for (const region of interactionRegions(entity)) {
                writeInteractionRange(entity, range, region)
                if (range.minY >= range.maxY) continue
                let line = lines[index]
                if (!line) {
                    line = new LineSegments(edges, material)
                    line.renderOrder = 1
                    lines.push(line)
                    group.add(line)
                }
                index++
                const x = (range.minX + range.maxX) / 2
                const z = (range.minZ + range.maxZ) / 2
                line.position.set(entity.base.x + c * x + s * z, (range.minY + range.maxY) / 2, entity.base.z - s * x + c * z)
                line.rotation.y = yaw
                line.scale.set(range.maxX - range.minX, range.maxY - range.minY, range.maxZ - range.minZ)
                line.visible = true
            }
        }
        for (; index < lines.length; index++) lines[index].visible = false
    }
    const dispose = (): void => {
        group.removeFromParent()
        edges.dispose()
        material.dispose()
    }
    return {update, dispose}
}
