<script setup lang="ts">
import {computed, onBeforeUnmount, ref, watch, type Ref} from 'vue'
import {CONSUMABLE_SLOT_COUNT} from '../../../inventory/types.ts'
import {keyComboToDisplay} from '../../../input/display.ts'
import {getInputRegistry} from '../../../input/registry.ts'
import type {EquipSlot, Placement} from '../../../inventory/types.ts'
import {layoutSlots, type SlotAnchors} from '../equipment_ui/layout.ts'
import {PREVIEW_WIDTH, PREVIEW_HEIGHT, SLOT_WIDTH} from '../equipment_ui/constants.ts'
import ItemDetail from './ItemDetail.vue'
import ItemSilhouette from './ItemSilhouette.vue'
import {INVENTORY_DOUBLE_CLICK_MS} from './constants.ts'
import {useGridDrag} from './drag.ts'
import GridPiece from './GridPiece.vue'
import {equipSlotKey} from '../../../character/equipment/types.ts'
import {ITEM_CATEGORY_LABELS, findItemDef, itemDisplayName} from '../../../inventory/items.ts'
import {exceedsLoad, findStack, slotAccepts} from '../../../inventory/inventory.ts'
import {useI18n} from '../../../i18n/vue.ts'
import type {InventoryPanelCallbacks} from './panel.ts'
import InventoryGrid from './InventoryGrid.vue'
import InventoryStatsView from './InventoryStats.vue'
import type {InventoryStats} from './stats.ts'

const props = defineProps<{
    readonly cb: InventoryPanelCallbacks
    readonly visible: Ref<boolean>
    readonly version: Ref<number>
    readonly stats: Ref<InventoryStats | undefined>
    readonly onRequestClose: () => void
    readonly anchors: Ref<SlotAnchors>
    readonly layoutAnchors: Ref<SlotAnchors>
}>()

const {locale, t} = useI18n()

const selectedId = ref<string | undefined>(undefined)
const gridWrapRef = ref<HTMLDivElement | null>(null)
const unequipBlocked = ref(false)
watch([props.visible, props.version, selectedId], () => { unequipBlocked.value = false })
const hoverSlot = ref<EquipSlot>()
const bump = (): void => {
    props.version.value += 1
}

const inventory = computed(() => {
    void props.version.value
    return props.cb.getInventory()
})

const {dragGhost, startDrag, endDrag} = useGridDrag(props.visible)
const draggingId = computed(() => dragGhost.value?.instanceId)
let detailTimer: ReturnType<typeof setTimeout> | undefined
const cancelDetail = (): void => {
    clearTimeout(detailTimer)
    detailTimer = undefined
}
onBeforeUnmount(cancelDetail)
const selectItem = (id: string | undefined): void => {
    cancelDetail()
    if (id === undefined || (!props.cb.onQuickEquip && !props.cb.onUse)) {
        selectedId.value = id
        return
    }
    detailTimer = setTimeout(() => { selectedId.value = id }, INVENTORY_DOUBLE_CLICK_MS)
}
const resetInteraction = () => {
    cancelDetail()
    selectedId.value = undefined
    hoverSlot.value = undefined
    endDrag()
}
watch([props.visible, inventory], resetInteraction)

const slotEntries = computed(() => {
    void props.version.value
    void locale.value
    const inv = props.cb.getInventory()
    return layoutSlots(props.cb.getSlots(), props.layoutAnchors.value).map(entry => {
        const {def: slotDef, slot} = entry
        const id = inv.equipment[slot]
        const stack = id !== undefined ? findStack(inv, id) : undefined
        const def = findItemDef(stack?.defId)
        const slotLabel = slotDef.nameKey !== undefined ? t(slotDef.nameKey) : slotDef.bodyPart
        const label = `${t(ITEM_CATEGORY_LABELS[slotDef.kind])} · ${slotLabel}`
        const item = def === undefined ? '—' : itemDisplayName(def)
        const disabled = draggingId.value !== undefined && !props.cb.canEquip(draggingId.value, slot)
        return {...entry, id, itemDef: def, label, slotLabel, item, disabled, text: `${label}: ${item}`}
    })
})

const slotLinks = computed(() => slotEntries.value.map(entry => ({
    ...entry, point: props.anchors.value.get(entry.slot),
})))

