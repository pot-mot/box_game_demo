<script setup lang="ts">
import {ref} from 'vue'
import type {LocalKeyParam} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import PanelCloseButton from './PanelCloseButton.vue'
import {useEscapeClose} from './use_escape_close.ts'

const props = defineProps<{
    readonly id: string
    readonly titleKey: LocalKeyParam
    readonly zIndex?: number
    readonly onClose?: () => void
}>()

const {t} = useI18n()
const rootRef = ref<HTMLElement | null>(null)

const handleClose = (): void => {
    if (props.onClose !== undefined) {
        props.onClose()
        return
    }
    rootRef.value?.dispatchEvent(new CustomEvent('dc-panel-close', {bubbles: true}))
}

/* 独立传入 onClose 时自行入关闭栈；嵌入 #entity-control-panel 时由容器统一入栈。 */
useEscapeClose(() => props.onClose !== undefined, handleClose)
</script>

<template>
    <div
        :id="props.id"
        ref="rootRef"
        class="dc-panel dc-scroll entity-panel-shell"
        :style="props.zIndex !== undefined ? {zIndex: props.zIndex} : undefined"
    >
        <div class="dc-panel__title entity-panel-shell__header">
            <span class="entity-panel-shell__title">{{ t(props.titleKey) }}</span>
            <PanelCloseButton @click="handleClose" />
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
.entity-panel-shell__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-2);
}
.entity-panel-shell__title {
    min-width: 0;
    overflow-wrap: anywhere;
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