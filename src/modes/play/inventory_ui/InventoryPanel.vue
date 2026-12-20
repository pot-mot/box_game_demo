<script setup lang="ts">
import {computed, ref, type ShallowRef, type Ref} from 'vue'
import type {EquipSlot} from '../../../inventory/types.ts'
import {layoutSlots, type SlotAnchors} from '../equipment_ui/layout.ts'
import {PREVIEW_WIDTH, PREVIEW_HEIGHT, SLOT_WIDTH} from '../equipment_ui/constants.ts'
import {ITEM_CATEGORY_LABELS} from '../../../inventory/items.ts'
import {useGridDrag} from './drag.ts'
import GridPiece from './GridPiece.vue'
import {equipSlotKey} from '../../../character/equipment/types.ts'
import {findItemDef, itemDisplayDescription, itemDisplayName} from '../../../inventory/items.ts'
import {findStack} from '../../../inventory/inventory.ts'
import {useI18n} from '../../../i18n/vue.ts'
import type {InventoryPanelCallbacks} from './panel.ts'
import InventoryGrid from './InventoryGrid.vue'

const props = defineProps<{
    readonly cb: InventoryPanelCallbacks
    readonly visible: Ref<boolean>
    readonly version: Ref<number>
    readonly onRequestClose: () => void
    readonly anchors: ShallowRef<SlotAnchors>
}>()

const {locale, t} = useI18n()

const selectedId = ref<string | undefined>(undefined)
const gridWrapRef = ref<HTMLDivElement | null>(null)
const hoverSlot = ref<EquipSlot>()
const bump = (): void => {
    props.version.value += 1
}

const inventory = computed(() => {
    void props.version.value
    return props.cb.getInventory()
})

const slotEntries = computed(() => {
    void props.version.value
    void locale.value
    const inv = props.cb.getInventory()
    return layoutSlots(props.cb.getSlots(), props.anchors.value).map(entry => {
        const {def: slotDef, slot} = entry
        const id = inv.equipment[slot]
        const stack = id !== undefined ? findStack(inv, id) : undefined
        const def = findItemDef(stack?.defId)
        const slotLabel = slotDef.nameKey !== undefined ? t(slotDef.nameKey) : slotDef.bodyPart
        const label = `${t(ITEM_CATEGORY_LABELS[slotDef.kind])} · ${slotLabel}`
        const item = def === undefined ? '—' : itemDisplayName(def)
        return {...entry, id, label, item, text: `${label}: ${item}`}
    })
})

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
    const equipped = Object.values(inv.equipment).includes(stack.instanceId)
    return {
        instanceId: stack.instanceId,
        title: `${itemDisplayName(def)} ×${stack.count}`,
        desc: itemDisplayDescription(def),
        equipped,
        equipSlot: def.equipKind !== undefined && def.equipSlot !== undefined
            ? equipSlotKey(def.equipKind, def.equipSlot)
            : undefined,
    }
})

const {dragGhost, startDrag, endDrag} = useGridDrag(props.visible)
const onItemPointerDown = (ev: PointerEvent, instanceId: string): void => {
    ev.stopPropagation()
    selectedId.value = instanceId
    const grid = {host: gridWrapRef.value, inventory: inventory.value}
    startDrag(ev, instanceId, grid, [grid], (_, placement) => {
        if (props.cb.onMove(instanceId, placement)) bump()
    })
}

const onSlotClick = (slot: EquipSlot, equippedId: string | undefined): void => {
    if (equippedId !== undefined && props.cb.onUnequip(slot)) {
        props.cb.onEquipmentChanged()
        bump()
    }
}

const onSlotPointerUp = (ev: PointerEvent, slot: EquipSlot): void => {
    const dragId = dragGhost.value?.instanceId
    if (dragId === undefined) return
    ev.stopPropagation()
    const ok = props.cb.onEquip(dragId, slot)
    endDrag()
    if (ok) props.cb.onEquipmentChanged()
    bump()
}

