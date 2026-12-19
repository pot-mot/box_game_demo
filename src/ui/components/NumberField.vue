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
    <label class="dc-label">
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
    width: 70px;
}

.number-field__input--md {
    width: 80px;
}
</style>
