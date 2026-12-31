<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref, watch, type Ref} from 'vue'
import {INVENTORY_CELL_PX, CONSUMABLE_SLOT_COUNT, type EquipSlot, type Placement} from '../../../inventory/types.ts'
import {keyComboToDisplay} from '../../../input/display.ts'
import {getInputRegistry} from '../../../input/registry.ts'
import {layoutSlots, type SlotAnchors} from '../equipment_ui/layout.ts'
import {PREVIEW_WIDTH, PREVIEW_HEIGHT, SLOT_WIDTH} from '../equipment_ui/constants.ts'
import Icon from '../../../ui/icons/Icon.vue'
import ConsumableSlot from './ConsumableSlot.vue'
import ItemDetail from './ItemDetail.vue'
import ItemSilhouette from './ItemSilhouette.vue'
import {INVENTORY_DOUBLE_CLICK_MS} from './constants.ts'
import {useGridDrag} from './drag.ts'
import GridPiece from './GridPiece.vue'
import {equipBodyPartLabelKey, equipSlotKey} from '../../../character/equipment/types.ts'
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

const selectedId = ref<string>()
const gridWrapRef = ref<HTMLDivElement | null>(null)
const page = ref<'bag' | 'gear' | 'stats'>('bag')
const available = ref<DOMRectReadOnly>()
const gridZoom = computed(() => available.value?.width
    ? Math.min(1, available.value.width / (inventory.value.width * INVENTORY_CELL_PX),
        Math.max(0.7, available.value.height / (inventory.value.height * INVENTORY_CELL_PX))) : 1)
let observer: ResizeObserver | undefined
onMounted(() => {
    observer = new ResizeObserver(([entry]) => { available.value = entry.contentRect })
    observer.observe(gridWrapRef.value!)
})
onBeforeUnmount(() => observer?.disconnect())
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
watch([props.visible, inventory], () => {
    resetInteraction()
    page.value = 'bag'
})
watch(page, resetInteraction)

