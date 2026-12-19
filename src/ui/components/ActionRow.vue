<script setup lang="ts">
import {useI18n} from '../../i18n/vue.ts'

const props = withDefaults(defineProps<{
    readonly showApply?: boolean
    readonly onApply?: () => void
    readonly onDelete: () => void
}>(), {
    showApply: true,
})

const {t} = useI18n()
</script>

<template>
    <div class="dc-row dc-actions">
        <button
            v-if="props.showApply"
            type="button"
            class="dc-btn dc-btn--primary dc-actions__btn"
            @click="props.onApply?.()"
        >
            {{ t('common.apply') }}
        </button>
        <button
            type="button"
            class="dc-btn dc-btn--danger dc-actions__btn"
            @click="props.onDelete"
        >
            {{ t('common.delete') }}
        </button>
    </div>
</template>

<style scoped>
.dc-actions {
    gap: var(--dc-space-2);
    margin-top: var(--dc-space-2);
}

.dc-actions__btn {
    flex: 1;
}
</style>
