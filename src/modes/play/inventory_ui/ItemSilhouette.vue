<script setup lang="ts">
import {ref, watchPostEffect} from 'vue'
import type {ItemDef} from '../../../inventory/items.ts'
import {bindItemView} from './item_view.ts'

const props = defineProps<{readonly def: ItemDef; readonly rotatable?: boolean}>()
const canvas = ref<HTMLCanvasElement>()
watchPostEffect(onCleanup => {
    if (canvas.value) onCleanup(bindItemView(canvas.value, props.def, props.rotatable))
})
</script>

<template>
    <canvas ref="canvas" class="item-silhouette" :class="{'is-rotatable': rotatable}" :data-model="def.id" aria-hidden="true" />
</template>

<style scoped>
.item-silhouette {
    display: block;
    object-fit: contain;
    width: 100%;
    height: 100%;
    pointer-events: none;
}

.item-silhouette.is-rotatable {
    pointer-events: auto;
}
</style>
