<script setup lang="ts">
import {computed, onBeforeUnmount, ref, watch, type Ref} from 'vue'
import type {InventoryState, Placement} from '../../../inventory/types.ts'
import GridPiece from '../inventory_ui/GridPiece.vue'
import {useGridDrag} from '../inventory_ui/drag.ts'
import {findStack, moveStack, transferStack} from '../../../inventory/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import ItemDetail from '../inventory_ui/ItemDetail.vue'
import {CONTAINER_DETAIL_DELAY_MS} from '../inventory_ui/constants.ts'
import InventoryGrid from '../inventory_ui/InventoryGrid.vue'
import PanelCloseButton from '../../../ui/components/PanelCloseButton.vue'
import {useEscapeClose} from '../../../ui/components/use_escape_close.ts'
import type {ContainerPanelCallbacks} from './panel.ts'

const sides = ['player', 'chest'] as const
type PaneSide = typeof sides[number]

const props = defineProps<{
    readonly cb: ContainerPanelCallbacks
    readonly visible: Ref<boolean>
    readonly getChest: () => InventoryState | undefined
    readonly titleId: Ref<number | undefined>
    readonly version: Ref<number>
    readonly onRequestClose: () => void
}>()

const {t} = useI18n()
useEscapeClose(props.visible, props.onRequestClose)

const grids: Record<PaneSide, HTMLElement | null> = {player: null, chest: null}
const setGrid = (side: PaneSide, el: unknown): void => {
    grids[side] = el instanceof HTMLElement ? el : null
}
const selected = ref<{side: PaneSide; id: string}>()
const quantity = ref<number | string>(1)
const full = ref(false)
let pending: number | undefined
const clearSelection = (): void => {
    window.clearTimeout(pending)
    selected.value = undefined
    full.value = false
}
onBeforeUnmount(clearSelection)
watch([props.visible, props.version], clearSelection)
watch(quantity, () => { full.value = false })

const titleText = computed(() =>
    props.titleId.value === undefined
        ? t('play.container.title')
        : t({key: 'play.container.named', args: [String(props.titleId.value)]}),
)

const chest = computed(() => {
    void props.version.value
    return props.visible.value ? props.getChest() : undefined
})
const invOf = (side: PaneSide): InventoryState | undefined =>
    side === 'player' ? props.cb.getPlayerInventory() : chest.value

const selectedStack = computed(() => {
    const choice = selected.value
    if (!choice) return undefined
    const inv = invOf(choice.side)
    return inv && findStack(inv, choice.id)
})
const validQuantity = computed(() => typeof quantity.value === 'number' && Number.isSafeInteger(quantity.value)
    && quantity.value > 0 && quantity.value <= (selectedStack.value?.count ?? 0))

const sync = (): void => {
    props.cb.onChanged?.()
    props.version.value += 1
}

const transfer = (instanceId: string, from: PaneSide, count?: number): void => {
    window.clearTimeout(pending)
    const src = invOf(from)
    const dst = invOf(from === 'player' ? 'chest' : 'player')
    if (src === undefined || dst === undefined) return
    const stack = findStack(src, instanceId)
    if (!stack) return
    if (transferStack(src, dst, instanceId, count)) {
        clearSelection()
        sync()
    } else {
        selected.value = {side: from, id: instanceId}
        full.value = true
    }
}

const rotateSelected = (placement: Placement): boolean => {
    const choice = selected.value
    if (!choice) return false
    const inv = invOf(choice.side)
    if (!inv || !moveStack(inv, choice.id, placement)) return false
    sync()
    return true
}

const moveSelected = (): void => {
    if (!selected.value || !validQuantity.value || typeof quantity.value !== 'number') return
    transfer(selected.value.id, selected.value.side, quantity.value)
}

const {dragGhost, startDrag: drag, endDrag} = useGridDrag(props.visible)
watch(chest, endDrag)
const startDrag = (ev: PointerEvent, instanceId: string, from: PaneSide): void => {
    ev.stopPropagation()
    if (ev.button !== 0) return
    clearSelection()
    const player = {inventory: props.cb.getPlayerInventory(), host: grids.player}
    const container = {inventory: chest.value, host: grids.chest}
    const source = from === 'player' ? player : container
    const src = source.inventory
    if (!src) return
    drag(ev, instanceId, source, [player, container], (target, placement) => {
        const changed = target === src
            ? moveStack(src, instanceId, placement)
            : transferStack(src, target, instanceId, placement)
        if (changed) sync()
    }, () => {
        const stack = findStack(src, instanceId)
        if (!stack) return
        quantity.value = stack.count
        pending = window.setTimeout(() => {
            selected.value = {side: from, id: instanceId}
        }, CONTAINER_DETAIL_DELAY_MS)
    })
}
</script>

