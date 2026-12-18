<script setup lang="ts">
import {computed} from 'vue'
import type {StatTerm} from '../../../character/armor/catalog.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import {formatNumber, renderStatTerm} from './helpers.ts'

const props = defineProps<{
    /** 可选：状态行左侧当前值标签（如 cur_hp / cur_poise / cur_stamina） */
    readonly currentLabelKey?: StringLocaleKey
    readonly currentValue?: string
    readonly currentMin?: string
    readonly currentStep?: string
    /** 基础值标签与值 */
    readonly baseLabelKey: StringLocaleKey
    readonly baseValue: string
    readonly baseMin?: string
    readonly baseStep?: string
    /** 加值项与乘区项 */
    readonly addends?: readonly StatTerm[]
    readonly multipliers?: readonly StatTerm[]
}>()

const emit = defineEmits<{
    'update:currentValue': [value: string]
    'update:baseValue': [value: string]
    currentInput: []
}>()

const {t} = useI18n()

const addendList = computed(() => props.addends ?? [])
const mulList = computed(() => props.multipliers ?? [])

const resultText = computed(() => {
    const base = parseFloat(props.baseValue)
    let result = isNaN(base) ? 0 : base
    for (const term of addendList.value) result += term.value
    for (const term of mulList.value) result *= term.value
    return formatNumber(result)
})

const addendText = computed(() =>
    addendList.value.length > 0 ? ` + ${addendList.value.map(renderStatTerm).join(' + ')}` : '',
)

const mulText = computed(() =>
    mulList.value.length > 0 ? ` × ${mulList.value.map(renderStatTerm).join(' × ')}` : '',
)

const onCurrentInput = (e: Event): void => {
    emit('update:currentValue', (e.target as HTMLInputElement).value)
    emit('currentInput')
}

const onBaseInput = (e: Event): void => {
    emit('update:baseValue', (e.target as HTMLInputElement).value)
}
</script>

<template>
    <div class="dc-row formula-row">
        <template v-if="props.currentLabelKey !== undefined">
            <div class="dc-field">
                <label class="dc-field__label">{{ t(props.currentLabelKey) }}</label>
                <input
                    type="number"
                    class="dc-input dc-field__control"
                    :min="props.currentMin"
                    :step="props.currentStep"
                    :value="props.currentValue ?? ''"
                    @input="onCurrentInput"
                >
            </div>
            <span class="dc-formula">{{ ' / ' }}</span>
        </template>
        <span class="dc-formula">{{ resultText }}</span>
        <span class="dc-formula">{{ ' | (' }}</span>
        <div class="dc-field">
            <label class="dc-field__label">{{ t(props.baseLabelKey) }}</label>
            <input
                type="number"
                class="dc-input dc-field__control"
                :min="props.baseMin"
                :step="props.baseStep"
                :value="props.baseValue"
                @input="onBaseInput"
            >
        </div>
        <span class="dc-formula">{{ addendText }}</span>
        <span class="dc-formula">)</span>
        <span class="dc-formula">{{ mulText }}</span>
    </div>
</template>

<style scoped>
.formula-row {
    flex-wrap: wrap;
}
</style>
