<script setup lang="ts">
import {computed, ref, type Ref} from 'vue'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly executing: Ref<boolean>
    readonly pending: Ref<number>
    readonly onExecuteClick: () => void
    readonly onStepClick: () => void
    readonly onRunStepsClick: (n: number) => void
    readonly onResetClick: () => void
}>()

const {t} = useI18n()

const stepInputRef = ref<HTMLInputElement | null>(null)
const stepValue = ref('60')

const executeDisabled = computed(() => !props.executing.value && props.pending.value > 0)
const stepDisabled = computed(() => props.executing.value || props.pending.value > 0)

const executeLabel = computed(() =>
    props.executing.value ? t('edit.stop') : t('edit.execute'),
)

const executeTitle = computed(() => {
    if (props.executing.value) return t('edit.title.execute_stop')
    if (props.pending.value > 0) return t('edit.title.execute_pending')
    return t('edit.title.execute_start')
})

const runLabel = computed(() =>
    props.pending.value > 0
        ? t({key: 'edit.run_n', args: [String(props.pending.value)]})
        : t('edit.run'),
)

const onStepInput = (e: Event): void => {
    const input = e.target as HTMLInputElement
    const cleaned = input.value.replace(/\D/g, '')
    stepValue.value = cleaned === '' ? '1' : cleaned
    input.value = stepValue.value
}

const onStepWheel = (e: WheelEvent): void => {
    const raw = stepInputRef.value?.value ?? stepValue.value
    const cur = parseInt(raw, 10) || 1
    const next = Math.max(1, cur + (e.deltaY < 0 ? 1 : -1))
    stepValue.value = String(next)
    if (stepInputRef.value !== null) stepInputRef.value.value = stepValue.value
}

const handleRunClick = (): void => {
    const raw = stepInputRef.value?.value ?? stepValue.value
    const n = parseInt(raw, 10) || 1
    props.onRunStepsClick(n)
}
</script>

<template>
    <div id="execute-panel" class="execute-panel">
        <button
            type="button"
            class="dc-btn"
            :class="{'dc-btn--primary': props.executing.value, 'is-disabled': executeDisabled}"
            :title="executeTitle"
            @click="props.onExecuteClick"
        >
            {{ executeLabel }}
        </button>
        <button
            type="button"
            class="dc-btn"
            :class="{'is-disabled': stepDisabled}"
            :title="t('edit.title.step')"
            @click="props.onStepClick"
        >
            {{ t('edit.step') }}
        </button>
        <input
            ref="stepInputRef"
            type="text"
            class="dc-input execute-step-input"
            :value="stepValue"
            :title="t('edit.title.input')"
            @input="onStepInput"
            @wheel.prevent="onStepWheel"
        >
        <button
            type="button"
            class="dc-btn"
            :class="{'is-disabled': stepDisabled}"
            :title="t('edit.title.run')"
            @click="handleRunClick"
        >
            {{ runLabel }}
        </button>
        <button
            type="button"
            class="dc-btn"
            :title="t('edit.title.reset')"
            @click="props.onResetClick"
        >
            {{ t('edit.reset') }}
        </button>
    </div>
</template>

<style scoped>
.execute-panel {
    position: fixed;
    top: var(--dc-edge-top);
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: var(--dc-space-2);
    user-select: none;
    z-index: 100;
}

.execute-step-input {
    width: 3rem;
    text-align: center;
}

@media (max-width: 51.25em), (any-pointer: coarse) {
    .execute-panel {
        top: auto;
        bottom: var(--dc-edge-bottom);
        left: var(--dc-edge-left);
        right: var(--dc-edge-right);
        transform: none;
        justify-content: center;
        gap: var(--dc-space-1);
        pointer-events: none;
        white-space: nowrap;
    }
    .execute-panel > * { pointer-events: auto; min-width: 0; }
    .execute-panel .dc-btn { padding-inline: var(--dc-space-2); min-height: var(--dc-control-height); }
}

@media (max-width: 24em) {
    .execute-panel .dc-btn { font-size: var(--dc-fs-12); padding-inline: var(--dc-space-1); }
    .execute-step-input { padding-inline: var(--dc-space-1); }
}
</style>