const slotEntries = computed(() => {
    void props.version.value
    void locale.value
    const inv = props.cb.getInventory()
    return layoutSlots(props.cb.getSlots(), props.layoutAnchors.value).map(entry => {
        const {def: slotDef, slot} = entry
        const id = inv.equipment[slot]
        const stack = id !== undefined ? findStack(inv, id) : undefined
        const def = findItemDef(stack?.defId)
        const category = t(ITEM_CATEGORY_LABELS[slotDef.kind])
        const partKey = slotDef.nameKey ?? equipBodyPartLabelKey(slotDef.bodyPart)
        const slotLabel = partKey ? t(partKey) : category
        const label = partKey ? `${category} · ${slotLabel}` : category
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
    if (ev.button !== 0 || (ev.pointerType === 'touch' && !ev.isPrimary)) return
    cancelDetail()
    selectedId.value = undefined
    const grid = {host: gridWrapRef.value, inventory: inventory.value}
    startDrag(ev, instanceId, grid, [grid], (_, placement) => {
        if (props.cb.onMove(instanceId, placement)) bump()
    }, () => {
        if (ev.pointerType === 'touch') selectedId.value = instanceId
        else selectItem(instanceId)
    }, event => {
        // 触屏隐式捕获时 pointerup 的 target 仍是原物品，用实际松手坐标命中槽位。
        const target = document.elementFromPoint(event.clientX, event.clientY) ?? event.target
        const equipment = target instanceof Element ? target.closest<HTMLElement>('[data-slot]') : null
        if (equipment && gridWrapRef.value?.closest('.inv-panel')?.contains(equipment)) {
            const entry = slotEntries.value.find(item => item.slot === equipment.dataset.slot)
            if (entry && props.cb.canEquip(instanceId, entry.slot) && props.cb.onEquip(instanceId, entry.slot)) {
                props.cb.onEquipmentChanged()
                bump()
            }
            return true
        }
        const slot = target instanceof Element ? target.closest<HTMLElement>('[data-consumable-slot]') : null
        if (!slot || !assignHost.value?.contains(slot)) return false
        assignConsumable(Number(slot.dataset.consumableSlot), instanceId)
        return true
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

const consumableHost = props.cb.consumableHost
const assignHost = ref<HTMLElement>()
const activeConsumable = ref(0)
const scrollDirection = ref<'next' | 'prev'>('next')
const slotAt = (offset: number): number =>
    (activeConsumable.value + offset + CONSUMABLE_SLOT_COUNT) % CONSUMABLE_SLOT_COUNT
const hints = ref<string[]>([])
const refreshConsumableHint = (): void => {
    const bindings = getInputRegistry().getBindings()
    hints.value = [bindings.consumable_prev, bindings.use_consumable, bindings.consumable_next]
        .map(combos => combos.map(keyComboToDisplay).join(' / '))
}
watch(inventory, () => { activeConsumable.value = 0 })
const consumableSlots = computed(() => {
    void props.version.value
    void locale.value
    const bag = inventory.value
    return Array.from({length: CONSUMABLE_SLOT_COUNT}, (_, index) => {
        const def = findItemDef(bag.consumableSlots?.[index])
        const name = def ? itemDisplayName(def) : t('play.inventory.empty_item_slot')
        return {index, def, name}
    })
})
const filledConsumables = computed(() => consumableSlots.value.filter(slot => slot.def !== undefined))
watch(filledConsumables, (filled) => {
    if (filled.length > 0 && !filled.some(slot => slot.index === activeConsumable.value)) {
        activeConsumable.value = filled[0].index
    }
}, {immediate: true})
const visibleConsumables = computed(() => {
    const filled = filledConsumables.value
    if (filled.length <= 2) return filled
    const pos = filled.findIndex(slot => slot.index === activeConsumable.value)
    const cur = pos === -1 ? 0 : pos
    return [
        filled[(cur - 1 + filled.length) % filled.length],
        filled[cur],
        filled[(cur + 1) % filled.length],
    ]
})
const selectedConsumable = computed(() => {
    const detail = selectedDetail.value
    if (!props.cb.onUse || !detail?.stack.grid || detail.def.category !== 'consumable') return
    const slots = consumableSlots.value
    const assigned = slots.some(slot => slot.def?.id === detail.def.id)
    const free = slots[activeConsumable.value].def ? slots.find(slot => !slot.def)?.index : activeConsumable.value
    return {assigned, free, id: detail.instanceId}
})
const activateSlot = (index: number) => {
    scrollDirection.value = index === slotAt(-1) ? 'prev' : 'next'
    activeConsumable.value = index
}
// 快捷槽按定义绑定，背包中的堆叠和占格不动。同类物品再次拖放只移动绑定。
const assignConsumable = (index: number, id: string): void => {
    if (!props.visible.value || !props.cb.onUse || !consumableSlots.value[index]) return
    const bag = inventory.value
    const stack = findStack(bag, id)
    if (!stack?.grid || findItemDef(stack.defId)?.category !== 'consumable') return
    const slots = bag.consumableSlots ?? (bag.consumableSlots = Array.from({length: CONSUMABLE_SLOT_COUNT}, () => ''))
    slots.forEach((def, i) => { if (def === stack.defId) slots[i] = '' })
    slots[index] = stack.defId
    activateSlot(index)
    selectedId.value = undefined
    bump()
}
const selectConsumable = (index: number): void => {
    const item = selectedConsumable.value
    if (item) assignConsumable(index, item.id)
    else activateSlot(index)
}
const toggleCarry = (): void => {
    const item = selectedConsumable.value
    if (!item) return
    if (!item.assigned) {
        if (item.free !== undefined) assignConsumable(item.free, item.id)
        return
    }
    const defId = selectedDetail.value?.def.id
    const slots = inventory.value.consumableSlots
    slots?.forEach((def, i) => { if (def === defId) slots[i] = '' })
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
    const filled = filledConsumables.value
    if (filled.length <= 1) return
    scrollDirection.value = delta < 0 ? 'prev' : 'next'
    const pos = filled.findIndex(slot => slot.index === activeConsumable.value)
    const cur = pos === -1 ? 0 : pos
    activeConsumable.value = filled[(cur + delta + filled.length) % filled.length].index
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
    onBeforeUnmount(() => {
        offPrev()
        offNext()
        offUse()
    })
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
    if (e.currentTarget instanceof HTMLButtonElement) e.currentTarget.blur()
}

</script>

<template>
    <div
        v-show="props.visible.value"
        class="dc-panel inv-panel" :data-page="page"
        @pointerdown="selectedId = undefined"
    >
        <div class="dc-panel__title inv-panel__toolbar">
            <span class="inv-title">{{ t('play.inventory.title') }}</span>
            <div class="inv-pages">
                <button v-for="name in (['bag', 'gear', 'stats'] as const)" v-show="name !== 'stats' || props.stats.value"
                    :key="name" type="button" class="dc-btn" :data-page="name" :aria-pressed="page === name"
                    :class="{'dc-btn--primary': page === name}" @click="page = name">
                    {{ t(name === 'stats' ? 'play.inventory.stats' : name === 'bag' ? 'play.touch.bag' : 'play.touch.gear') }}
                </button>
            </div>
            <span v-if="unequipBlocked" class="dc-text-warning inv-panel__warning" role="alert">
                {{ t('play.inventory.unequip_full') }}
            </span>
        </div>
        <div class="inv-panel__body dc-scroll">
            <div class="inv-panel__right">
                <div class="inv-panel__preview-host" :style="{'--preview-width': PREVIEW_WIDTH + 'px', '--preview-height': PREVIEW_HEIGHT + 'px'}">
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
                            class="inv-panel__slot" :data-side="entry.left ? 'left' : 'right'"
                            :class="{'is-filled': entry.id !== undefined}"
                            :style="{
                                left: entry.left ? 0 : `${entry.x}px`, top: `${entry.y}px`,
                                '--slot-width': SLOT_WIDTH + 'px', '--slot-height': `calc(${entry.height}px - var(--dc-space-1))`,
                            }"
                            @pointerenter="hoverSlot = entry.slot"
                            @pointerleave="hoverSlot = undefined"
                            @focus="hoverSlot = entry.slot"
                            @blur="hoverSlot = undefined"
                            @click="selectItem(entry.id)"
                            @dblclick="onQuickUnequip(entry.slot, entry.id)"
                        >
                            <span v-if="!entry.itemDef" class="inv-panel__slot-label"><span>{{ entry.label }}</span><span>{{ entry.slotLabel }}</span></span>
                            <span v-else class="inv-panel__slot-model">
                                <ItemSilhouette :def="entry.itemDef" />
                            </span>
                        </button>
                    </div>
                </div>
                <div v-if="props.cb.onUse" ref="assignHost" class="inv-consumables inv-consumables--assign" role="group"
                    :aria-label="t('play.inventory.consumable_slots')" @pointerdown.stop>
                    <span>{{ t('play.inventory.consumable_slots') }}</span>
                    <ConsumableSlot v-for="slot in consumableSlots" :key="slot.index"
                        :slot="slot" :active="slot.index === activeConsumable" :data-consumable-slot="slot.index"
                        :class="{'is-accepting': dragGhost?.def.category === 'consumable'}"
                        @click="selectConsumable(slot.index)" @contextmenu.prevent="clearConsumable(slot.index)" />
                    <span class="dc-dim">{{ t('play.inventory.assign_consumable') }}</span>
                </div>
            </div>
            <InventoryStatsView v-if="props.stats.value" :stats="props.stats.value" />
            <div ref="gridWrapRef" class="inv-panel__grid-wrap">
                <InventoryGrid :style="{'--grid-zoom': gridZoom}"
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
                    <button v-if="selectedConsumable" type="button" class="dc-btn" data-action="carry"
                        :disabled="!selectedConsumable.assigned && selectedConsumable.free === undefined"
                        @click="toggleCarry">
                        {{ t(selectedConsumable.assigned ? 'play.inventory.cancel_carry' : 'play.inventory.carry') }}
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
    <Teleport v-if="props.cb.onUse && consumableHost && !props.visible.value" :to="consumableHost">
        <button v-if="props.cb.onOpen" class="dc-icon-btn inv-open" type="button" :aria-label="t('input.action.open_inventory')"
            @click="props.cb.onOpen"><Icon name="backpack" size="lg" /></button>
        <div class="dc-panel inv-consumables" :class="{'inv-play': props.cb.onOpen}" @pointerdown.stop>
            <button v-if="props.cb.onOpen" class="play-key inv-use" type="button" :aria-label="t('input.action.use_consumable')"
                :disabled="!consumableSlots[activeConsumable].def" @pointerdown.prevent="useSelectedConsumable">
                <Icon name="item-flask" />
            </button>
            <div class="inv-consumables__controls">
                <TransitionGroup name="slot" tag="div" class="inv-consumables__track"
                    :class="scrollDirection" role="group" :aria-label="t('play.inventory.consumable_slots')">
                    <ConsumableSlot v-for="slot in visibleConsumables" :key="slot.index"
                        :slot="slot" :active="slot.index === activeConsumable"
                        @click="selectConsumable(slot.index)" />
                </TransitionGroup>
                <kbd v-for="(hint, i) in hints" :key="i" :class="['prev-key', 'use-key', 'next-key'][i]">{{ hint }}</kbd>
            </div>
            <div class="inv-consumables__name">{{ consumableSlots[activeConsumable].name }}</div>
        </div>
    </Teleport>
</template>

<style scoped>
.inv-consumables {
    --slot-size: 3rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--dc-space-1);
    padding: var(--dc-space-2);
    font: var(--dc-fs-12) var(--dc-font-body);
    text-align: center;
}

.inv-consumables--assign {
    display: grid;
    grid-template-columns: repeat(8, var(--slot-size));
    justify-items: center;
    justify-content: center;
    gap: var(--dc-space-1);
    flex: none;
    padding: 0;
}

.inv-consumables--assign > span { grid-column: 1 / -1; }

.inv-consumables__controls {
    position: relative;
    margin: var(--dc-space-1) 1rem 0.75rem;
}

.inv-consumables__controls kbd {
    position: absolute;
    pointer-events: none;
    background: var(--dc-bg-0);
    border: 1px solid var(--dc-border-strong);
    border-radius: var(--dc-radius);
    padding: calc(var(--dc-space-1) * 0.25) var(--dc-space-1);
    min-width: 1.25rem;
    box-sizing: border-box;
    white-space: nowrap;
    color: var(--dc-gold-bright);
    font: inherit;
    line-height: 1.3;
    transform: translate(-50%, -50%);
}

.inv-consumables__controls kbd:empty { display: none; }
.prev-key { left: 0; top: 50%; }
.use-key { left: 50%; top: 100%; }
.next-key { left: 100%; top: 50%; }

.inv-consumables__track {
    --step: calc(var(--slot-size) + var(--dc-space-1));
    position: relative;
    display: flex;
    gap: var(--dc-space-1);
    overflow: hidden;
}

.inv-consumables__name { color: var(--dc-gold-bright); }
.inv-consumables__track .slot-leave-active { position: absolute; }
.next .slot-leave-active { left: 0; }
.prev .slot-leave-active { right: 0; }

@media (prefers-reduced-motion: no-preference) {
    .inv-consumables__track .slot-move,
    .inv-consumables__track .slot-enter-active,
    .inv-consumables__track .slot-leave-active {
        transition: transform var(--dc-transition);
    }
    .next .slot-enter-from, .prev .slot-leave-to { transform: translateX(var(--step)); }
    .prev .slot-enter-from, .next .slot-leave-to { transform: translateX(calc(-1 * var(--step))); }
}

.inv-panel {
    position: fixed;
    inset: var(--dc-edge-top) var(--dc-edge-right) var(--dc-edge-bottom) var(--dc-edge-left);
    margin: auto;
    height: fit-content;
    max-height: var(--dc-usable-height);
    max-width: var(--dc-usable-width);
    z-index: 60;
    width: max-content;
    box-sizing: border-box;
    user-select: none;
    padding: var(--dc-space-4);
}

.inv-panel__body {
    display: flex;
    align-items: flex-start;
    gap: var(--dc-space-4);
    overflow: auto;
    max-height: calc(var(--dc-usable-height) - 5.25rem);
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
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--dc-space-2);
    margin-block: auto;
}

.inv-panel__preview-host {
    width: var(--preview-width);
    height: var(--preview-height);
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
    width: var(--slot-width);
    height: var(--slot-height);
    position: absolute;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    align-items: center;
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
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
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

.inv-panel__slot-label {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--dc-fs-11);
    color: var(--dc-text-dim);
    text-align: center;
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


.inv-panel__slot-label > :last-child, .inv-pages, .inv-open, .inv-use { display: none; }
@media (pointer: coarse) {
    .inv-open {
        display: inline-flex;
        pointer-events: auto;
        border-radius: 50%;
        position: fixed;
        top: var(--dc-edge-top);
        left: var(--dc-edge-left);
        background: var(--dc-bg-1);
        color: var(--dc-gold-bright);
        touch-action: manipulation;
    }
    .inv-play {
        --slot-size: 2.15rem;
        display: grid;
        position: absolute;
        right: 0;
        bottom: 100%;
        pointer-events: auto;
        padding: var(--dc-space-1);
        gap: var(--dc-space-1);
        touch-action: manipulation;
    }
    .inv-play .inv-consumables__controls { margin: 0; }
    .inv-consumables__controls kbd, .inv-consumables--assign .dc-dim { display: none; }
    .inv-use {
        display: grid;
        grid-column: 2;
        grid-row: 1 / 3;
        margin-inline-start: var(--dc-space-1);
    }
    .inv-play .inv-use:disabled { opacity: 0.62; }
    .inv-play .inv-use:active:not(:disabled) { background: var(--dc-red); }
    .inv-play .inv-consumables__name {
        grid-column: 1;
        max-width: calc(3 * var(--slot-size));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}

/* 小屏用页签保留全部操作，快捷槽始终可见，详情相对面板定位。 */
@media (max-width: 80em), (max-height: 43em) {
    .inv-panel {
        z-index: 210;
        width: min(64rem, var(--dc-usable-width));
        height: min(44rem, var(--dc-usable-height));
        padding: var(--dc-space-2);
        display: flex;
        flex-direction: column;
        gap: var(--dc-space-2);
        touch-action: manipulation;
    }
    .inv-panel__toolbar { padding: 0 5rem var(--dc-space-1) 0; margin: 0; flex: none; }
    .inv-title, .inv-consumables--assign > span, .inv-panel__links { display: none; }
    .inv-pages { display: flex; gap: var(--dc-space-1); }
    .inv-pages button, .inv-panel__close { padding-inline: var(--dc-space-2); white-space: nowrap; }
    .inv-panel__close { right: var(--dc-space-2); }
    .inv-panel__body {
        flex: 1;
        min-height: 0;
        max-height: none;
        display: grid;
        grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        gap: var(--dc-space-1);
        align-items: stretch;
        overflow: hidden;
        scrollbar-gutter: auto;
    }
    .inv-panel__body > .inv-stats, .inv-panel__right, .inv-panel__grid-wrap {
        grid-area: 1 / 1;
        margin: 0;
        min-width: 0;
        min-height: 0;
        overflow: auto;
        scrollbar-gutter: stable;
        overscroll-behavior: contain;
    }
    .inv-panel__body > .inv-stats { padding: var(--dc-space-2); }
    .inv-panel__grid-wrap {
        position: static;
        max-width: 32rem;
        width: 100%;
        justify-self: center;
        box-sizing: border-box;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        align-items: safe center;
        height: 100%;
        background: none;
        border: 0;
    }
    .inv-panel__grid-wrap :deep(.inv-grid) { margin-inline: auto; zoom: var(--grid-zoom); }
    .inv-consumables--assign {
        --slot-size: min(2.5rem, (var(--dc-usable-width) - 3.5rem) / 8);
        flex: none;
    }
    .inv-panel__right { justify-content: flex-start; gap: var(--dc-space-2); }
    .inv-panel__preview-host { width: 100%; height: auto; flex: 1 0 auto; container-type: size; }
    .inv-panel__preview-host > :deep(canvas) {
        position: absolute;
        inset: 0;
        margin: auto;
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
    }
    .inv-panel__slots-layer {
        position: relative;
        display: grid;
        grid-template-columns: 30% 1fr 30%;
        grid-auto-flow: dense;
        gap: var(--dc-space-1);
    }
    .inv-panel__slot {
        position: static;
        transform: none;
        width: 100%;
        height: clamp(var(--dc-control-height), (100cqh - 4 * var(--dc-space-1)) / 5, 3.45rem);
        padding: var(--dc-space-half);
        grid-column: 1;
        grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        align-items: center;
        text-align: center;
    }
    .inv-panel__slot-label > :first-child { display: none; }
    .inv-panel__slot-label > :last-child { display: inline; }
    .inv-panel__slot[data-side=right] { grid-column: 3; }
    .inv-panel__slot-model { width: 100%; height: 100%; }
    .inv-panel__slot[data-kind=limb] .inv-panel__slot-label > :first-child { display: inline; }
    .inv-panel__slot[data-kind=limb] .inv-panel__slot-label > :last-child { display: none; }
    .inv-panel__grid-wrap :deep(.inv-panel__detail) {
        top: calc(50% - 1.45rem);
        max-height: calc(100% - 4.2rem);
        width: min(25rem, 96%);
        padding: var(--dc-space-2);
    }
    .inv-panel__grid-wrap :deep(.inv-panel__detail-actions .dc-btn) { padding-inline: var(--dc-space-2); }
    .grid-piece.inv-panel__ghost { z-index: 220; }
    .inv-panel:not([data-page=stats]) .inv-stats,
    .inv-panel[data-page=stats] .inv-panel__right { display: none; }
}
@media (max-width: 40em), (orientation: portrait) and (max-width: 55em) {
    .inv-panel { height: min(48rem, var(--dc-usable-height)); }
    .inv-consumables--assign {
        --slot-size: min(2.5rem, (var(--dc-usable-width) - 3.5rem) / 4);
        grid-template-columns: repeat(4, var(--slot-size));
    }
    .inv-panel:not([data-page=gear]) .inv-panel__right { display: none; }
    .inv-panel:not([data-page=bag]) .inv-panel__grid-wrap { display: contents; }
    .inv-panel:not([data-page=bag]) :deep(.inv-grid) { display: none; }
}
@media (width > 40em) and (orientation: landscape) and (max-width: 80em),
       (width > 40em) and (max-height: 43em), (55em < width <= 80em) {
    .inv-panel__body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    .inv-panel__grid-wrap { grid-column: 2; }
    .inv-pages button[data-page=bag] { display: none; }
    .inv-title { display: inline; }
    .inv-panel[data-page=bag] .inv-pages button[data-page=gear] { background: var(--dc-red); color: var(--dc-text); }
}


@media (orientation: portrait) and (max-width: 55em) and (min-height: 40em) {
    .inv-panel:not([data-page=stats]) .inv-panel__body:has(.inv-stats) {
        grid-template-rows: minmax(0, 1.2fr) minmax(0, 1fr);
    }
    .inv-panel:not([data-page=stats]) .inv-panel__body > .inv-stats {
        display: block;
        grid-row: 2;
    }
}

@media (pointer: coarse) and (min-aspect-ratio: 5/3) and (min-width: 40em),
       (pointer: coarse) and (orientation: landscape) and (min-width: 52em) {
    .inv-play { bottom: 0; right: calc(100% + var(--dc-space-1)); }
}
</style>
