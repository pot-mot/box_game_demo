<script setup lang="ts">
import Icon from './icons/Icon.vue'

const props = defineProps<{
    readonly expanded: boolean
    readonly controls: string
}>()

const emit = defineEmits<{toggle: []}>()
</script>

<template>
    <button
        type="button"
        class="dc-panel__title dc-panel-disclosure"
        :aria-expanded="props.expanded"
        :aria-controls="props.controls"
        @click="emit('toggle')"
    >
        <span><slot /></span>
        <Icon :name="props.expanded ? 'chevron-down' : 'chevron-right'" size="sm" />
    </button>
</template>

<style scoped>
.dc-panel-disclosure {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-2);
    width: 100%;
    padding-inline: 0;
    border: 0;
    border-bottom: 1px solid var(--dc-border);
    background: transparent;
    line-height: inherit;
    text-align: start;
    cursor: pointer;
}

.dc-panel-disclosure:hover {
    color: var(--dc-text);
}

.dc-panel-disclosure[aria-expanded="false"] {
    border-bottom: 0;
    margin-bottom: 0;
    padding-bottom: 0;
}

@media (max-width: 68.75em), (max-height: 33.75em) {
    .dc-panel-disclosure {
        min-height: 1.875rem;
        font-size: var(--dc-fs-14);
        margin-bottom: var(--dc-space-half);
        padding-bottom: 0;
    }
}
</style>
