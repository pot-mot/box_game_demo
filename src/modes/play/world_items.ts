import {Vector3, type Camera} from 'three'
import type {ItemEntityContext} from '../../entity/item/types.ts'
import {addItem, findStack, removeAt, type InventoryState} from '../../inventory/index.ts'
import type {ItemStack} from '../../inventory/types.ts'
import {DROP_DISTANCE} from './constants.ts'

/** 在镜头前方放下整堆，生成成功后才从背包移除。 */
export const dropInventoryItem = (
    inventory: InventoryState, id: string, position: Readonly<Vector3> | undefined,
    camera: Camera, items: Pick<ItemEntityContext, 'drop'>,
): boolean => {
    const stack = findStack(inventory, id)
    if (!stack?.grid || !position) return false
    return spawnInventoryDrop(stack, position, camera, items) && removeAt(inventory, id)
}

export const spawnInventoryDrop = (
    stack: Readonly<ItemStack>, position: Readonly<Vector3> | undefined,
    camera: Camera, items: Pick<ItemEntityContext, 'drop'>,
): boolean => {
    if (!position) return false
    const forward = camera.getWorldDirection(new Vector3())
    forward.y = 0
    forward.normalize().multiplyScalar(DROP_DISTANCE)
    return Boolean(items.drop(stack.defId, stack.count, position.x + forward.x, position.y, position.z + forward.z))
}

export const bindItemPickup = (
    items: ItemEntityContext, inventory: () => InventoryState, refresh: () => void,
): void => {
    items.setPickupHandler((defId, count) => {
        if (!addItem(inventory(), defId, count).ok) return false
        refresh()
        return true
    })
}
