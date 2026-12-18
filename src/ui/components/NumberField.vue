<script setup lang="ts">
import type {LocalKeyParam} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly labelKey: LocalKeyParam
    readonly modelValue: string
    readonly min?: string
    readonly max?: string
    readonly step?: string
}>()

const emit = defineEmits<{
    'update:modelValue': [value: string]
    change: []
}>()

const {t} = useI18n()

const onInput = (e: Event): void => {
    emit('update:modelValue', (e.target as HTMLInputElement).value)
}
</script>

<template>
    <div class="dc-field">
        <label class="dc-field__label">{{ t(props.labelKey) }}</label>
        <input
            type="number"
            class="dc-input dc-field__control"
            :min="props.min"
            :max="props.max"
            :step="props.step"
            :value="props.modelValue"
            @input="onInput"
            @change="emit('change')"
        >
    </div>
</template>
