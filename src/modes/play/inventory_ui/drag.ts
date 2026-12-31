import {ITEM_DRAG_THRESHOLD} from './constants.ts'
import {onBeforeUnmount, ref, watch, type Ref} from 'vue'
import {buildOccupancy, canPlace, findPlacement, shapeInfo} from '../../../inventory/grid.ts'
import {findStack, mergeTargetAt} from '../../../inventory/inventory.ts'
import {findItemDef, itemWithFootprint, type ItemDef} from '../../../inventory/items.ts'
import {INVENTORY_CELL_PX as CELL, PLACEMENT_ROTATIONS, type InventoryState, type Placement} from '../../../inventory/types.ts'

export const nextRotation = (rot: Placement['rot']): Placement['rot'] =>
    PLACEMENT_ROTATIONS[(rot + 1) % PLACEMENT_ROTATIONS.length]

interface GridTarget {
    readonly host: HTMLElement | null
    readonly inventory: InventoryState | undefined
}

interface DragGhost {
    readonly instanceId: string
    readonly def: ItemDef
    readonly rot: Placement['rot']
    readonly style: {readonly left: string; readonly top: string; readonly transform: string; readonly transformOrigin: string}
    readonly valid?: boolean
}

/** 背包和双栏容器共用抓取点、旋转、吸附及合法性判断。 */
export const useGridDrag = (visible: Ref<boolean>) => {
    const dragGhost = ref<DragGhost>()
    let events: AbortController | undefined
    const endDrag = (): void => {
        events?.abort()
        events = undefined
        dragGhost.value = undefined
    }
    watch(visible, endDrag)
    onBeforeUnmount(endDrag)

    const startDrag = (
        ev: PointerEvent,
        instanceId: string,
        source: GridTarget,
        targets: readonly GridTarget[],
        commit: (target: InventoryState, placement: Placement) => void,
        select?: () => void,
        dropOutside?: (event: PointerEvent) => boolean,
    ): void => {
        if (ev.button !== 0 || source.inventory === undefined || source.host === null) return
        const stack = findStack(source.inventory, instanceId)
        const baseDef = findItemDef(stack?.defId)
        if (stack?.grid === undefined || baseDef === undefined) return
        const def = itemWithFootprint(baseDef, stack.legacyFootprint)
        endDrag()
        // 网格可在滚动区内居中并缩放。抓取、旋转和回落均以渲染后的格距计算。
        const gridBounds = (host: HTMLElement) => (host.querySelector('.inv-grid') ?? host).getBoundingClientRect()
        const rect = gridBounds(source.host)
        const cell = rect.width / source.inventory.width || CELL
        const scale = {transform: `scale(${cell / CELL})`, transformOrigin: 'top left'}
        let offsetX = ev.clientX - rect.left - stack.grid.x * cell
        let offsetY = ev.clientY - rect.top - stack.grid.y * cell
        let rot = stack.grid.rot
        let info = shapeInfo(def.shape, rot)
        let last = ev
        const grids = targets.flatMap(({inventory, host}) => {
            if (inventory === undefined || host === null) return []
            const same = inventory === source.inventory
            const occ = buildOccupancy(inventory, same ? instanceId : undefined)
            const canMerge = !same && def.maxStack > 1 && (
                inventory.stacks.some(s => s.grid && s.defId === def.id && s.count < def.maxStack)
                || findPlacement(occ, inventory.width, inventory.height, def.shape) !== undefined
            )
            return [{inventory, host, occ, canMerge}]
        })
        const update = (e: PointerEvent) => {
            last = e
            const left = e.clientX - offsetX
            const top = e.clientY - offsetY
            for (const {host, inventory, occ, canMerge} of grids) {
                // 两栏独立滚动时，裁掉的网格可能延伸到相邻栏，不能接收落点。
                const viewport = host.closest('.inv-panel__grid-wrap, .dc-scroll')?.getBoundingClientRect()
                if (viewport && (e.clientX < viewport.left || e.clientX >= viewport.right ||
                    e.clientY < viewport.top || e.clientY >= viewport.bottom)) continue
                const bounds = gridBounds(host)
                const ox = bounds.left
                const oy = bounds.top
                if (e.clientX < ox || e.clientX >= ox + inventory.width * cell ||
                    e.clientY < oy || e.clientY >= oy + inventory.height * cell) continue
                const merge = inventory !== source.inventory && mergeTargetAt(inventory, def,
                    Math.floor((e.clientX - ox) / cell), Math.floor((e.clientY - oy) / cell))?.grid
                const x = merge ? merge.x : Math.round((left - ox) / cell)
                const y = merge ? merge.y : Math.round((top - oy) / cell)
                const valid = merge ? canMerge : canPlace(occ, inventory.width, inventory.height, info, x, y)
                dragGhost.value = {
                    instanceId, def, rot, valid,
                    style: {...scale, left: `${ox + x * cell}px`, top: `${oy + y * cell}px`},
                }
                return valid ? {inventory, placement: {x, y, rot}} : undefined
            }
            dragGhost.value = {instanceId, def, rot, style: {...scale, left: `${left}px`, top: `${top}px`}}
        }

        events = new AbortController()
        const {signal} = events
        let clicked = select !== undefined
        update(ev)
        window.addEventListener('pointermove', e => {
            if (e.pointerId !== ev.pointerId) return
            if (Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) >= ITEM_DRAG_THRESHOLD) clicked = false
            update(e)
        }, {signal})
        window.addEventListener('keydown', e => {
            if (e.code !== 'KeyR') return
            e.preventDefault()
            e.stopImmediatePropagation()
            if (e.repeat) return
            clicked = false
            const nextX = info.h * cell - offsetY
            offsetY = offsetX
            offsetX = nextX
            rot = nextRotation(rot)
            info = shapeInfo(def.shape, rot)
            update(last)
        }, {signal, capture: true})
        window.addEventListener('pointerup', e => {
            if (e.pointerId !== ev.pointerId) return
            const drop = update(e)
            endDrag()
            if (clicked && Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) < ITEM_DRAG_THRESHOLD) select?.()
            else if (!dropOutside?.(e) && drop) commit(drop.inventory, drop.placement)
        }, {signal})
        window.addEventListener('pointercancel', e => { if (e.pointerId === ev.pointerId) endDrag() }, {signal})
        window.addEventListener('resize', endDrag, {signal})
        window.addEventListener('blur', endDrag, {signal})
    }
    return {startDrag, endDrag, dragGhost}
}
