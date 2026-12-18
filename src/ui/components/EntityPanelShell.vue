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
    bottom: var(--dc-space-6);
    right: var(--dc-space-6);
    padding: var(--dc-space-4) var(--dc-space-5);
    min-width: 230px;
    max-height: 70vh;
    user-select: none;
    display: block;
}
</style>