const selectedDetail = computed(() => {
    void props.version.value
    void locale.value
    const id = selectedId.value
    if (id === undefined) return undefined
    const inv = props.cb.getInventory()
    const stack = findStack(inv, id)
    if (stack === undefined) return undefined
    const def = findItemDef(stack.defId)
    if (def === undefined) return undefined
    const equipped = slotEntries.value.find(entry => entry.id === id)
    const hands = slotEntries.value
        .filter(entry => entry.id !== id && (entry.slot === 'weapon:main_hand' || entry.slot === 'weapon:off_hand')
            && slotAccepts(def, entry.slot, undefined))
        .map(entry => ({slot: entry.slot, label: entry.slotLabel, disabled: !props.cb.canEquip(id, entry.slot)}))
    const preferred = def.equipKind && def.equipSlot ? equipSlotKey(def.equipKind, def.equipSlot) : undefined
    const possible = equipped || hands.length ? [] : slotEntries.value.filter(entry => props.cb.canEquip(id, entry.slot))
    return {
        stack,
        def,
        instanceId: stack.instanceId,
        equipped,
        overloaded: !equipped && !possible.length && hands.every(hand => hand.disabled)
            && slotEntries.value.some(entry => slotAccepts(def, entry.slot, undefined)
                && exceedsLoad(inv, stack, entry.slot, props.stats.value?.capacity)),
        hands,
        equipSlot: possible.find(entry => entry.slot === preferred)?.slot ?? possible[0]?.slot,
    }
})

const onItemPointerDown = (ev: PointerEvent, instanceId: string): void => {
    ev.stopPropagation()
    if (ev.button !== 0) return
    cancelDetail()
    selectedId.value = undefined
    const grid = {host: gridWrapRef.value, inventory: inventory.value}
    startDrag(ev, instanceId, grid, [grid], (_, placement) => {
        if (props.cb.onMove(instanceId, placement)) bump()
    }, () => {
        selectItem(instanceId)
    })
}

const rotateSelected = (placement: Placement): boolean => {
    const id = selectedId.value
    if (!id || !props.cb.onMove(id, placement)) return false
    bump()
    return true
}

const onUnequipSelected = (): void => {
    const equipped = selectedDetail.value?.equipped
    if (!equipped) return
    const result = props.cb.onUnequip(equipped.slot)
    unequipBlocked.value = result === 'full'
    if (result === 'ok') {
        selectedId.value = undefined
        props.cb.onEquipmentChanged()
        bump()
    }
}

const onSlotPointerUp = (ev: PointerEvent, slot: EquipSlot): void => {
    const dragId = dragGhost.value?.instanceId
    if (dragId === undefined) return
    ev.stopPropagation()
    const ok = props.cb.canEquip(dragId, slot) && props.cb.onEquip(dragId, slot)
    endDrag()
    if (ok) props.cb.onEquipmentChanged()
    bump()
}

const onEquipSelected = (slot: EquipSlot | undefined): void => {
    const d = selectedDetail.value
    if (!d || !slot || !props.cb.canEquip(d.instanceId, slot)) return
    if (props.cb.onEquip(d.instanceId, slot)) {
        selectedId.value = undefined
        props.cb.onEquipmentChanged()
        bump()
    }
}

const onUseItem = (id: string): boolean => {
    if (!props.cb.onUse?.(id)) return false
    selectedId.value = undefined
    return true
}

