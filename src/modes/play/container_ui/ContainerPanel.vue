<script setup lang="ts">
import {computed, onBeforeUnmount, ref, type Ref, type ShallowRef} from 'vue'
import type {InventoryState, Placement} from '../../../inventory/types.ts'
import {INVENTORY_CELL_PX as CELL} from '../../../inventory/types.ts'
import {findItemDef, findStack, moveStack, transferStack} from '../../../inventory/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import InventoryGrid from '../inventory_ui/InventoryGrid.vue'
import type {ContainerPanelCallbacks} from './panel.ts'

type PaneSide = 'player' | 'chest'

const props = defineProps<{
    readonly cb: ContainerPanelCallbacks
    readonly visible: Ref<boolean>
    readonly chest: ShallowRef<InventoryState | undefined>
    readonly titleId: Ref<number | undefined>
    readonly version: Ref<number>
    readonly onRequestClose: () => void
}>()

const {t} = useI18n()

const playerGridRef = ref<HTMLDivElement | null>(null)
const chestGridRef = ref<HTMLDivElement | null>(null)

const titleText = computed(() =>
    props.titleId.value === undefined
        ? t('play.container.title')
        : t({key: 'play.container.named', args: [String(props.titleId.value)]}),
)

const playerInventory = computed(() => {
    void props.version.value
    return props.cb.getPlayerInventory()
})

const invOf = (side: PaneSide): InventoryState | undefined =>
    side === 'player' ? props.cb.getPlayerInventory() : props.chest.value

const sync = (): void => {
    props.cb.onChanged?.()
    props.version.value += 1
}

const quickTransfer = (instanceId: string, from: PaneSide): void => {
    const src = invOf(from)
    const dst = invOf(from === 'player' ? 'chest' : 'player')
    if (src === undefined || dst === undefined) return
    if (transferStack(src, dst, instanceId)) sync()
}

interface DragGhost {
    readonly left: number
    readonly top: number
    readonly width: number
    readonly height: number
}

interface ActiveDrag {
    readonly instanceId: string
    readonly from: PaneSide
    rot: number
    readonly offsetX: number
    readonly offsetY: number
    readonly cleanup: () => void
}

const dragGhost = ref<DragGhost | undefined>(undefined)
let activeDrag: ActiveDrag | undefined

const endDrag = (): void => {
    if (activeDrag !== undefined) {
        activeDrag.cleanup()
        activeDrag = undefined
    }
    dragGhost.value = undefined
}

const startDrag = (ev: PointerEvent, instanceId: string, from: PaneSide): void => {
    ev.stopPropagation()
    const src = invOf(from)
    const stack = src !== undefined ? findStack(src, instanceId) : undefined
    if (stack?.grid === undefined) return
    const sourceGrid = from === 'player' ? playerGridRef.value : chestGridRef.value
    if (sourceGrid === null) return
    endDrag()

    const rect = sourceGrid.getBoundingClientRect()
    const offsetX = ev.clientX - rect.left - stack.grid.x * CELL
    const offsetY = ev.clientY - rect.top - stack.grid.y * CELL

    const ghostSize = (): {width: number; height: number} => {
        const def = findItemDef(stack.defId)
        return {
            width: (def?.shape[0].length ?? 1) * CELL,
            height: (def?.shape.length ?? 1) * CELL,
        }
    }

    const updateGhostPos = (clientX: number, clientY: number): void => {
        const {width, height} = ghostSize()
        dragGhost.value = {left: clientX - offsetX, top: clientY - offsetY, width, height}
    }

    const onMove = (e: PointerEvent): void => {
        updateGhostPos(e.clientX, e.clientY)
    }

    const onKey = (e: KeyboardEvent): void => {
        if (e.code !== 'KeyR' || activeDrag === undefined) return
        activeDrag.rot = (activeDrag.rot + 1) % 4
        if (dragGhost.value !== undefined) {
            const {width, height} = ghostSize()
            dragGhost.value = {...dragGhost.value, width, height}
        }
    }

    const cleanup = (): void => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('keydown', onKey)
        dragGhost.value = undefined
    }

    const dragObj: ActiveDrag = {
        instanceId,
        from,
        rot: stack.grid.rot,
        offsetX,
        offsetY,
        cleanup,
    }
    activeDrag = dragObj

    const gridAt = (clientX: number, clientY: number): {side: PaneSide; placement: Placement} | undefined => {
        const candidates: Array<[PaneSide, HTMLElement | null]> = [
            ['player', playerGridRef.value],
            ['chest', chestGridRef.value],
        ]
        for (const [side, el] of candidates) {
            if (el === null) continue
            const r = el.getBoundingClientRect()
            if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) continue
            const x = Math.floor((clientX - r.left) / CELL)
            const y = Math.floor((clientY - r.top) / CELL)
            return {side, placement: {x, y, rot: dragObj.rot as Placement['rot']}}
        }
        return undefined
    }

    const onUp = (e: PointerEvent): void => {
        if (activeDrag !== dragObj) {
            cleanup()
            return
        }
        const rot = dragObj.rot as Placement['rot']
        const target = gridAt(e.clientX, e.clientY)
        if (target !== undefined) {
            if (target.side === from) {
                const inv = invOf(from)
                if (inv !== undefined) moveStack(inv, instanceId, {x: target.placement.x, y: target.placement.y, rot})
            } else {
                const srcInv = invOf(from)
                const dstInv = invOf(target.side)
                if (srcInv !== undefined && dstInv !== undefined) {
                    transferStack(srcInv, dstInv, instanceId, {x: target.placement.x, y: target.placement.y, rot})
                }
            }
        }
        endDrag()
        sync()
    }

    updateGhostPos(ev.clientX, ev.clientY)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey)
}

