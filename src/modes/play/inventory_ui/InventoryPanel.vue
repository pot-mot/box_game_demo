<script setup lang="ts">
import {computed, onBeforeUnmount, ref, type Ref} from 'vue'
import type {EquipSlot, Placement} from '../../../inventory/types.ts'
import {INVENTORY_CELL_PX} from '../../../inventory/types.ts'
import {equipSlotKey} from '../../../character/equipment/types.ts'
import {findItemDef, itemDisplayDescription, itemDisplayName} from '../../../inventory/items.ts'
import {findStack} from '../../../inventory/inventory.ts'
import {useI18n} from '../../../i18n/vue.ts'
import type {InventoryPanelCallbacks} from './panel.ts'
import InventoryGrid from './InventoryGrid.vue'

/** 部位 → 环绕预览的显示锚点（仅表现层；不同体形共用同一套身体部位语义） */
const SLOT_ANCHORS: Record<string, {readonly left: string; readonly top: string}> = {
    head: {left: '50%', top: '2%'},
    chest: {left: '2%', top: '45%'},
    torso: {left: '2%', top: '45%'},
    body: {left: '50%', top: '55%'},
    main_hand: {left: '78%', top: '38%'},
    off_hand: {left: '2%', top: '72%'},
    arms: {left: '78%', top: '62%'},
    legs: {left: '50%', top: '88%'},
    tail: {left: '88%', top: '78%'},
    claw: {left: '12%', top: '82%'},
    hooves: {left: '12%', top: '82%'},
    wing_claw: {left: '12%', top: '62%'},
    wing: {left: '88%', top: '52%'},
    breath: {left: '22%', top: '22%'},
}

const props = defineProps<{
    readonly cb: InventoryPanelCallbacks
    readonly visible: Ref<boolean>
    readonly version: Ref<number>
    readonly onRequestClose: () => void
    readonly onRegisterHosts: (hosts: {readonly rightColumn: HTMLElement; readonly previewHost: HTMLElement; readonly slotsLayer: HTMLElement}) => void
}>()

const {locale, t} = useI18n()

const selectedId = ref<string | undefined>(undefined)
const gridWrapRef = ref<HTMLDivElement | null>(null)
const rightColumnRef = ref<HTMLDivElement | null>(null)
const previewHostRef = ref<HTMLDivElement | null>(null)
const slotsLayerRef = ref<HTMLDivElement | null>(null)

