<script setup lang="ts">
import {computed, ref} from 'vue'
import {ORIGIN_SUB_STRATEGIES, PEACE_SUB_STRATEGIES} from '../../../character/ai_strategy/types.ts'
import {BOX_PRESET_IDS, isBoxPresetId} from '../../../types/boxPreset.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import Section from '../../../ui/components/Section.vue'
import NumberField from '../../../ui/components/NumberField.vue'
import Icon from '../../../ui/icons/Icon.vue'
import {
    BOX_PRESET_LABEL_KEYS,
    COMBAT_OPTIONS,
    ORIGIN_LABELS,
    presetDisplayName,
    type BoxTypeEditRow,
} from './helpers.ts'

export interface AiFormModel {
    isPlayer: boolean
    peaceStrategy: string
    combatStrategy: string
    originStrategy: string
    originInterval: string
    chaseRadius: string
    aiBlockDuration: string
    aiBlockCooldown: string
    aiMeleePause: string
    aiResumePercent: string
    navEnabled: boolean
    aiDisabled: boolean
    buildInterval: string
    boxTypes: BoxTypeEditRow[]
}

const props = defineProps<{
    readonly model: AiFormModel
    readonly originCoordsText: string
}>()

const {locale, t} = useI18n()

const editingIndex = ref<number | undefined>(undefined)

const editingRow = computed(() => {
    const idx = editingIndex.value
    if (idx === undefined || idx < 0 || idx >= props.model.boxTypes.length) return undefined
    return props.model.boxTypes[idx]
})

const showBuild = computed(() => !props.model.isPlayer && props.model.peaceStrategy === 'build')

const DETAIL_FIELDS: ReadonlyArray<{readonly labelKey: StringLocaleKey; readonly key: keyof Omit<BoxTypeEditRow, 'preset'>}> = [
    {labelKey: 'character.field.probability', key: 'probability'},
    {labelKey: 'character.field.min_w', key: 'minWidth'},
    {labelKey: 'character.field.max_w', key: 'maxWidth'},
    {labelKey: 'character.field.min_h', key: 'minHeight'},
    {labelKey: 'character.field.max_h', key: 'maxHeight'},
    {labelKey: 'character.field.min_d', key: 'minDepth'},
    {labelKey: 'character.field.max_d', key: 'maxDepth'},
    {labelKey: 'character.field.mass', key: 'mass'},
    {labelKey: 'character.field.friction', key: 'friction'},
]

const addBoxType = (): void => {
    props.model.boxTypes.push({
        preset: 'common',
        probability: '0',
        minWidth: '0.5',
        maxWidth: '2',
        minHeight: '0.5',
        maxHeight: '2',
        minDepth: '0.5',
        maxDepth: '2',
        mass: '1',
        friction: '0.3',
    })
}

const removeBoxType = (index: number): void => {
    props.model.boxTypes.splice(index, 1)
    if (editingIndex.value === index) editingIndex.value = undefined
}

const boxSummary = (bt: BoxTypeEditRow): string => {
    void locale.value
    return `${presetDisplayName(bt.preset)} (${bt.probability}) ${bt.minWidth}-${bt.maxWidth}×${bt.minHeight}-${bt.maxHeight}×${bt.minDepth}-${bt.maxDepth}`
}
</script>

