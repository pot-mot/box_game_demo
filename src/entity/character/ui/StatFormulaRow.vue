<script setup lang="ts">
import {computed} from 'vue'
import type {StatTerm} from '../../../character/armor/catalog.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import NumberField from '../../../ui/components/NumberField.vue'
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

const onCurrentUpdate = (value: string): void => {
    emit('update:currentValue', value)
    emit('currentInput')
}

const onBaseUpdate = (value: string): void => {
    emit('update:baseValue', value)
}
</script>

<template>
    <div class="dc-row formula-row">
        <template v-if="props.currentLabelKey !== undefined">
            <NumberField
                :model-value="props.currentValue ?? ''"
                :label-key="props.currentLabelKey"
                :min="props.currentMin"
                :step="props.currentStep"
                @update:model-value="onCurrentUpdate"
            />
            <span class="dc-formula">{{ ' / ' }}</span>
        </template>
        <span class="dc-formula">{{ resultText }}</span>
        <span class="dc-formula">{{ ' | (' }}</span>
        <NumberField
            :model-value="props.baseValue"
            :label-key="props.baseLabelKey"
            :min="props.baseMin"
            :step="props.baseStep"
            @update:model-value="onBaseUpdate"
        />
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
