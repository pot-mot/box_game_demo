<script setup lang="ts">
import type {Ref} from 'vue'

export interface CameraInfoSnapshot {
    readonly pos: string
    readonly rot: string
    readonly zoom: string
}

const props = defineProps<{
    readonly info: Ref<CameraInfoSnapshot>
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
    top: calc(var(--dc-safe-top) + 3.125rem);
    left: var(--dc-edge-left);
    padding: var(--dc-space-3) var(--dc-space-4);
    pointer-events: none;
    min-width: 17.5rem;
}

@media (orientation: landscape) and (max-height: 37.5em) {
    .camera-info { left: auto; right: var(--dc-edge-right); top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset)); }
}

@media (orientation: portrait) and (max-width: 37.5em) {
    .camera-info {
        top: var(--dc-edge-top);
        min-width: 0;
        max-width: calc(var(--dc-usable-width) - var(--dc-toolbar-offset));
        padding: var(--dc-space-1);
        font-size: var(--dc-fs-12);
    }
    .camera-info > :last-child { display: none; }
}
@media (orientation: landscape) and (max-width: 43.75em) {
    .camera-info { min-width: 0; max-width: 34vw; padding: var(--dc-space-1); font-size: var(--dc-fs-12); }
}
</style>
