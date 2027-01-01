<script setup lang="ts">
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../icons/Icon.vue'

const props = defineProps<{
    readonly label?: string
}>()

const emit = defineEmits<{click: []}>()
const {t} = useI18n()
</script>

<template>
    <button
        type="button"
        class="dc-btn dc-btn--ghost dc-panel-close"
        data-action="close-panel"
        :aria-label="props.label ?? t('play.container.close')"
        :title="props.label ?? t('play.container.close')"
        @click.stop="emit('click')"
    >
        <Icon name="close" size="sm" />
    </button>
</template>

<style scoped>
.dc-panel-close {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: var(--dc-space-1);
    min-width: calc(var(--dc-space-4) + var(--dc-space-3));
    min-height: calc(var(--dc-space-4) + var(--dc-space-3));
    line-height: 1;
}

@media (pointer: coarse) {
    .dc-panel-close {
        min-width: var(--dc-control-height);
        min-height: var(--dc-control-height);
    }
}
</style>
