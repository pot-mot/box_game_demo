<script setup lang="ts">
import {useEscapeClose} from '../../ui/components/use_escape_close.ts'
import {computed, ref, watch} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import InlineNotice from '../../ui/components/InlineNotice.vue'
import {BRAWL_SPAWN_CAPACITY} from './constants.ts'
import {
    DEFAULT_BRAWL_FACTION_RANGE,
    DEFAULT_BRAWL_GENERATION,
    validBrawlCount,
    validBrawlRange,
    type BrawlGenerationConfig,
    type FactionSpawnRange,
} from './brawl_generator.ts'

const props = defineProps<{
    readonly onConfirm: (config: BrawlGenerationConfig) => void
    readonly onCancel: () => void
}>()

const {t} = useI18n()
const factionCount = ref<number | string>(DEFAULT_BRAWL_GENERATION.factions.length)
const ranges = ref<{min: number | string; max: number | string}[]>(
    DEFAULT_BRAWL_GENERATION.factions.map(range => ({...range})),
)
const randomEquipment = ref(DEFAULT_BRAWL_GENERATION.randomEquipment)
const randomLimbs = ref(DEFAULT_BRAWL_GENERATION.randomLimbs)
const randomBodyForm = ref(DEFAULT_BRAWL_GENERATION.randomBodyForm)

watch(factionCount, count => {
    if (!validBrawlCount(count)) return
    while (ranges.value.length < count) ranges.value.push({...DEFAULT_BRAWL_FACTION_RANGE})
})

const activeRanges = computed(() => validBrawlCount(factionCount.value) ? ranges.value.slice(0, factionCount.value) : [])
const config = computed((): BrawlGenerationConfig | undefined => {
    if (!validBrawlCount(factionCount.value) || activeRanges.value.length !== factionCount.value) return undefined
    const factions: FactionSpawnRange[] = []
    let maxTotal = 0
    for (const {min, max} of activeRanges.value) {
        if (!validBrawlCount(min) || !validBrawlCount(max) || !validBrawlRange(min, max)) return undefined
        maxTotal += max
        factions.push({min, max})
    }
    if (maxTotal > BRAWL_SPAWN_CAPACITY) return undefined
    return {
        factions,
        randomEquipment: randomEquipment.value,
        randomLimbs: randomLimbs.value,
        randomBodyForm: randomBodyForm.value,
    }
})

const confirm = (): void => {
    if (config.value !== undefined) props.onConfirm(config.value)
}

useEscapeClose(() => true, props.onCancel)
</script>

<template>
    <div id="brawl-generator-dialog" class="dc-overlay" @click.self="props.onCancel()">
        <div class="dc-panel dc-scroll dc-brawl-dialog" role="dialog" aria-modal="true">
            <h2 class="dc-title">{{ t('edit.gen.brawl.title') }}</h2>

            <label class="dc-label dc-brawl-field">
                <span>{{ t('edit.gen.brawl.faction_count') }}</span>
                <input v-model.number="factionCount" type="number" min="0" :max="BRAWL_SPAWN_CAPACITY" step="1" class="dc-input">
            </label>

            <div v-if="activeRanges.length" class="dc-brawl-ranges dc-scroll">
                <fieldset v-for="(range, faction) in activeRanges" :key="faction" class="dc-brawl-range">
                    <legend>{{ t('character.faction') }} {{ faction }}</legend>
                    <label class="dc-label dc-brawl-field">
                        <span>{{ t('edit.gen.brawl.min') }}</span>
                        <input v-model.number="range.min" type="number" min="0" step="1" class="dc-input">
                    </label>
                    <label class="dc-label dc-brawl-field">
                        <span>{{ t('edit.gen.brawl.max') }}</span>
                        <input v-model.number="range.max" type="number" min="0" step="1" class="dc-input">
                    </label>
                </fieldset>
            </div>

            <label class="dc-label dc-brawl-check">
                <input v-model="randomEquipment" type="checkbox" class="dc-check">
                <span>{{ t('edit.gen.brawl.random_equipment') }}</span>
            </label>
            <label class="dc-label dc-brawl-check">
                <input v-model="randomLimbs" type="checkbox" class="dc-check">
                <span>{{ t('edit.gen.brawl.random_limbs') }}</span>
            </label>
            <label class="dc-label dc-brawl-check">
                <input v-model="randomBodyForm" type="checkbox" class="dc-check">
                <span>{{ t('edit.gen.brawl.random_body_form') }}</span>
            </label>

            <InlineNotice v-if="config === undefined" tone="danger">
                {{ t({key: 'edit.gen.brawl.invalid', args: [BRAWL_SPAWN_CAPACITY]}) }}
            </InlineNotice>

            <div class="dc-brawl-actions">
                <button type="button" class="dc-btn" @click="props.onCancel()">{{ t('common.cancel') }}</button>
                <button type="button" class="dc-btn dc-btn--primary" :disabled="config === undefined" @click="confirm">
                    {{ t('common.confirm') }}
                </button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.dc-overlay {
    z-index: 310;
    pointer-events: auto;
}

.dc-brawl-dialog {
    width: min(var(--dc-config-dialog-width), var(--dc-usable-width));
    max-height: var(--dc-usable-height);
    overflow-y: auto;
    padding: var(--dc-space-4);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-3);
}

.dc-brawl-field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-2);
}

.dc-brawl-field .dc-input {
    width: 6.5rem;
}

.dc-brawl-ranges {
    max-height: 28vh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
}

.dc-brawl-range {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--dc-space-2);
    margin: 0;
    padding: var(--dc-space-2);
    border: 1px solid var(--dc-border);
}

.dc-brawl-check {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
}

.dc-brawl-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--dc-space-2);
}
</style>
