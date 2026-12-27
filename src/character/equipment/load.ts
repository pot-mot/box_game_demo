import {findArmorPreset, findLimbPreset} from '../armor/catalog.ts'
import {findWeaponLike} from '../weapon/catalog.ts'
import {DEFAULT_LOAD_CAPACITY, LOAD_TIERS} from './constants.ts'
import {equipmentEntriesOf, type EquipmentState, type EquipKind} from './types.ts'

export const pieceWeight = (kind: EquipKind, id: string): number => {
    const piece = kind === 'weapon' ? findWeaponLike(id)
        : kind === 'armor' ? findArmorPreset(id) : findLimbPreset(id)
    return piece?.weight ?? 0
}

export const equipmentWeight = (equipment: EquipmentState): number => {
    let total = 0
    for (const {kind, itemId} of equipmentEntriesOf(equipment)) total += pieceWeight(kind, itemId)
    return total
}

export const loadOf = (weight: number, capacity: number = DEFAULT_LOAD_CAPACITY) => {
    const limit = Number.isFinite(capacity) && capacity > 0 ? capacity : DEFAULT_LOAD_CAPACITY
    const tier = LOAD_TIERS.find(entry => weight <= limit * entry.limit) ?? LOAD_TIERS[LOAD_TIERS.length - 1]
    return {weight, capacity: limit, tier} as const
}

export type EquipmentLoad = ReturnType<typeof loadOf>

/** 允许旧档逐步卸重，不允许借换装继续超载。 */
export const canChangeLoad = (current: EquipmentLoad, nextWeight: number): boolean =>
    nextWeight <= current.capacity || nextWeight < current.weight
