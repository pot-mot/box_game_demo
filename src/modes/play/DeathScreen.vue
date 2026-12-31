<script setup lang="ts">
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly onRestart: () => void
    readonly onBackToMenu: () => void
}>()

const {t} = useI18n()
</script>

<template>
    <div class="dc-overlay death-overlay">
        <div class="dc-title dc-text-danger death-title">
            {{ t('play.death.title') }}
        </div>
        <div class="death-actions">
            <button
                type="button"
                class="dc-btn dc-btn--lg dc-btn--primary"
                @click="props.onRestart"
            >
                {{ t('play.death.restart') }}
            </button>
            <button
                type="button"
                class="dc-btn dc-btn--lg"
                @click="props.onBackToMenu"
            >
                {{ t('play.death.menu') }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.death-overlay {
    flex-direction: column;
    z-index: 200;
    pointer-events: all;
}

.death-title {
    font-size: var(--dc-fs-48);
    font-weight: 700;
    margin-bottom: calc(var(--dc-space-1) * 8);
}

.death-actions {
    display: flex;
    gap: var(--dc-space-4);
}
</style>
