<script setup lang="ts">
import {computed, ref, watch, type Ref} from 'vue'
import type {EquipSlot, Placement} from '../../../inventory/types.ts'
import {layoutSlots, type SlotAnchors} from '../equipment_ui/layout.ts'
import {PREVIEW_WIDTH, PREVIEW_HEIGHT, SLOT_WIDTH} from '../equipment_ui/constants.ts'
import ItemDetail from './ItemDetail.vue'
import ItemSilhouette from './ItemSilhouette.vue'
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
const resetInteraction = () => {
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
    selectedId.value = undefined
    const grid = {host: gridWrapRef.value, inventory: inventory.value}
    startDrag(ev, instanceId, grid, [grid], (_, placement) => {
        if (props.cb.onMove(instanceId, placement)) bump()
    }, () => {
        selectedId.value = instanceId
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
                            @click="selectedId = entry.id"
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
                />
                <ItemDetail v-if="selectedDetail" :def-id="selectedDetail.stack.defId"
                    :key="selectedDetail.instanceId" :placement="selectedDetail.stack.grid" :on-rotate="rotateSelected"
                    :count="selectedDetail.stack.count" :equipped-slot="selectedDetail.equipped?.slotLabel"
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
                        v-else-if="!selectedDetail.equipped"
                        type="button"
                        class="dc-btn dc-btn--primary"
                        :disabled="selectedDetail.equipSlot === undefined"
                        @click="onEquipSelected(selectedDetail.equipSlot)"
                    >
                        {{ t('play.inventory.equip') }}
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
</template>

<style scoped>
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