const registerHostsOnce = (): void => {
    if (rightColumnRef.value !== null && previewHostRef.value !== null && slotsLayerRef.value !== null) {
        props.onRegisterHosts({
            rightColumn: rightColumnRef.value,
            previewHost: previewHostRef.value,
            slotsLayer: slotsLayerRef.value,
        })
    }
}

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
    return props.cb.getSlots().map(slotDef => {
        const slot = equipSlotKey(slotDef.kind, slotDef.bodyPart)
        const id = inv.equipment[slot]
        const stack = id !== undefined ? findStack(inv, id) : undefined
        const def = stack !== undefined ? findItemDef(stack.defId) : undefined
        const anchor = SLOT_ANCHORS[slotDef.bodyPart] ?? {left: '50%', top: '50%'}
        const slotLabel = slotDef.nameKey !== undefined ? t(slotDef.nameKey) : slotDef.bodyPart
        const itemLabel = def === undefined ? '—' : itemDisplayName(def)
        return {
            slot,
            kind: slotDef.kind,
            bodyPart: slotDef.bodyPart,
            id,
            anchor,
            text: `${slotLabel}: ${itemLabel}`,
        }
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

interface DragGhost {
    readonly left: number
    readonly top: number
    readonly width: number
    readonly height: number
}

interface ActiveDrag {
    readonly instanceId: string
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

const startDrag = (ev: PointerEvent, instanceId: string): void => {
    const gridWrap = gridWrapRef.value
    if (gridWrap === null) return
    const stack = findStack(props.cb.getInventory(), instanceId)
    if (stack?.grid === undefined) return
    endDrag()

    const rect = gridWrap.getBoundingClientRect()
    const start = stack.grid
    const offsetX = ev.clientX - rect.left - start.x * INVENTORY_CELL_PX
    const offsetY = ev.clientY - rect.top - start.y * INVENTORY_CELL_PX

    const ghostSize = (): {width: number; height: number} => {
        const def = findItemDef(findStack(props.cb.getInventory(), instanceId)?.defId ?? '')
        return {
            width: (def?.shape[0].length ?? 1) * INVENTORY_CELL_PX,
            height: (def?.shape.length ?? 1) * INVENTORY_CELL_PX,
        }
    }

    const updateGhostPos = (clientX: number, clientY: number): void => {
        const {width, height} = ghostSize()
        dragGhost.value = {
            left: clientX - offsetX,
            top: clientY - offsetY,
            width,
            height,
        }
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
        rot: start.rot,
        offsetX,
        offsetY,
        cleanup,
    }
    activeDrag = dragObj

    const onUp = (e: PointerEvent): void => {
        if (activeDrag !== dragObj) {
            cleanup()
            return
        }
        const r = gridWrap.getBoundingClientRect()
        const x = Math.round((e.clientX - r.left - dragObj.offsetX) / INVENTORY_CELL_PX)
        const y = Math.round((e.clientY - r.top - dragObj.offsetY) / INVENTORY_CELL_PX)
        props.cb.onMove(instanceId, {x, y, rot: dragObj.rot as Placement['rot']})
        endDrag()
        bump()
    }

    updateGhostPos(ev.clientX, ev.clientY)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey)
}

const onItemPointerDown = (ev: PointerEvent, instanceId: string): void => {
    ev.stopPropagation()
    selectedId.value = instanceId
    startDrag(ev, instanceId)
}

const onSlotClick = (slot: EquipSlot, equippedId: string | undefined): void => {
    if (equippedId !== undefined && props.cb.onUnequip(slot)) {
        props.cb.onEquipmentChanged()
        bump()
    }
}

const onSlotPointerUp = (ev: PointerEvent, slot: EquipSlot): void => {
    const dragId = activeDrag?.instanceId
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
    selectedId.value = undefined
    bump()
}

const onCloseClick = (e: MouseEvent): void => {
    props.onRequestClose()
    ;(e.currentTarget as HTMLButtonElement | null)?.blur()
}

onBeforeUnmount(() => {
    endDrag()
})

defineExpose({endDrag, registerHostsOnce})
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
        <div class="inv-panel__body">
            <div ref="gridWrapRef" class="inv-panel__grid-wrap">
                <InventoryGrid
                    :inventory="inventory"
                    :version="props.version.value"
                    :selected-id="selectedId"
                    :on-item-pointer-down="onItemPointerDown"
                />
            </div>
            <div ref="rightColumnRef" class="inv-panel__right">
                <div ref="previewHostRef" class="inv-panel__preview-host">
                    <div ref="slotsLayerRef" class="inv-panel__slots-layer">
                        <div
                            v-for="entry in slotEntries"
                            :key="entry.slot"
                            :data-slot="entry.slot"
                            :data-kind="entry.kind"
                            :data-body-part="entry.bodyPart"
                            :title="entry.text"
                            class="inv-panel__slot"
                            :style="{left: entry.anchor.left, top: entry.anchor.top}"
                            @click="onSlotClick(entry.slot, entry.id)"
                            @pointerup="onSlotPointerUp($event, entry.slot)"
                        >
                            {{ entry.text }}
                        </div>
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
                        :disabled="selectedDetail.equipped"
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

    <div
        v-if="dragGhost !== undefined"
        class="inv-panel__ghost"
        :style="{
            left: `${dragGhost.left}px`,
            top: `${dragGhost.top}px`,
            width: `${dragGhost.width}px`,
            height: `${dragGhost.height}px`,
        }"
    />
</template>

<style scoped>
.inv-panel {
    position: fixed;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 60;
    user-select: none;
    padding: var(--dc-space-4);
}

.inv-panel__body {
    display: flex;
    gap: var(--dc-space-4);
}

.inv-panel__grid-wrap {
    position: relative;
    border: 1px solid var(--dc-border);
    background: color-mix(in srgb, var(--dc-bg-0) 55%, transparent);
}

.inv-panel__right {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
    min-width: 240px;
}

.inv-panel__preview-host {
    position: relative;
    width: 240px;
    height: 300px;
    align-self: center;
}

.inv-panel__slots-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

.inv-panel__slot {
    position: absolute;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    cursor: pointer;
    width: 110px;
    padding: var(--dc-space-1) 6px;
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    background: color-mix(in srgb, var(--dc-bg-0) 70%, transparent);
    font-size: var(--dc-fs-11);
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.inv-panel__detail {
    border-top: 1px solid var(--dc-border);
    margin-top: 10px;
    padding-top: var(--dc-space-2);
    min-height: 60px;
}

.inv-panel__detail-title {
    font-weight: 700;
}

.inv-panel__detail-actions {
    display: flex;
    gap: var(--dc-space-2);
    margin-top: 6px;
}

.inv-panel__close {
    position: absolute;
    top: 10px;
    right: var(--dc-space-3);
}

.inv-panel__ghost {
    position: fixed;
    pointer-events: none;
    z-index: 70;
    background: color-mix(in srgb, var(--dc-gold) 50%, transparent);
    border: 1px solid var(--dc-gold);
    border-radius: var(--dc-radius-sm);
}
</style>
