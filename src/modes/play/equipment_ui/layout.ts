import {Vector3, type Camera} from 'three'
import {equipSlotKey, type EquipSlotDef, type EquipSlotKey} from '../../../character/equipment/types.ts'
import {mainHandSide, offHandSide, type Handedness} from '../../../character/handedness.ts'
import type {FormModel} from '../../../entity/character/appearance/types.ts'
import {PREVIEW_HEIGHT, PREVIEW_WIDTH, SLOT_MAX_HEIGHT, SLOT_WIDTH} from './constants.ts'

export interface SlotAnchor {
    readonly x: number
    readonly y: number
}

export type SlotAnchors = ReadonlyMap<EquipSlotKey, SlotAnchor>

/** 多挂点槽优先取靠近对应栏的部件，手持武器跟随实际挂点（含挂背）。 */
export const projectSlots = (
    slots: readonly EquipSlotDef[], model: FormModel, camera: Camera, hand: Handedness,
): SlotAnchors => {
    const anchors = new Map<EquipSlotKey, SlotAnchor>()
    const point = new Vector3()
    for (const slot of slots) {
        const key = equipSlotKey(slot.kind, slot.bodyPart)
        const mounts = key === 'weapon:main_hand'
            ? [model.weaponGroup?.parent?.name || `${mainHandSide(hand)}WeaponMount`]
            : key === 'weapon:off_hand'
                ? [model.offhandWeaponGroup?.parent?.name || `${offHandSide(hand)}WeaponMount`]
                : slot.mountJointIds
        for (const id of mounts) {
            const node = model.jointParts.get(id)?.mesh ?? model.jointGroups.get(id)
            if (!node) continue
            node.getWorldPosition(point).project(camera)
            const x = (point.x + 1) * PREVIEW_WIDTH / 2
            const y = (1 - point.y) * PREVIEW_HEIGHT / 2
            const prev = anchors.get(key)
            if (prev && (slot.kind === 'armor' ? x <= prev.x : x >= prev.x)) continue
            anchors.set(key, {x, y})
        }
    }
    return anchors
}

/** 同一部位的肢体、护甲分栏，武器按投影所在侧插入，各栏按高度排序。 */
export const layoutSlots = (slots: readonly EquipSlotDef[], anchors: SlotAnchors) => {
    const entries = slots.map(def => {
        const slot = equipSlotKey(def.kind, def.bodyPart)
        const point = anchors.get(slot)
        const left = def.kind === 'limb' || (def.kind === 'weapon' && (point?.x ?? 0) < PREVIEW_WIDTH / 2)
        return {slot, def, point, left}
    })
    return [true, false].flatMap(left => {
        const side = entries.filter(entry => entry.left === left)
        side.sort((a, b) => (a.point?.y ?? 0) - (b.point?.y ?? 0))
        return side.map((entry, index) => ({
            ...entry,
            x: left ? SLOT_WIDTH : PREVIEW_WIDTH - SLOT_WIDTH,
            height: Math.min(SLOT_MAX_HEIGHT, PREVIEW_HEIGHT / side.length),
            y: (index + 0.5) * PREVIEW_HEIGHT / side.length,
        }))
    })
}
