<script setup lang="ts">
import type {LocalKeyParam} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'

type NumberFieldSize = 'sm' | 'md'

const props = withDefaults(defineProps<{
    readonly labelKey: LocalKeyParam
    readonly modelValue: string
    readonly min?: string
    readonly max?: string
    readonly step?: string
    readonly disabled?: boolean
    readonly size?: NumberFieldSize
}>(), {
    step: '0.01',
    disabled: false,
})

const emit = defineEmits<{
    'update:modelValue': [value: string]
    change: []
}>()

const {t} = useI18n()

const onInput = (e: Event): void => {
    emit('update:modelValue', (e.target as HTMLInputElement).value)
}

const onChange = (e: Event): void => {
    const input = e.target as HTMLInputElement
    const val = parseFloat(input.value)
    if (!isNaN(val)) {
        if (props.min !== undefined && val < parseFloat(props.min)) {
            input.value = props.min
            emit('update:modelValue', props.min)
        } else if (props.max !== undefined && val > parseFloat(props.max)) {
            input.value = props.max
            emit('update:modelValue', props.max)
        }
    }
    emit('change')
}
</script>

<template>
    <label class="dc-label number-field">
        <span>{{ t(props.labelKey) }}</span>
        {{ ' ' }}
        <input
            type="number"
            class="dc-input"
            :class="props.size !== undefined ? `number-field__input--${props.size}` : undefined"
            :min="props.min"
            :max="props.max"
            :step="props.step"
            :disabled="props.disabled"
            :value="props.modelValue"
            @input="onInput"
            @change="onChange"
        >
    </label>
</template>

<style scoped>
.number-field__input--sm {
    width: 4.375rem;
}

.number-field__input--md {
    width: 5rem;
}
@media (max-width: 68.75em), (max-height: 33.75em) {
    .entity-panel-shell > .number-field {
        display: inline-flex;
        align-items: center;
        gap: var(--dc-space-half);
        min-width: 33.333%;
        max-width: 100%;
        padding-inline-end: var(--dc-space-half);
        box-sizing: border-box;
    }
    .entity-panel-shell > .number-field .dc-input {
        min-width: 3rem;
        flex: 1 1 auto;
        width: 4rem;
        padding-inline: var(--dc-space-1);
    }
}
</style>