const onEquipSelected = (): void => {
    const d = selectedDetail.value
    if (d === undefined || d.equipSlot === undefined) return
    if (props.cb.onEquip(d.instanceId, d.equipSlot)) {
        props.cb.onEquipmentChanged()
        bump()
    }
}

const onDropSelected = (): void => {
    const d = selectedDetail.value
    if (d === undefined) return
    props.cb.onDrop(d.instanceId)
    if (d.equipped) props.cb.onEquipmentChanged()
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
        <div class="dc-panel__title">
            {{ t('play.inventory.title') }}
        </div>
        <div class="inv-panel__body dc-scroll">
            <div ref="gridWrapRef" class="inv-panel__grid-wrap">
                <InventoryGrid
                    :inventory="inventory"
                    :version="props.version.value"
                    :selected-id="selectedId"
                    :on-item-pointer-down="onItemPointerDown"
                />
            </div>
            <div class="inv-panel__right">
                <div class="inv-panel__preview-host" :style="{width: `${PREVIEW_WIDTH}px`, height: `${PREVIEW_HEIGHT}px`}">
                    <div class="inv-panel__slots-layer">
                        <svg class="inv-panel__links" aria-hidden="true">
                            <template v-for="entry in slotEntries" :key="entry.slot">
                                <g v-if="entry.point" :class="{'is-highlighted': hoverSlot === entry.slot}">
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
                            class="inv-panel__slot"
                            :class="{'is-filled': entry.id !== undefined}"
                            :style="{left: entry.left ? 0 : `${entry.x}px`, top: `${entry.y}px`, width: `${SLOT_WIDTH}px`}"
                            @pointerenter="hoverSlot = entry.slot"
                            @pointerleave="hoverSlot = undefined"
                            @focus="hoverSlot = entry.slot"
                            @blur="hoverSlot = undefined"
                            @click="onSlotClick(entry.slot, entry.id)"
                            @pointerup="onSlotPointerUp($event, entry.slot)"
                        >
                            <span class="inv-panel__slot-label">{{ entry.label }}</span>
                            <span class="inv-panel__slot-name">{{ entry.item }}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
        <div class="inv-panel__detail">
            <template v-if="selectedDetail !== undefined">
                <div class="inv-panel__detail-title">
                    {{ selectedDetail.title }}
                </div>
                <div class="dc-dim">
                    {{ selectedDetail.desc }}
                </div>
                <div class="inv-panel__detail-actions">
                    <button
                        type="button"
                        class="dc-btn dc-btn--primary"
                        :disabled="selectedDetail.equipped || selectedDetail.equipSlot === undefined"
                        @pointerdown.stop
                        @click="onEquipSelected"
                    >
                        {{ selectedDetail.equipped ? t('play.inventory.equipped') : t('play.inventory.equip') }}
                    </button>
                    <button
                        type="button"
                        class="dc-btn dc-btn--danger"
                        @pointerdown.stop
                        @click="onDropSelected"
                    >
                        {{ t('play.inventory.drop') }}
                    </button>
                </div>
            </template>
            <template v-else>
                {{ t('play.inventory.detail_hint') }}
            </template>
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
    line-height: 1.4;
}

.inv-panel__slot.is-filled {
    border-color: var(--dc-border-strong);
    color: var(--dc-gold-bright);
}

.inv-panel__slot:hover {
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

.inv-panel__detail {
    border-top: 1px solid var(--dc-border);
    margin-top: var(--dc-space-3);
    padding-top: var(--dc-space-2);
    min-height: 84px;
}

.inv-panel__detail-title {
    font-weight: 700;
}

.inv-panel__detail-actions {
    display: flex;
    gap: var(--dc-space-2);
    margin-top: var(--dc-space-2);
}

.inv-panel__close {
    position: absolute;
    top: var(--dc-space-2);
    right: var(--dc-space-3);
}

</style>
