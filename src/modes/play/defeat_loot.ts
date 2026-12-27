import type {CharacterEntity} from '../../character/types.ts'
import {defaultInteractableConfig} from '../../entity/interactable/constants.ts'
import type {InteractableContext} from '../../entity/interactable/types.ts'
import type {ItemEntityContext} from '../../entity/item/types.ts'
import {findItemDef} from '../../inventory/items.ts'
import {LARGE_FLASK_ENEMY_HEALTH, MEDIUM_FLASK_ENEMY_HEALTH} from './constants.ts'

const DROP_SPACING = 0.35

export const dropDefeatLoot = (
    entity: CharacterEntity,
    player: CharacterEntity | undefined,
    chests: Pick<InteractableContext, 'add'>,
    items: Pick<ItemEntityContext, 'drop'>,
): void => {
    if (entity.state.identity.isPlayer) return
    const {combat, config} = entity.state
    const pos = entity.body.translation()
    const potions: {defId: string; count: number}[] = []
    let offset = 0
    let authoredPotions = false
    for (const drop of config.drops ?? []) {
        const potion = findItemDef(drop.defId)?.restoreHealth !== undefined
        authoredPotions ||= potion
        if (drop.chance !== undefined && drop.chance < 1 && Math.random() >= drop.chance) continue
        if (potion) potions.push({defId: drop.defId, count: drop.count})
        else {
            items.drop(drop.defId, drop.count, pos.x + offset, pos.y + DROP_SPACING, pos.z)
            offset += DROP_SPACING
        }
    }
    if (!authoredPotions && player && combat.attackTendency(combat.faction, player.state.combat.faction)) {
        const defId = combat.maxHealth >= LARGE_FLASK_ENEMY_HEALTH ? 'consumable_flask_large'
            : combat.maxHealth >= MEDIUM_FLASK_ENEMY_HEALTH ? 'consumable_flask' : 'consumable_flask_small'
        potions.push({defId, count: 1})
    }
    if (potions.length === 0) return
    const chest = defaultInteractableConfig('chest')
    if (chest.kind === 'chest') {
        chests.add({...chest, initialLoot: potions}, pos.x, entity.mesh.position.y, pos.z)
    }
}
