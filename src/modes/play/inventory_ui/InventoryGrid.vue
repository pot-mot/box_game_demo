<script setup lang="ts">
import {computed} from 'vue'
import type {InventoryState} from '../../../inventory/types.ts'
import {INVENTORY_CELL_PX} from '../../../inventory/types.ts'
import {findItemDef, itemDisplayName} from '../../../inventory/items.ts'
import {useI18n} from '../../../i18n/vue.ts'
import Icon from '../../../ui/icons/Icon.vue'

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
    const out: Array<{
        readonly instanceId: string
        readonly left: number
        readonly top: number
        readonly width: number
        readonly height: number
        readonly title: string
        readonly name: string
        readonly count: number
        readonly icon: ReturnType<typeof findItemDef> extends infer D ? D extends {icon: infer I} ? I : never : never
        readonly iconPx: number
    }> = []
    for (const stack of props.inventory.stacks) {
        if (stack.grid === undefined) continue
        const def = findItemDef(stack.defId)
        if (def === undefined) continue
        const w = def.shape[0].length * INVENTORY_CELL_PX
        const h = def.shape.length * INVENTORY_CELL_PX
        const name = itemDisplayName(def)
        const iconPx = Math.round(Math.min(def.shape[0].length, def.shape.length) * INVENTORY_CELL_PX * 0.56)
        out.push({
            instanceId: stack.instanceId,
            left: stack.grid.x * INVENTORY_CELL_PX,
            top: stack.grid.y * INVENTORY_CELL_PX,
            width: w,
            height: h,
            title: `${name} ×${stack.count}`,
            name,
            count: stack.count,
            icon: def.icon,
            iconPx,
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
        <div
            v-for="item in items"
            :key="item.instanceId"
            :data-instance-id="item.instanceId"
            :title="item.title"
            class="inv-grid__item"
            :class="{'is-selected': props.selectedId === item.instanceId}"
            :style="{
                left: `${item.left}px`,
                top: `${item.top}px`,
                width: `${item.width}px`,
                height: `${item.height}px`,
            }"
            @pointerdown="props.onItemPointerDown($event, item.instanceId)"
            @dblclick="props.onItemDoubleClick?.(item.instanceId)"
        >
            <Icon
                :name="item.icon"
                class="inv-grid__icon"
                :style="{width: `${item.iconPx}px`, height: `${item.iconPx}px`}"
            />
            <div class="inv-grid__label">
                {{ item.name }}
            </div>
            <div v-if="item.count > 1" class="inv-grid__count">
                {{ item.count }}
            </div>
        </div>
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
    overflow: hidden;
    background: color-mix(in srgb, var(--dc-gold) 12%, transparent);
    border-radius: var(--dc-radius-sm);
}

.inv-grid__item.is-selected {
    outline: 2px solid var(--dc-gold);
}

.inv-grid__icon {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    color: var(--dc-gold-bright);
}

.inv-grid__label {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 1px;
    padding: 0 2px;
    font-size: var(--dc-fs-10);
    line-height: 1.15;
    text-align: center;
    color: var(--dc-text);
    text-shadow: 0 1px 2px var(--dc-overlay);
    pointer-events: none;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.inv-grid__count {
    position: absolute;
    right: 1px;
    top: 1px;
    min-width: 12px;
    padding: 0 2px;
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
