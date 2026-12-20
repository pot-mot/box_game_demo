<script setup lang="ts">
import {computed, ref, watch, type ShallowRef} from 'vue'
import type {EntityType} from '../../../entity/constants.ts'
import {useI18n} from '../../../i18n/vue.ts'
import type {DebugViewSource} from '../../../ui/DebugViewPanel.vue'
import type {ElementRowSnapshot} from '../../../ui/ElementListPanel.vue'
import EntitySidebar from '../../../ui/EntitySidebar.vue'
import PanelDisclosure from '../../../ui/PanelDisclosure.vue'
import CharacterDetails, {type CharacterDetailsSnapshot} from './CharacterDetails.vue'
import {
    AI_TERRAIN_SPAWN_CAPACITY,
    DEFAULT_AI_TERRAIN_GENERATION,
    DEFAULT_FACTION_SPAWN_RANGE,
    validFactionCount,
    type AiTerrainGeneration,
    type FactionSpawnRange,
} from './ai_terrain_spawn.ts'

const props = defineProps<{
    readonly rows: ShallowRef<readonly ElementRowSnapshot[]>
    readonly details: ShallowRef<CharacterDetailsSnapshot | undefined>
    readonly debug: DebugViewSource
    readonly onSelect: (type: EntityType, id: number) => void
    readonly onReset: (generation: AiTerrainGeneration) => void
}>()

const {t} = useI18n()
const factionCount = ref<number | string>(DEFAULT_AI_TERRAIN_GENERATION.factions.length)
const ranges = ref<{min: number | string; max: number | string}[]>(
    DEFAULT_AI_TERRAIN_GENERATION.factions.map(range => ({...range})),
)
const randomEquipment = ref(DEFAULT_AI_TERRAIN_GENERATION.randomEquipment)
const randomLimbs = ref(DEFAULT_AI_TERRAIN_GENERATION.randomLimbs)
const generationExpanded = ref(false)

watch(factionCount, count => {
    if (!validFactionCount(count)) return
    while (ranges.value.length < count) ranges.value.push({...DEFAULT_FACTION_SPAWN_RANGE})
})

const activeRanges = computed(() => validFactionCount(factionCount.value) ? ranges.value.slice(0, factionCount.value) : [])
const generation = computed((): AiTerrainGeneration | undefined => {
    if (!validFactionCount(factionCount.value) || activeRanges.value.length !== factionCount.value) return undefined
    const factions: FactionSpawnRange[] = []
    let maxTotal = 0
    for (const {min, max} of activeRanges.value) {
        if (!validFactionCount(min) || !validFactionCount(max) || min > max) return undefined
        maxTotal += max
        factions.push({min, max})
    }
    if (maxTotal > AI_TERRAIN_SPAWN_CAPACITY) return undefined
    return {factions, randomEquipment: randomEquipment.value, randomLimbs: randomLimbs.value}
})

const restart = (): void => {
    if (generation.value !== undefined) props.onReset(generation.value)
}
</script>

<template>
    <EntitySidebar class="sch-ai-sidebar" :label="t('showcase.ai.title')" :debug="props.debug" :rows="props.rows" :on-select="props.onSelect">
        <section class="dc-panel dc-panel--compact sch-ai-generation">
            <PanelDisclosure :expanded="generationExpanded" controls="ai-generation-form" @toggle="generationExpanded = !generationExpanded">
                {{ t('showcase.ai.generation') }}
            </PanelDisclosure>
            <form v-show="generationExpanded" id="ai-generation-form" class="sch-ai-form" novalidate @submit.prevent="restart">
                <label class="dc-label sch-ai-field">
                    {{ t('showcase.ai.faction_count') }}
                    <input v-model.number="factionCount" class="dc-input" name="factions" type="number" min="0" :max="AI_TERRAIN_SPAWN_CAPACITY" step="1">
                </label>
                <div v-if="activeRanges.length" class="sch-ai-ranges dc-scroll">
                    <fieldset v-for="(range, faction) in activeRanges" :key="faction" class="sch-ai-range">
                        <legend>{{ t('character.faction') }} {{ faction }}</legend>
                        <label class="dc-label sch-ai-field">
                            {{ t('showcase.ai.minimum') }}
                            <input v-model.number="range.min" class="dc-input" :name="`faction-${faction}-min`" type="number" min="0" step="1">
                        </label>
                        <label class="dc-label sch-ai-field">
                            {{ t('showcase.ai.maximum') }}
                            <input v-model.number="range.max" class="dc-input" :name="`faction-${faction}-max`" type="number" min="0" step="1">
                        </label>
                    </fieldset>
                </div>
                <label class="dc-label sch-ai-option">
                    <input v-model="randomEquipment" class="dc-check" name="random-equipment" type="checkbox">
                    {{ t('showcase.ai.random_equipment') }}
                </label>
                <label class="dc-label sch-ai-option">
                    <input v-model="randomLimbs" class="dc-check" name="random-limbs" type="checkbox">
                    {{ t('showcase.ai.random_limbs') }}
                </label>
                <p v-if="generation === undefined" class="sch-ai-error" role="status">
                    {{ t({key: 'showcase.ai.invalid_generation', args: [AI_TERRAIN_SPAWN_CAPACITY]}) }}
                </p>
                <button type="submit" class="dc-btn sch-ai-reset" :disabled="generation === undefined">
                    {{ t('showcase.ai.reset') }}
                </button>
            </form>
        </section>
    </EntitySidebar>
    <CharacterDetails v-if="props.details.value" :details="props.details.value" />
</template>

<style scoped>
.sch-ai-form, .sch-ai-field {
    display: grid;
    gap: var(--dc-space-1);
}

.sch-ai-form {
    gap: var(--dc-space-2);
}

.sch-ai-field input {
    width: 100%;
    min-width: 0;
}

.sch-ai-ranges {
    max-height: 24vh;
    overflow-y: auto;
}

.sch-ai-range {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--dc-space-2);
    margin: 0 0 var(--dc-space-1);
    padding: var(--dc-space-2);
    border: 1px solid var(--dc-border);
}

.sch-ai-option {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
}

.sch-ai-error {
    margin: 0;
    color: var(--dc-red-bright);
    font-size: var(--dc-fs-12);
}
</style>
