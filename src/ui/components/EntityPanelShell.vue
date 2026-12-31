<script setup lang="ts">
import type {LocalKeyParam} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly id: string
    readonly titleKey: LocalKeyParam
    readonly zIndex?: number
}>()

const {t} = useI18n()
</script>

<template>
    <div
        :id="props.id"
        class="dc-panel dc-scroll entity-panel-shell"
        :style="props.zIndex !== undefined ? {zIndex: props.zIndex} : undefined"
    >
        <div class="dc-panel__title">
            {{ t(props.titleKey) }}
        </div>
        <slot />
    </div>
</template>

<style scoped>
.entity-panel-shell {
    position: fixed;
    padding: var(--dc-space-4) var(--dc-space-5);
    min-width: 14.375rem;
    max-height: 70vh;
    user-select: none;
    display: block;
    bottom: calc(var(--dc-safe-bottom) + var(--dc-space-6));
    right: calc(var(--dc-safe-right) + var(--dc-space-6));
    max-width: var(--dc-usable-width);
}
@media (max-width: 68.75em), (max-height: 33.75em) {
    .entity-panel-shell {
        bottom: calc(var(--dc-edge-bottom) + var(--dc-toolbar-offset));
        right: var(--dc-edge-right);
        width: min(23rem, 44vw, var(--dc-usable-width));
        min-width: 0;
        max-height: calc(var(--dc-usable-height) - 2 * var(--dc-toolbar-offset));
        padding: var(--dc-space-2);
        overflow: auto;
    }
}
@media (orientation: portrait) and (max-width: 37.5em) {
    .entity-panel-shell {
        width: min(23rem, var(--dc-usable-width));
        max-height: min(40dvh, (var(--dc-usable-height) - 2 * var(--dc-toolbar-offset) - var(--dc-space-2)) / 2);
    }
}
</style>