const activeConsumable = ref(0)
const consumableHint = ref('')
const refreshConsumableHint = (): void => {
    const bindings = getInputRegistry().getBindings()
    consumableHint.value = [bindings.consumable_prev, bindings.consumable_next, bindings.use_consumable]
        .map(combos => combos.map(keyComboToDisplay).join(' / ')).join(' · ')
}
watch(inventory, () => { activeConsumable.value = 0 })
const consumableSlots = computed(() => {
    void props.version.value
    void locale.value
    const bag = inventory.value
    return Array.from({length: CONSUMABLE_SLOT_COUNT}, (_, index) => {
        const def = findItemDef(bag.consumableSlots?.[index])
        const name = def ? itemDisplayName(def) : t('play.inventory.empty_item_slot')
        const count = def ? bag.stacks.reduce((sum, stack) => sum + (stack.grid && stack.defId === def.id ? stack.count : 0), 0) : 0
        return {index, def, name, count}
    })
})
const selectConsumable = (index: number): void => {
    activeConsumable.value = index
    const def = selectedDetail.value?.def
    if (!props.visible.value || def?.category !== 'consumable') return
    const bag = inventory.value
    const slots = bag.consumableSlots ?? (bag.consumableSlots = Array.from({length: CONSUMABLE_SLOT_COUNT}, () => ''))
    slots[index] = def.id
    selectedId.value = undefined
    bump()
}
const clearConsumable = (index: number): void => {
    const slots = inventory.value.consumableSlots
    if (!props.visible.value || !slots) return
    slots[index] = ''
    bump()
}
const stepConsumable = (delta: number): void => {
    activeConsumable.value = (activeConsumable.value + delta + CONSUMABLE_SLOT_COUNT) % CONSUMABLE_SLOT_COUNT
}
const useSelectedConsumable = (): void => {
    const id = inventory.value.consumableSlots?.[activeConsumable.value]
    const stack = inventory.value.stacks.find(item => item.grid && item.defId === id)
    if (stack) onUseItem(stack.instanceId)
}
if (props.cb.onUse) {
    const input = getInputRegistry()
    refreshConsumableHint()
    watch([props.visible, locale], refreshConsumableHint)
    const offPrev = input.onActionDown('consumable_prev', () => stepConsumable(-1))
    const offNext = input.onActionDown('consumable_next', () => stepConsumable(1))
    const offUse = input.onActionDown('use_consumable', useSelectedConsumable)
    onBeforeUnmount(() => { offPrev(); offNext(); offUse() })
}

const onQuickItem = (id: string): void => {
    cancelDetail()
    const stack = findStack(inventory.value, id)
    const def = findItemDef(stack?.defId)
    if (!stack?.grid || !def) return
    if (def.category === 'consumable' && onUseItem(id)) return
    if (def.equipKind && props.cb.onQuickEquip) {
        const preferred = def.equipSlot && equipSlotKey(def.equipKind, def.equipSlot)
        const slots = slotEntries.value.filter(entry => slotAccepts(def, entry.slot, undefined))
        slots.sort((a, b) => Number(Boolean(a.id)) - Number(Boolean(b.id))
            || Number(b.slot === preferred) - Number(a.slot === preferred))
        const placed = slots.some(({slot}) => props.cb.canEquip(id, slot) && props.cb.onEquip(id, slot))
            || slots.some(({slot}) => props.cb.onQuickEquip?.(id, slot))
        if (placed) {
            selectedId.value = undefined
            props.cb.onEquipmentChanged()
            bump()
            return
        }
    }
    selectedId.value = id
}

const onQuickUnequip = (slot: EquipSlot, id: string | undefined): void => {
    cancelDetail()
    if (!id) return
    const result = props.cb.onUnequip(slot, true)
    selectedId.value = result === 'ok' ? undefined : id
    if (result === 'ok') {
        props.cb.onEquipmentChanged()
        bump()
    }
}

const onDropSelected = (): void => {
    const d = selectedDetail.value
    if (!d || d.equipped) return
    props.cb.onDrop(d.instanceId)
    selectedId.value = undefined
    bump()
}

const onCloseClick = (e: MouseEvent): void => {
    props.onRequestClose()
    ;(e.currentTarget as HTMLButtonElement | null)?.blur()
}

</script>

