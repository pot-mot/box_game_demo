<script setup lang="ts">
import {computed} from 'vue'
import type {InventoryState} from '../../../inventory/types.ts'
import {INVENTORY_CELL_PX} from '../../../inventory/types.ts'
import {findItemDef, itemDisplayName, itemStackLabel, itemWithFootprint} from '../../../inventory/items.ts'
import {useI18n} from '../../../i18n/vue.ts'
import GridPiece from './GridPiece.vue'

const props = defineProps<{
    readonly inventory: InventoryState
    readonly version: number
    readonly selectedId?: string
    readonly onItemPointerDown: (ev: PointerEvent, instanceId: string) => void
    readonly onItemDoubleClick?: (instanceId: string) => void
}>()

const {locale} = useI18n()

const cells = computed(() => {
    void props.version
    const inv = props.inventory
    const out: Array<{readonly key: string; readonly left: number; readonly top: number}> = []
    for (let y = 0; y < inv.height; y++) {
        for (let x = 0; x < inv.width; x++) {
            out.push({key: `${x}-${y}`, left: x * INVENTORY_CELL_PX, top: y * INVENTORY_CELL_PX})
        }
    }
    return out
})

const items = computed(() => {
    void props.version
    void locale.value
    const out = []
    for (const stack of props.inventory.stacks) {
        if (stack.grid === undefined) continue
        const def = findItemDef(stack.defId)
        if (def === undefined) continue
        const name = itemDisplayName(def)
        out.push({
            instanceId: stack.instanceId,
            left: stack.grid.x * INVENTORY_CELL_PX,
            top: stack.grid.y * INVENTORY_CELL_PX,
            def: itemWithFootprint(def, stack.legacyFootprint),
            rot: stack.grid.rot,
            title: itemStackLabel(name, stack.count),
            name,
            count: stack.count,
        })
    }
    return out
})
</script>

<template>
    <div
        class="inv-grid"
        :style="{
            width: `${props.inventory.width * INVENTORY_CELL_PX}px`,
            height: `${props.inventory.height * INVENTORY_CELL_PX}px`,
        }"
    >
        <div
            v-for="cell in cells"
            :key="cell.key"
            class="inv-grid__cell"
            :style="{
                left: `${cell.left}px`,
                top: `${cell.top}px`,
                width: `${INVENTORY_CELL_PX}px`,
                height: `${INVENTORY_CELL_PX}px`,
            }"
        />
        <GridPiece
            :def="item.def"
            :rot="item.rot"
            v-for="item in items"
            :key="item.instanceId"
            :data-instance-id="item.instanceId"
            :title="item.title"
            class="inv-grid__item"
            :class="{'is-selected': props.selectedId === item.instanceId}"
            :style="{
                left: `${item.left}px`,
                top: `${item.top}px`,
            }"
            @pointerdown="props.onItemPointerDown($event, item.instanceId)"
            @dblclick="props.onItemDoubleClick?.(item.instanceId)"
        >
            <div class="inv-grid__label">
                {{ item.name }}
            </div>
            <div v-if="item.count > 1" class="inv-grid__count">
                {{ item.count }}
            </div>
        </GridPiece>
    </div>
</template>

<style scoped>
.inv-grid {
    position: relative;
}

.inv-grid__cell {
    position: absolute;
    border: 1px solid var(--dc-border);
    box-sizing: border-box;
}

.inv-grid__item {
    position: absolute;
    cursor: grab;
}
.inv-grid__label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
}

.inv-grid__count {
    position: absolute;
    right: 1px;
    top: 1px;
    min-width: 0.75rem;
    padding: 0 var(--dc-space-1);
    box-sizing: border-box;
    font-size: var(--dc-fs-10);
    font-weight: 700;
    line-height: 1.3;
    text-align: center;
    color: var(--dc-gold-bright);
    background: var(--dc-overlay);
    border-radius: var(--dc-radius-sm);
    pointer-events: none;
}
</style>