<template>
    <div v-show="props.visible.value" class="dc-panel container-panel" @pointerdown="clearSelection">
        <div class="dc-panel__title container-panel__header">
            <span>{{ titleText }}</span>
            <PanelCloseButton @click="props.onRequestClose" />
        </div>
        <div class="container-panel__body">
            <section v-for="side in sides" :key="side" class="container-panel__col" :data-side="side"
                :aria-label="t(`play.container.${side}`)">
                <div class="dc-text-info container-panel__col-head">
                    {{ t(`play.container.${side}`) }}
                </div>
                <div class="container-panel__viewport dc-scroll">
                    <div :ref="el => setGrid(side, el)" class="container-panel__grid-wrap">
                        <InventoryGrid
                            v-if="chest"
                            :inventory="side === 'player' ? props.cb.getPlayerInventory() : chest"
                            :version="props.version.value"
                            :selected-id="selected?.side === side ? selected.id : undefined"
                            :on-item-pointer-down="(ev, id) => startDrag(ev, id, side)"
                            :on-item-double-click="id => transfer(id, side)"
                        />
                    </div>
                </div>
                <ItemDetail v-if="selected?.side === side && selectedStack" :def-id="selectedStack.defId" :legacy-footprint="selectedStack.legacyFootprint"
                    :key="selectedStack.instanceId" :placement="selectedStack.grid" :on-rotate="rotateSelected"
                    :count="selectedStack.count" @close="clearSelection">
                    <label v-if="selectedStack.count > 1" class="container-panel__quantity">
                        {{ t('play.container.quantity') }}
                        <input v-model.number="quantity" class="dc-input" type="number" min="1"
                            :max="selectedStack.count" step="1" required @keydown.enter.prevent="moveSelected">
                    </label>
                    <button type="button" class="dc-btn dc-btn--primary" :disabled="!validQuantity" @click="moveSelected">
                        {{ t('play.container.moveOut') }}
                    </button>
                    <span v-if="full" class="dc-text-warning" role="alert">{{ t('play.container.full') }}</span>
                </ItemDetail>
            </section>
        </div>
        <div class="dc-dim container-panel__hint">
            {{ t('play.container.hint') }}
        </div>
    </div>

    <GridPiece
        v-if="dragGhost !== undefined"
        :def="dragGhost.def"
        :rot="dragGhost.rot"
        class="container-panel__ghost"
        :class="{'is-valid': dragGhost.valid, 'is-invalid': dragGhost.valid === false}"
        :style="dragGhost.style"
    />
</template>

<style scoped>
.container-panel {
    position: fixed;
    inset: var(--dc-edge-top) var(--dc-edge-right) var(--dc-edge-bottom) var(--dc-edge-left);
    margin: auto;
    height: fit-content;
    max-height: var(--dc-usable-height);
    max-width: var(--dc-usable-width);
    z-index: 62;
    display: flex;
    flex-direction: column;
    width: max-content;
    box-sizing: border-box;
    user-select: none;
    padding: var(--dc-space-4);
}

.container-panel__body {
    display: flex;
    gap: var(--dc-space-4);
    min-height: 0;
    flex-wrap: nowrap;
}

.container-panel__quantity {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
}

.container-panel__quantity input {
    width: 5em;
}

.container-panel__col {
    position: relative;
    min-width: min(15rem, 40vw);
    min-height: min(16rem, 50vh);
    display: flex;
    flex-direction: column;
}

.container-panel__col-head {
    margin-bottom: var(--dc-space-2);
    font-weight: 700;
}

.container-panel__viewport {
    overflow: auto;
}

.container-panel__grid-wrap {
    width: max-content;
    border: 1px solid var(--dc-border);
    background: color-mix(in srgb, var(--dc-bg-0) 55%, transparent);
}

.container-panel__hint {
    border-top: 1px solid var(--dc-border);
    margin-top: var(--dc-space-3);
    padding-top: var(--dc-space-2);
    min-height: 1.125rem;
}

.container-panel__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-2);
}

@media (max-width: 47.5em), (max-height: 32.5em) {
    .container-panel__body { overflow: auto; scrollbar-gutter: stable; }
}
@media (pointer: coarse) {
    .container-panel__hint { display: none; }
}
</style>
