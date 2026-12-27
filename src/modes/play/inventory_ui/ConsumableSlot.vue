<script setup lang="ts">
import type {ItemDef} from '../../../inventory/items.ts'
import ItemSilhouette from './ItemSilhouette.vue'

defineProps<{
    readonly slot: {
        readonly index: number
        readonly def?: ItemDef
        readonly name: string
        readonly count: number
    }
    readonly active: boolean
}>()
</script>

<template>
    <button type="button" class="dc-btn inv-consumables__slot" :class="{'dc-btn--primary': active}"
        :aria-label="slot.name" :aria-pressed="active" :title="slot.name">
        <ItemSilhouette v-if="slot.def" :def="slot.def" />
        <span>{{ slot.def ? slot.count : slot.index + 1 }}</span>
    </button>
</template>

<style scoped>
.inv-consumables__slot {
    position: relative;
    flex: none;
    width: var(--slot-size);
    height: var(--slot-size);
    padding: var(--dc-space-1);
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    align-items: center;
    justify-items: center;
}

.inv-consumables__slot canvas + span {
    position: absolute;
    right: 0;
    bottom: 0;
    padding-inline: var(--dc-space-1);
    background: var(--dc-bg-0);
    border-radius: var(--dc-radius);
}
</style>