<template>
    <Section title-key="character.section.player" />
    <div class="dc-row">
        <input id="chk-player" v-model="props.model.isPlayer" type="checkbox" class="dc-check">
        <label class="dc-label ai-section__check-label" for="chk-player">{{ t('character.mark_player') }}</label>
    </div>

    <template v-if="!props.model.isPlayer">
        <Section title-key="character.section.ai" />

        <div class="dc-row">
            <label class="dc-label">
                <span>{{ t('character.peace_label') }}</span>
                {{ ' ' }}
                <select v-model="props.model.peaceStrategy" class="dc-select">
                    <option v-for="s in PEACE_SUB_STRATEGIES" :key="s" :value="s">
                        {{ t(s === 'patrol' ? 'character.peace.patrol' : 'character.peace.build') }}
                    </option>
                </select>
            </label>
        </div>

        <div class="dc-row">
            <label class="dc-label">
                <span>{{ t('character.combat_label') }}</span>
                {{ ' ' }}
                <select v-model="props.model.combatStrategy" class="dc-select">
                    <option v-for="opt in COMBAT_OPTIONS" :key="opt.value" :value="opt.value">
                        {{ t(opt.labelKey) }}
                    </option>
                </select>
            </label>
        </div>

        <div class="dc-row">
            <label class="dc-label">
                <span>{{ t('character.origin_label') }}</span>
                {{ ' ' }}
                <select v-model="props.model.originStrategy" class="dc-select">
                    <option v-for="s in ORIGIN_SUB_STRATEGIES" :key="s" :value="s">
                        {{ t(ORIGIN_LABELS[s]) }}
                    </option>
                </select>
            </label>
            <NumberField
                v-show="props.model.originStrategy === 'roamer'"
                v-model="props.model.originInterval"
                label-key="character.origin.interval"
                min="1"
                step="1"
            />
        </div>

        <div id="origin-coords" class="dc-hint ai-section__origin-coords">
            {{ props.originCoordsText }}
        </div>

        <div class="dc-row">
            <NumberField v-model="props.model.chaseRadius" label-key="character.chase_radius_label" min="0" step="1" />
        </div>

        <div class="dc-row">
            <NumberField v-model="props.model.aiBlockDuration" label-key="character.ai_block_duration_label" min="0.1" step="0.1" />
            <NumberField v-model="props.model.aiBlockCooldown" label-key="character.ai_block_cooldown_label" min="0.1" step="0.1" />
        </div>

        <div class="dc-row">
            <NumberField v-model="props.model.aiMeleePause" label-key="character.ai_melee_pause" min="0" step="0.1" />
            <NumberField v-model="props.model.aiResumePercent" label-key="character.ai_resume_percent" min="0" max="100" step="1" />
        </div>

        <div class="dc-row ai-section__toggle-row">
            <input id="chk-nav" v-model="props.model.navEnabled" type="checkbox" class="dc-check">
            <label class="dc-label ai-section__check-label" for="chk-nav">{{ t('character.enable_nav') }}</label>
        </div>

        <div class="dc-row ai-section__toggle-row">
            <input id="chk-ai-disabled" v-model="props.model.aiDisabled" type="checkbox" class="dc-check">
            <label class="dc-label ai-section__check-label" for="chk-ai-disabled">{{ t('character.disable_ai') }}</label>
        </div>

        <div v-if="showBuild">
            <Section title-key="character.section.build" />
            <NumberField v-model="props.model.buildInterval" label-key="character.build_interval" min="0.5" step="0.1" />
            <label class="dc-label">{{ t('character.box_types') }}</label>
            <div class="dc-scroll ai-section__box-list">
                <div
                    v-for="(bt, idx) in props.model.boxTypes"
                    :key="idx"
                    class="dc-row ai-section__box-row"
                    :title="t('character.detail_hint')"
                    @click="editingIndex = idx"
                >
                    <span>{{ boxSummary(bt) }}</span>
                    <button type="button" class="dc-list-del ai-section__box-del" @click.stop="removeBoxType(idx)">
                        <Icon name="close" size="sm" />
                    </button>
                </div>
            </div>
            <button type="button" class="dc-btn ai-section__add-box" @click="addBoxType">
                {{ t('character.add_box_type') }}
            </button>

            <div v-if="editingRow !== undefined" class="ai-section__detail">
                <div class="dc-text-gold ai-section__detail-title">
                    {{ t({key: 'character.detail_edit_title', args: [presetDisplayName(editingRow.preset)]}) }}
                </div>
                <div class="dc-row ai-section__detail-row">
                    <span class="dc-label ai-section__detail-label">{{ t('character.field.preset') }}</span>
                    <select
                        class="dc-select ai-section__detail-select"
                        :value="isBoxPresetId(editingRow.preset) ? editingRow.preset : ''"
                        @change="editingRow.preset = ($event.target as HTMLSelectElement).value"
                    >
                        <option v-for="preset in BOX_PRESET_IDS" :key="preset" :value="preset">
                            {{ t(BOX_PRESET_LABEL_KEYS[preset]) }}
                        </option>
                    </select>
                </div>
                <div v-for="field in DETAIL_FIELDS" :key="field.key" class="dc-row ai-section__detail-row">
                    <span class="dc-label ai-section__detail-label">{{ t(field.labelKey) }}</span>
                    <input
                        v-model="editingRow[field.key]"
                        type="text"
                        class="dc-input ai-section__detail-input"
                    >
                </div>
                <button type="button" class="dc-btn ai-section__detail-done" @click="editingIndex = undefined">
                    {{ t('character.done') }}
                </button>
            </div>
        </div>
    </template>
</template>

<style scoped>
.ai-section__check-label {
    cursor: pointer;
}

.ai-section__origin-coords {
    margin-bottom: var(--dc-space-1);
    white-space: pre-line;
}

.ai-section__toggle-row {
    margin-top: var(--dc-space-1);
}

.ai-section__box-list {
    max-height: 7.5rem;
    margin: var(--dc-space-1) 0;
}

.ai-section__box-row {
    gap: var(--dc-space-1);
    font-size: var(--dc-fs-11);
    padding: var(--dc-space-half) 0;
    cursor: pointer;
}

.ai-section__box-del {
    margin-left: auto;
}

.ai-section__add-box {
    font-size: var(--dc-fs-12);
    margin-top: var(--dc-space-1);
}

.ai-section__detail {
    background: var(--dc-bg-3);
    border: 1px solid var(--dc-border);
    padding: var(--dc-space-2);
    border-radius: var(--dc-radius);
    margin-top: var(--dc-space-tight);
}

.ai-section__detail-title {
    font-weight: 700;
    font-size: var(--dc-fs-12);
    margin-bottom: var(--dc-space-1);
}

.ai-section__detail-row {
    gap: var(--dc-space-1);
    margin: var(--dc-space-half) 0;
}

.ai-section__detail-label {
    font-size: var(--dc-fs-11);
    width: 6.25rem;
}

.ai-section__detail-select {
    font-size: var(--dc-fs-11);
}

.ai-section__detail-input {
    width: 3.75rem;
    font-size: var(--dc-fs-11);
}

.ai-section__detail-done {
    font-size: var(--dc-fs-11);
    margin-top: var(--dc-space-1);
}
</style>
