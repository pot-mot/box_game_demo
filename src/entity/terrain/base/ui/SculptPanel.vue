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
    bottom: var(--dc-space-6);
    left: var(--dc-space-4);
    padding: var(--dc-space-compact) var(--dc-space-roomy);
    min-width: 12.5rem;
    user-select: none;
}

.sculpt-panel__enable {
    display: block;
    margin-top: var(--dc-space-tight);
}
</style>