<template>
    <div
        v-show="props.visible.value"
        class="dc-panel inv-panel"
        @pointerdown="selectedId = undefined"
    >
        <div class="dc-panel__title inv-panel__toolbar">
            {{ t('play.inventory.title') }}
            <span v-if="unequipBlocked" class="dc-text-warning inv-panel__warning" role="alert">
                {{ t('play.inventory.unequip_full') }}
            </span>
        </div>
        <div class="inv-panel__body dc-scroll">
            <div class="inv-panel__right">
                <div class="inv-panel__preview-host" :style="{width: `${PREVIEW_WIDTH}px`, height: `${PREVIEW_HEIGHT}px`}">
                    <div class="inv-panel__slots-layer">
                        <svg class="inv-panel__links" aria-hidden="true">
                            <template v-for="entry in slotLinks" :key="entry.slot">
                                <g v-if="entry.point" :class="{'is-highlighted': !entry.disabled && hoverSlot === entry.slot, 'is-muted': entry.disabled}">
                                    <line :x1="entry.x" :y1="entry.y" :x2="entry.point.x" :y2="entry.point.y" />
                                    <circle :cx="entry.point.x" :cy="entry.point.y" r="3" />
                                </g>
                            </template>
                        </svg>
                        <button
                            v-for="entry in slotEntries"
                            :key="entry.slot"
                            type="button"
                            :data-slot="entry.slot"
                            :data-kind="entry.def.kind"
                            :data-body-part="entry.def.bodyPart"
                            :title="entry.text"
                            :aria-disabled="entry.disabled"
                            :disabled="entry.disabled"
                            class="inv-panel__slot"
                            :class="{'is-filled': entry.id !== undefined}"
                            :style="{
                                left: entry.left ? 0 : `${entry.x}px`, top: `${entry.y}px`,
                                width: `${SLOT_WIDTH}px`, height: `calc(${entry.height}px - var(--dc-space-1))`,
                            }"
                            @pointerenter="hoverSlot = entry.slot"
                            @pointerleave="hoverSlot = undefined"
                            @focus="hoverSlot = entry.slot"
                            @blur="hoverSlot = undefined"
                            @click="selectItem(entry.id)"
                            @dblclick="onQuickUnequip(entry.slot, entry.id)"
                            @pointerup="onSlotPointerUp($event, entry.slot)"
                        >
                            <span class="inv-panel__slot-label">{{ entry.label }}</span>
                            <span class="inv-panel__slot-model">
                                <ItemSilhouette v-if="entry.itemDef" :def="entry.itemDef" />
                            </span>
                            <span class="inv-panel__slot-name">{{ entry.item }}</span>
                        </button>
                    </div>
                </div>
            </div>
            <InventoryStatsView v-if="props.stats.value" :stats="props.stats.value" />
            <div ref="gridWrapRef" class="inv-panel__grid-wrap">
                <InventoryGrid
                    :inventory="inventory"
                    :version="props.version.value"
                    :selected-id="selectedId"
                    :on-item-pointer-down="onItemPointerDown"
                    :on-item-double-click="onQuickItem"
                />
                <ItemDetail v-if="selectedDetail" :def-id="selectedDetail.stack.defId"
                    :key="selectedDetail.instanceId" :placement="selectedDetail.stack.grid" :on-rotate="rotateSelected"
                    :count="selectedDetail.stack.count" :legacy-footprint="selectedDetail.stack.legacyFootprint" :equipped-slot="selectedDetail.equipped?.slotLabel"
                    @close="selectedId = undefined">
                    <span v-if="selectedDetail.overloaded" class="dc-text-warning" role="status">
                        {{ t('play.inventory.overload') }}
                    </span>
                    <button v-if="selectedDetail.equipped" type="button" class="dc-btn dc-btn--primary"
                        data-action="unequip" @click="onUnequipSelected">
                        {{ t('play.inventory.unequip') }}
                    </button>
                    <template v-if="selectedDetail.hands.length">
                        <button v-for="hand in selectedDetail.hands" :key="hand.slot"
                            type="button" class="dc-btn dc-btn--primary" :data-equip-slot="hand.slot"
                            :disabled="hand.disabled" @click="onEquipSelected(hand.slot)">
                            {{ t({key: 'play.inventory.equip_hand', args: [hand.label]}) }}
                        </button>
                    </template>
                    <button
                        v-else-if="!selectedDetail.equipped && selectedDetail.def.equipKind"
                        type="button"
                        class="dc-btn dc-btn--primary"
                        :disabled="selectedDetail.equipSlot === undefined"
                        @click="onEquipSelected(selectedDetail.equipSlot)"
                    >
                        {{ t('play.inventory.equip') }}
                    </button>
                    <button v-if="props.cb.onUse && selectedDetail.def.restoreHealth !== undefined"
                        type="button" class="dc-btn dc-btn--primary" data-action="use"
                        :disabled="props.stats.value !== undefined && props.stats.value.health >= props.stats.value.maxHealth"
                        @click="onUseItem(selectedDetail.instanceId)">
                        {{ t('play.inventory.use') }}
                    </button>
                    <button
                        v-if="!selectedDetail.equipped"
                        type="button"
                        class="dc-btn dc-btn--danger"
                        @pointerdown.stop
                        @click="onDropSelected"
                    >
                        {{ t('play.inventory.drop') }}
                    </button>
                </ItemDetail>
            </div>
        </div>
        <button
            type="button"
            class="dc-btn inv-panel__close"
            @pointerdown.stop
            @click="onCloseClick"
        >
            {{ t('play.container.close') }}
        </button>
    </div>

    <GridPiece
        v-if="dragGhost !== undefined"
        :def="dragGhost.def"
        :rot="dragGhost.rot"
        class="inv-panel__ghost"
        :class="{'is-valid': dragGhost.valid, 'is-invalid': dragGhost.valid === false}"
        :style="dragGhost.style"
    />
    <div v-if="props.cb.onUse" class="dc-panel inv-consumables" :class="{'inv-consumables--assign': props.visible.value}" @pointerdown.stop>
        <span class="dc-dim">{{ props.visible.value ? t('play.inventory.assign_consumable') : consumableHint }}</span>
        <div class="dc-row" role="group" :aria-label="t('play.inventory.consumable_slots')">
            <button v-for="slot in consumableSlots" :key="slot.index"
                type="button" class="dc-btn inv-consumables__slot"
                :class="{'dc-btn--primary': slot.index === activeConsumable}"
                :aria-label="slot.name" :aria-pressed="slot.index === activeConsumable" :title="slot.name"
                @click="selectConsumable(slot.index)" @contextmenu.prevent="clearConsumable(slot.index)">
                <ItemSilhouette v-if="slot.def" :def="slot.def" />
                <span>{{ slot.def ? slot.count : slot.index + 1 }}</span>
            </button>
        </div>
    </div>
