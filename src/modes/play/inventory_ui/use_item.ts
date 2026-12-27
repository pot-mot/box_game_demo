import type {CharacterEntity} from '../../../character/types.ts'
import {findStack, removeAt} from '../../../inventory/inventory.ts'
import {findItemDef} from '../../../inventory/items.ts'
import type {InventoryState} from '../../../inventory/types.ts'

export const useInventoryItem = (
    inventory: InventoryState,
    instanceId: string,
    getCharacter: () => CharacterEntity | undefined,
    request: (activate: () => void) => boolean,
    changed: () => void,
): boolean => {
    const actor = getCharacter()
    const stack = findStack(inventory, instanceId)
    const amount = findItemDef(stack?.defId)?.restoreHealth
    if (!actor || !stack?.grid || amount === undefined) return false
    const {combat} = actor.state
    const health = combat.health
    if (health <= 0 || health >= combat.maxHealth) return false
    return request(() => {
        if (getCharacter() !== actor || combat.health < health || combat.health >= combat.maxHealth
            || findStack(inventory, instanceId) !== stack || !stack.grid
            || !removeAt(inventory, instanceId, 1)) return
        combat.health = Math.min(combat.maxHealth, combat.health + amount)
        changed()
    })
}
