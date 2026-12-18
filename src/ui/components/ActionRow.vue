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
    <div class="dc-actions">
        <button
            v-if="props.showApply"
            type="button"
            class="dc-btn dc-btn--primary"
            @click="props.onApply?.()"
        >
            {{ t('common.apply') }}
        </button>
        <button
            type="button"
            class="dc-btn dc-btn--danger"
            @click="props.onDelete"
        >
            {{ t('common.delete') }}
        </button>
    </div>
</template>
