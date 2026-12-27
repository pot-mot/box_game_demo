import {moduleToDraw} from '../../../character/combat/types.ts'
import type {EquipmentLoad} from '../../../character/equipment/load.ts'
import {jumpHeightOf, sprintSpeedOf, walkSpeedOf, type CharacterEntity} from '../../../character/types.ts'

export interface InventoryStats {
    health: number
    maxHealth: number
    stamina: number
    maxStamina: number
    poise: number
    maxPoise: number
    weight: number
    capacity: number
    tier: EquipmentLoad['tier']['id']
    physicalAttack: number
    magicAttack: number
    physicalDefense: number
    magicDefense: number
    jump: number
    walk: number
    sprint: number
}

/** 面板只持有展示数值。值未变化时复用上次快照，避免刷新装备槽与拖放状态。 */
export const readInventoryStats = (entity: CharacterEntity, current?: InventoryStats): InventoryStats => {
    const {combat, stamina} = entity.state
    const {load, attackBonus, defense} = combat
    // 收起武器时按下次拔出的主武器显示，不计具体招式、部位与目标减伤。
    const weapon = moduleToDraw(combat)?.primaryWeapon ?? combat.weapon
    const physicalAttack = attackBonus.physical + (weapon.damageType === 'physical' ? weapon.damage : 0)
    const magicAttack = attackBonus.magic + (weapon.damageType === 'magic' ? weapon.damage : 0)
    const jump = jumpHeightOf(entity)
    const walk = walkSpeedOf(entity)
    const sprint = sprintSpeedOf(entity)
    if (current && current.health === combat.health && current.maxHealth === combat.maxHealth
        && current.stamina === stamina.current && current.maxStamina === stamina.max
        && current.poise === combat.poise && current.maxPoise === combat.poiseMax
        && current.weight === load.weight && current.capacity === load.capacity && current.tier === load.tier.id
        && current.physicalAttack === physicalAttack && current.magicAttack === magicAttack
        && current.physicalDefense === defense.physical && current.magicDefense === defense.magic
        && current.jump === jump && current.walk === walk && current.sprint === sprint) return current
    return {
        health: combat.health, maxHealth: combat.maxHealth,
        stamina: stamina.current, maxStamina: stamina.max,
        poise: combat.poise, maxPoise: combat.poiseMax,
        weight: load.weight, capacity: load.capacity, tier: load.tier.id,
        physicalAttack, magicAttack, physicalDefense: defense.physical, magicDefense: defense.magic,
        jump, walk, sprint,
    }
}
