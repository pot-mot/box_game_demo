import {Vector3, type Camera} from 'three'
import type {ItemEntityContext} from '../../entity/item/types.ts'
import {addItem, findStack, removeAt, type InventoryState} from '../../inventory/index.ts'
import {DROP_DISTANCE} from './constants.ts'

/** 在镜头前方放下整堆，生成成功后才从背包移除。 */
export const dropInventoryItem = (
    inventory: InventoryState, id: string, position: Readonly<Vector3> | undefined,
    camera: Camera, items: Pick<ItemEntityContext, 'drop'>,
): boolean => {
    const stack = findStack(inventory, id)
    if (!stack?.grid || !position) return false
    const forward = camera.getWorldDirection(new Vector3())
    forward.y = 0
    forward.normalize().multiplyScalar(DROP_DISTANCE)
    if (!items.drop(stack.defId, stack.count, position.x + forward.x, position.y, position.z + forward.z)) return false
    return removeAt(inventory, id)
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