</template>

<style scoped>
.inv-consumables {
    position: fixed;
    bottom: var(--dc-space-2);
    left: 50%;
    transform: translateX(-50%);
    z-index: 20;
    padding: var(--dc-space-1);
    text-align: center;
}

.inv-consumables--assign {
    z-index: 61;
}

.inv-consumables__slot {
    width: 3rem;
    height: 3rem;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    align-items: center;
    justify-items: center;
}

.inv-panel {
    position: fixed;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 60;
    width: max-content;
    max-width: 98vw;
    box-sizing: border-box;
    user-select: none;
    padding: var(--dc-space-4);
}

.inv-panel__body {
    display: flex;
    align-items: flex-start;
    gap: var(--dc-space-4);
    overflow: auto;
    max-height: calc(100vh - 180px);
}

.inv-panel__grid-wrap {
    position: relative;
    border: 1px solid var(--dc-border);
    background: var(--dc-bg-0);
    margin-block: auto;
    flex-shrink: 0;
    min-width: min(16rem, 80vw);
    min-height: min(16rem, 60vh);
}

.inv-panel__right {
    margin-block: auto;
}

.inv-panel__preview-host {
    position: relative;
    background: var(--dc-bg-1);
    border-radius: var(--dc-radius-lg);
    cursor: grab;
}

.inv-panel__slots-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

.inv-panel__links {
    width: 100%;
    height: 100%;
    color: var(--dc-gold);
    stroke: currentColor;
    fill: var(--dc-bg-0);
    stroke-opacity: 0.65;
}

.is-highlighted {
    color: var(--dc-gold-bright);
    stroke-width: 2;
    stroke-opacity: 1;
    fill: currentColor;
}

.inv-panel__slot {
    position: absolute;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    transform: translateY(-50%);
    pointer-events: auto;
    cursor: pointer;
    box-sizing: border-box;
    padding: var(--dc-space-1) var(--dc-space-2);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    background: var(--dc-bg-2);
    font: inherit;
    font-size: var(--dc-fs-12);
    color: var(--dc-text-dim);
    line-height: 1.2;
}

.inv-panel__slot-model {
    min-width: 0;
    min-height: 0;
}

.inv-panel__slot.is-filled {
    border-color: var(--dc-border-strong);
    color: var(--dc-gold-bright);
}

.inv-panel__slot:disabled,
.inv-panel__links .is-muted {
    filter: grayscale(1);
    opacity: 0.45;
    cursor: not-allowed;
}

.inv-panel__slot:not(:disabled):hover {
    border-color: var(--dc-gold);
    background: var(--dc-bg-3);
}

.inv-panel__slot-label,
.inv-panel__slot-name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.inv-panel__slot-label {
    font-size: var(--dc-fs-11);
    color: var(--dc-text-dim);
}

.inv-panel__warning {
    font-family: var(--dc-font-body);
    font-size: var(--dc-fs-13);
    letter-spacing: normal;
}

.inv-panel__toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--dc-space-2);
    padding-inline-end: 6em;
}

.inv-panel__close {
    position: absolute;
    top: var(--dc-space-2);
    right: var(--dc-space-3);
}

</style>
