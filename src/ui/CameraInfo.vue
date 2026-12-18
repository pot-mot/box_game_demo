<script setup lang="ts">
import type {ShallowRef} from 'vue'

export interface CameraInfoSnapshot {
    readonly pos: string
    readonly rot: string
    readonly zoom: string
}

const props = defineProps<{
    readonly info: ShallowRef<CameraInfoSnapshot>
}>()
</script>

<template>
    <div id="camera-info" class="dc-panel dc-mono camera-info">
        <div>{{ props.info.value.pos }}</div>
        <div>{{ props.info.value.rot }}</div>
        <div>{{ props.info.value.zoom }}</div>
    </div>
</template>

<style scoped>
.camera-info {
    position: fixed;
    top: 50px;
    left: var(--dc-space-4);
    padding: var(--dc-space-3) var(--dc-space-4);
    pointer-events: none;
    min-width: 280px;
}
</style>
