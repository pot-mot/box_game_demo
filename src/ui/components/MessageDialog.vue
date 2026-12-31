<script setup lang="ts">
import type {LocalKeyParam} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../icons/Icon.vue'

const props = defineProps<{
    readonly titleKey: LocalKeyParam
    readonly message?: string
    readonly details?: readonly string[]
    readonly closeKey: LocalKeyParam
    readonly onClose: () => void
}>()

const {t} = useI18n()

const handleOverlayClick = (e: MouseEvent): void => {
    if (e.target === e.currentTarget) props.onClose()
}
</script>

<template>
    <div
        id="message-dialog"
        class="dc-overlay message-dialog-overlay"
        @click="handleOverlayClick"
    >
        <div class="dc-panel message-dialog-panel">
            <div class="dc-row message-dialog-header">
                <div class="dc-panel__title message-dialog-title">
                    {{ t(props.titleKey) }}
                </div>
                <button
                    type="button"
                    class="dc-btn dc-btn--ghost"
                    @click="props.onClose"
                >
                    <Icon name="close" />
                </button>
            </div>
            <div
                v-if="props.message !== undefined && props.message.length > 0"
                class="dc-label"
            >
                {{ props.message }}
            </div>
            <div
                v-if="props.details !== undefined && props.details.length > 0"
                class="dc-list dc-scroll message-dialog-details"
            >
                <div
                    v-for="(line, index) in props.details"
                    :key="index"
                    class="dc-hint dc-mono"
                >
                    {{ line }}
                </div>
            </div>
            <div class="dc-row message-dialog-footer">
                <button
                    type="button"
                    class="dc-btn dc-btn--primary"
                    @click="props.onClose"
                >
                    {{ t(props.closeKey) }}
                </button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.message-dialog-overlay {
    z-index: 2000;
}

.message-dialog-panel {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
    min-width: min(20rem, var(--dc-usable-width));
    max-width: min(32.5rem, var(--dc-usable-width));
    max-height: min(80dvh, var(--dc-usable-height));
    overflow-y: auto;
    scrollbar-gutter: stable;
    overflow-wrap: anywhere;
    padding: var(--dc-space-3) var(--dc-space-4);
}

.message-dialog-header {
    justify-content: space-between;
}

.message-dialog-title {
    flex: 1;
    margin-bottom: 0;
    padding-bottom: 0;
    border-bottom: none;
}

.message-dialog-details {
    max-height: 50vh;
    padding-right: var(--dc-space-1);
}

.message-dialog-footer {
    justify-content: flex-end;
}
</style>
