<script setup lang="ts">
import {useEscapeClose} from '../../ui/components/use_escape_close.ts'
import {computed, ref} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import {findDioramaRecipe} from '../../composition/diorama/recipes/index.ts'
import InlineNotice from '../../ui/components/InlineNotice.vue'
import {
    dioramaGeneratorOptions,
    parseStrictInt,
    randomDioramaSeed,
    type DioramaGeneratorParams,
} from './diorama_generator.ts'

const props = defineProps<{
    readonly onConfirm: (params: DioramaGeneratorParams) => void
    readonly onCancel: () => void
}>()

const {t} = useI18n()
const recipes = dioramaGeneratorOptions()
const initialRecipe = recipes[0]?.id ?? 'stormveil'
const initialBounds = findDioramaRecipe(initialRecipe)?.sizeBounds

const recipeId = ref(initialRecipe)
const seed = ref(String(randomDioramaSeed()))
const sizeX = ref(String(initialBounds?.defaultSize.sizeX ?? 64))
const sizeY = ref(String(initialBounds?.defaultSize.sizeY ?? 32))
const sizeZ = ref(String(initialBounds?.defaultSize.sizeZ ?? 64))

const currentBounds = computed(() =>
    recipes.find(r => r.id === recipeId.value)?.sizeBounds,
)

const invalidMessageKey = computed((): 'edit.gen.invalid_seed' | 'edit.gen.invalid_size' | undefined => {
    if (parseStrictInt(seed.value) === undefined) return 'edit.gen.invalid_seed'
    if (currentBounds.value !== undefined) {
        if (
            parseStrictInt(sizeX.value) === undefined
            || parseStrictInt(sizeY.value) === undefined
            || parseStrictInt(sizeZ.value) === undefined
        ) return 'edit.gen.invalid_size'
    }
    return undefined
})

const onSelectRecipe = (): void => {
    const bounds = findDioramaRecipe(recipeId.value)?.sizeBounds
    if (bounds !== undefined) {
        sizeX.value = String(bounds.defaultSize.sizeX)
        sizeY.value = String(bounds.defaultSize.sizeY)
        sizeZ.value = String(bounds.defaultSize.sizeZ)
    }
}

const applyPreset = (preset: 'compact' | 'default' | 'grand'): void => {
    const bounds = currentBounds.value
    if (bounds === undefined) return
    const target = preset === 'compact'
        ? bounds.min
        : preset === 'grand'
            ? {
                sizeX: Math.min(bounds.max.sizeX, 160),
                sizeY: Math.min(bounds.max.sizeY, 72),
                sizeZ: Math.min(bounds.max.sizeZ, 160),
            }
            : bounds.defaultSize
    sizeX.value = String(target.sizeX)
    sizeY.value = String(target.sizeY)
    sizeZ.value = String(target.sizeZ)
}

const randomize = (): void => {
    seed.value = String(randomDioramaSeed())
}

const confirm = (): void => {
    const parsedSeed = parseStrictInt(seed.value)
    if (parsedSeed === undefined) return
    if (currentBounds.value !== undefined) {
        const sx = parseStrictInt(sizeX.value)
        const sy = parseStrictInt(sizeY.value)
        const sz = parseStrictInt(sizeZ.value)
        if (sx === undefined || sy === undefined || sz === undefined) return
        props.onConfirm({
            recipeId: recipeId.value,
            seed: parsedSeed,
            size: {sizeX: sx, sizeY: sy, sizeZ: sz},
        })
        return
    }
    props.onConfirm({
        recipeId: recipeId.value,
        seed: parsedSeed,
    })
}

useEscapeClose(() => true, props.onCancel)
</script>

<template>
    <div id="diorama-generator-dialog" class="dc-overlay" @click.self="props.onCancel()">
        <div class="dc-panel dc-scroll dc-gen-dialog" role="dialog" aria-modal="true">
            <h2 class="dc-title">{{ t('edit.gen.diorama.title') }}</h2>

            <label class="dc-label dc-gen-row">
                <span>{{ t('diorama.panel.recipe') }}</span>
                <select v-model="recipeId" class="dc-select" @change="onSelectRecipe">
                    <option v-for="r in recipes" :key="r.id" :value="r.id">
                        {{ t(r.labelKey) }}
                    </option>
                </select>
            </label>

            <label class="dc-label dc-gen-row">
                <span>{{ t('diorama.panel.seed') }}</span>
                <div class="dc-gen-seed">
                    <input v-model="seed" type="number" step="1" class="dc-input dc-gen-seed-input">
                    <button type="button" class="dc-btn" @click="randomize">{{ t('edit.gen.randomize') }}</button>
                </div>
            </label>

            <template v-if="currentBounds !== undefined">
                <div class="dc-gen-presets">
                    <button type="button" class="dc-btn" @click="applyPreset('compact')">{{ t('edit.gen.preset_compact') }}</button>
                    <button type="button" class="dc-btn" @click="applyPreset('default')">{{ t('edit.gen.preset_default') }}</button>
                    <button type="button" class="dc-btn" @click="applyPreset('grand')">{{ t('edit.gen.preset_grand') }}</button>
                </div>

                <div class="dc-gen-axes">
                    <label class="dc-label dc-gen-axis">
                        <span>X</span>
                        <input v-model="sizeX" type="number" step="1" :min="currentBounds.min.sizeX" :max="currentBounds.max.sizeX" class="dc-input">
                    </label>
                    <label class="dc-label dc-gen-axis">
                        <span>Y</span>
                        <input v-model="sizeY" type="number" step="1" :min="currentBounds.min.sizeY" :max="currentBounds.max.sizeY" class="dc-input">
                    </label>
                    <label class="dc-label dc-gen-axis">
                        <span>Z</span>
                        <input v-model="sizeZ" type="number" step="1" :min="currentBounds.min.sizeZ" :max="currentBounds.max.sizeZ" class="dc-input">
                    </label>
                </div>
                <div class="dc-gen-hint">
                    {{ t({key: 'edit.gen.min_size_hint', args: [String(currentBounds.min.sizeX), String(currentBounds.min.sizeY), String(currentBounds.min.sizeZ)]}) }}
                </div>
            </template>

            <InlineNotice v-if="invalidMessageKey !== undefined" tone="danger">
                {{ t(invalidMessageKey) }}
            </InlineNotice>

            <div class="dc-gen-actions">
                <button type="button" class="dc-btn" @click="props.onCancel()">{{ t('common.cancel') }}</button>
                <button type="button" class="dc-btn dc-btn--primary" :disabled="invalidMessageKey !== undefined" @click="confirm">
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

.dc-gen-dialog {
    width: min(var(--dc-config-dialog-width), var(--dc-usable-width));
    max-height: var(--dc-usable-height);
    overflow-y: auto;
    padding: var(--dc-space-4);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-3);
}

.dc-gen-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-2);
}

.dc-gen-seed {
    display: flex;
    gap: var(--dc-space-2);
}

.dc-gen-seed-input {
    width: 9rem;
}

.dc-gen-presets {
    display: flex;
    gap: var(--dc-space-2);
}

.dc-gen-axes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--dc-space-2);
}

.dc-gen-axis {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
}

.dc-gen-axis .dc-input {
    width: 100%;
    min-width: 0;
}

.dc-gen-hint {
    font-size: var(--dc-fs-11);
    color: var(--dc-text-mute);
}

.dc-gen-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--dc-space-2);
}
</style>
