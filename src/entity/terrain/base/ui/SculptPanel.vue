<script setup lang="ts">
import {ref, watch, type Ref} from 'vue'
import {useI18n} from '../../../../i18n/vue.ts'

const props = defineProps<{
    readonly visible: Ref<boolean>
    readonly enabled: Ref<boolean>
    readonly onChange: (checked: boolean) => void
}>()

const {t} = useI18n()

const checkboxRef = ref<HTMLInputElement | null>(null)

watch(props.enabled, (val) => {
    if (checkboxRef.value !== null) checkboxRef.value.checked = val
}, {flush: 'sync'})

const handleChange = (e: Event): void => {
    const input = e.target as HTMLInputElement
    props.onChange(input.checked)
}
</script>

<template>
    <div
        v-show="props.visible.value"
        id="terrain-sculpt-panel"
        :data-visible="String(props.visible.value)"
        class="dc-panel sculpt-panel"
    >
        <div class="dc-panel__title">
            {{ t('entity.terrain_sculpt_title') }}
        </div>
        <label class="dc-label sculpt-panel__enable">
            <input
                id="terrain-sculpt-enable"
                ref="checkboxRef"
                type="checkbox"
                class="dc-check"
                :checked="props.enabled.value"
                @change="handleChange"
            >
            <span>{{ t('entity.terrain_sculpt_enable') }}</span>
        </label>
    </div>
</template>

<style scoped>
.sculpt-panel {
    position: fixed;
    bottom: calc(var(--dc-edge-bottom) + var(--dc-toolbar-offset) + var(--dc-space-2));
    left: var(--dc-edge-left);
    padding: var(--dc-space-compact) var(--dc-space-roomy);
    min-width: 12.5rem;
    user-select: none;
    z-index: 95;
}

@media (max-width: 51.25em), (pointer: coarse) {
    .sculpt-panel {
        bottom: calc(var(--dc-edge-bottom) + 2 * var(--dc-toolbar-offset) + var(--dc-space-2));
    }
}

@media (pointer: coarse) {
    .sculpt-panel {
        top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset));
        bottom: auto;
        max-height: calc(var(--dc-usable-height) - 2 * var(--dc-toolbar-offset) - var(--dc-control-height) - 8rem);
        overflow-y: auto;
    }
}

.sculpt-panel__enable {
    display: block;
    margin-top: var(--dc-space-tight);
}
</style>
