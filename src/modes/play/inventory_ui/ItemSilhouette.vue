<script setup lang="ts">
import {computed} from 'vue'
import type {ItemDef} from '../../../inventory/items.ts'
import {itemSilhouette} from './silhouette.ts'

const props = defineProps<{readonly def: ItemDef}>()
const profile = computed(() => itemSilhouette(props.def))
</script>

<template>
    <svg class="item-silhouette" :viewBox="profile.viewBox" aria-hidden="true">
        <path :d="profile.path" fill="currentColor" />
    </svg>
</template>

<style scoped>
.item-silhouette {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
}
</style>