onBeforeUnmount(() => {
    endDrag()
})
</script>

<template>
    <div v-show="props.visible.value" class="dc-panel container-panel">
        <div class="dc-panel__title">
            {{ titleText }}
        </div>
        <div class="container-panel__body">
            <div class="container-panel__col">
                <div class="dc-text-info container-panel__col-head">
                    {{ t('play.container.player') }}
                </div>
                <div ref="playerGridRef" class="container-panel__grid-wrap">
                    <InventoryGrid
                        :inventory="playerInventory"
                        :version="props.version.value"
                        :on-item-pointer-down="(ev, id) => startDrag(ev, id, 'player')"
                        :on-item-double-click="(id) => quickTransfer(id, 'player')"
                    />
                </div>
            </div>
            <div class="container-panel__col">
                <div class="dc-text-info container-panel__col-head">
                    {{ t('play.container.chest') }}
                </div>
                <div ref="chestGridRef" class="container-panel__grid-wrap">
                    <InventoryGrid
                        v-if="props.chest.value !== undefined"
                        :inventory="props.chest.value"
                        :version="props.version.value"
                        :on-item-pointer-down="(ev, id) => startDrag(ev, id, 'chest')"
                        :on-item-double-click="(id) => quickTransfer(id, 'chest')"
                    />
                </div>
            </div>
        </div>
        <div class="dc-dim container-panel__hint">
            {{ t('play.container.hint') }}
        </div>
        <button type="button" class="dc-btn container-panel__close" @click="props.onRequestClose">
            {{ t('play.container.close') }}
        </button>
    </div>

    <div
        v-if="dragGhost !== undefined"
        class="container-panel__ghost"
        :style="{
            left: `${dragGhost.left}px`,
            top: `${dragGhost.top}px`,
            width: `${dragGhost.width}px`,
            height: `${dragGhost.height}px`,
        }"
    />
</template>

<style scoped>
.container-panel {
    position: fixed;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 62;
    user-select: none;
    padding: var(--dc-space-4);
}

.container-panel__body {
    display: flex;
    gap: var(--dc-space-4);
    align-items: flex-start;
}

.container-panel__col {
    display: flex;
    flex-direction: column;
}

.container-panel__col-head {
    margin-bottom: 6px;
    font-weight: 700;
}

.container-panel__grid-wrap {
    border: 1px solid var(--dc-border);
    background: color-mix(in srgb, var(--dc-bg-0) 55%, transparent);
}

.container-panel__hint {
    border-top: 1px solid var(--dc-border);
    margin-top: 10px;
    padding-top: var(--dc-space-2);
    min-height: 18px;
}

.container-panel__close {
    position: absolute;
    top: 10px;
    right: var(--dc-space-3);
}

.container-panel__ghost {
    position: fixed;
    pointer-events: none;
    z-index: 70;
    background: color-mix(in srgb, var(--dc-gold) 50%, transparent);
    border: 1px solid var(--dc-gold);
    border-radius: var(--dc-radius-sm);
}
</style>
