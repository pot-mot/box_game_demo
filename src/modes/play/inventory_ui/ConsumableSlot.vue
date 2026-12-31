<script setup lang="ts">
import type {ItemDef} from '../../../inventory/items.ts'
import ItemSilhouette from './ItemSilhouette.vue'

defineProps<{
    readonly slot: {
        readonly index: number
        readonly def?: ItemDef
        readonly name: string
    }
    readonly active: boolean
}>()
</script>

<template>
    <button type="button" class="dc-btn inv-consumables__slot" :class="{'is-active': active}"
        :aria-label="slot.name" :aria-pressed="active" :title="slot.name">
        <ItemSilhouette v-if="slot.def" :def="slot.def" />
    </button>
</template>

<style scoped>
.inv-consumables__slot {
    position: relative;
    flex: none;
    width: var(--slot-size);
    height: var(--slot-size);
    min-height: 0;
    padding: var(--dc-space-1);
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    align-items: center;
    justify-items: center;
}

.inv-consumables__slot.is-active {
    border-color: var(--dc-gold-bright);
    outline: 2px solid var(--dc-gold-bright);
    outline-offset: 1px;
}

.inv-consumables__slot.is-accepting:hover {
    border-color: var(--dc-gold);
    outline: 2px solid var(--dc-gold);
}
</style>
