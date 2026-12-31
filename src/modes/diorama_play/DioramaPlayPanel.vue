<script setup lang="ts">
import {computed} from 'vue'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../../ui/icons/Icon.vue'
import InlineNotice from '../../ui/components/InlineNotice.vue'
import type {DioramaSizeBounds} from '../../composition/diorama/types.ts'
import {parseStrictInt} from './validation.ts'

export type DioramaPlayViewMode = 'overview' | 'play'

export interface DioramaRecipeOption {
    readonly id: string
    readonly labelKey: StringLocaleKey
    readonly sizeBounds?: DioramaSizeBounds
}

const props = defineProps<{
    readonly recipes: readonly DioramaRecipeOption[]
    readonly state: {
        viewMode: DioramaPlayViewMode
        expanded: boolean
        showPaths: boolean
        hasVerifiedPaths: boolean
        recipeId: string
        seed: string
        sizeX: string
        sizeY: string
        sizeZ: string
    }
    readonly onSetViewMode: (mode: DioramaPlayViewMode) => void
    readonly onToggleShowPaths: () => void
    readonly onSelectRecipe: (recipeId: string) => void
    readonly onApplyPreset: (preset: 'compact' | 'default' | 'grand') => void
    readonly onRegenerate: () => void
    readonly onRandomRegenerate: () => void
}>()

const {t} = useI18n()
const state = props.state

const currentBounds = computed(() =>
    props.recipes.find(r => r.id === state.recipeId)?.sizeBounds,
)

const invalidMessageKey = computed((): 'diorama_play.invalid_seed' | 'diorama_play.invalid_size' | undefined => {
    if (parseStrictInt(state.seed) === undefined) return 'diorama_play.invalid_seed'
    if (currentBounds.value !== undefined) {
        if (
            parseStrictInt(state.sizeX) === undefined
            || parseStrictInt(state.sizeY) === undefined
            || parseStrictInt(state.sizeZ) === undefined
        ) return 'diorama_play.invalid_size'
    }
    return undefined
})

const blurTarget = (e: MouseEvent): void => {
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div id="diorama-play-hud" class="dc-panel dp-hud" :class="{'is-playing': state.viewMode === 'play' && !state.expanded}">
        <div class="dp-bar">
            <span class="dp-title">{{ t('diorama_play.title') }}</span>
            <button
                id="diorama-play-view-overview" :aria-label="t('diorama_play.view_overview')"
                type="button"
                class="dc-btn dp-pill"
                :class="{'dc-btn--primary': state.viewMode === 'overview'}"
                @click="props.onSetViewMode('overview'); blurTarget($event)"
            >
                <Icon name="map-pin" class-name="dp-return" />
                <span>{{ t('diorama_play.view_overview') }}</span>
            </button>
            <button
                id="diorama-play-view-play"
                type="button"
                class="dc-btn dp-pill"
                :class="{'dc-btn--primary': state.viewMode === 'play'}"
                @click="props.onSetViewMode('play'); blurTarget($event)"
            >
                {{ t('diorama_play.view_play') }}
            </button>
            <button
                v-if="state.hasVerifiedPaths && state.viewMode === 'overview'"
                id="diorama-play-toggle-paths"
                type="button"
                class="dc-btn dp-pill"
                :class="{'dc-btn--primary': state.showPaths}"
                @click="props.onToggleShowPaths(); blurTarget($event)"
            >
                {{ t('diorama_play.show_paths') }}
            </button>
            <button
                id="diorama-play-random"
                type="button"
                class="dc-btn dp-pill"
                @click="props.onRandomRegenerate(); blurTarget($event)"
            >
                {{ t('diorama_play.regenerate_random') }}
            </button>
            <button
                id="diorama-play-toggle-config"
                type="button"
                class="dc-btn dp-pill"
                :class="{'dc-btn--primary': state.expanded}"
                @click="state.expanded = !state.expanded; blurTarget($event)"
            >
                {{ t('diorama_play.config') }}
            </button>
        </div>

        <div class="dp-hint">
            {{ t(state.viewMode === 'overview' ? 'diorama_play.hint_overview' : 'diorama_play.hint_play') }}
        </div>

        <div v-if="state.showPaths && state.hasVerifiedPaths && state.viewMode === 'overview'" id="diorama-play-path-legend" class="dp-legend">
            <span class="dp-legend-item">
                <span class="dp-swatch dp-swatch--main" />
                {{ t('diorama_play.legend_main') }}
            </span>
            <span class="dp-legend-item">
                <span class="dp-swatch dp-swatch--parkour" />
                {{ t('diorama_play.legend_parkour') }}
            </span>
            <span class="dp-legend-item">
                <span class="dp-swatch dp-swatch--key-lock" />
                {{ t('diorama_play.legend_key_lock') }}
            </span>
            <span class="dp-legend-item">
                <span class="dp-swatch dp-swatch--shortcut" />
                {{ t('diorama_play.legend_shortcut') }}
            </span>
        </div>

        <div v-if="state.expanded" id="diorama-play-config" class="dp-drawer">
            <label class="dc-label dp-row">
                <span>{{ t('diorama.panel.recipe') }}</span>
                <select
                    id="diorama-play-recipe"
                    v-model="state.recipeId"
                    class="dc-select"
                    @change="props.onSelectRecipe(state.recipeId)"
                >
                    <option v-for="r in props.recipes" :key="r.id" :value="r.id">
                        {{ t(r.labelKey) }}
                    </option>
                </select>
            </label>

            <label class="dc-label dp-row">
                <span>{{ t('diorama.panel.seed') }}</span>
                <input id="diorama-play-seed" v-model="state.seed" type="number" step="1" class="dc-input dp-input">
            </label>

            <template v-if="currentBounds !== undefined">
                <div class="dp-presets">
                    <button type="button" class="dc-btn dp-pill" @click="props.onApplyPreset('compact'); blurTarget($event)">
                        {{ t('diorama_play.preset_compact') }}
                    </button>
                    <button type="button" class="dc-btn dp-pill" @click="props.onApplyPreset('default'); blurTarget($event)">
                        {{ t('diorama_play.preset_default') }}
                    </button>
                    <button type="button" class="dc-btn dp-pill" @click="props.onApplyPreset('grand'); blurTarget($event)">
                        {{ t('diorama_play.preset_grand') }}
                    </button>
                </div>

                <div class="dp-axes">
                    <label class="dc-label dp-axis">
                        <span>X</span>
                        <input
                            id="diorama-play-size-x"
                            v-model="state.sizeX"
                            type="number"
                            step="1"
                            :min="currentBounds.min.sizeX"
                            :max="currentBounds.max.sizeX"
                            class="dc-input dp-axis-input"
                        >
                    </label>
                    <label class="dc-label dp-axis">
                        <span>Y</span>
                        <input
                            id="diorama-play-size-y"
                            v-model="state.sizeY"
                            type="number"
                            step="1"
                            :min="currentBounds.min.sizeY"
                            :max="currentBounds.max.sizeY"
                            class="dc-input dp-axis-input"
                        >
                    </label>
                    <label class="dc-label dp-axis">
                        <span>Z</span>
                        <input
                            id="diorama-play-size-z"
                            v-model="state.sizeZ"
                            type="number"
                            step="1"
                            :min="currentBounds.min.sizeZ"
                            :max="currentBounds.max.sizeZ"
                            class="dc-input dp-axis-input"
                        >
                    </label>
                </div>
                <div class="dp-min-hint">
                    {{
                        t({
                            key: 'diorama_play.min_size_hint',
                            args: [
                                String(currentBounds.min.sizeX),
                                String(currentBounds.min.sizeY),
                                String(currentBounds.min.sizeZ),
                            ],
                        })
                    }}
                </div>
            </template>

            <InlineNotice v-if="invalidMessageKey !== undefined" id="diorama-play-error" tone="danger">
                {{ t(invalidMessageKey) }}
            </InlineNotice>

            <button
                id="diorama-play-regenerate"
                type="button"
                class="dc-btn dc-btn--primary dp-submit"
                :disabled="invalidMessageKey !== undefined"
                @click="props.onRegenerate(); blurTarget($event)"
            >
                {{ t('diorama_play.apply_regenerate') }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.dp-hud {
    position: fixed;
    top: var(--dc-edge-top);
    left: var(--dc-edge-left);
    z-index: 40;
    padding: var(--dc-space-2) var(--dc-space-3);
    max-width: min(51.25rem, var(--dc-usable-width) - var(--dc-toolbar-offset));
    max-height: min(40dvh, var(--dc-usable-height));
    overflow: auto;
    scrollbar-gutter: stable;
    font-family: var(--dc-font-body);
    font-size: var(--dc-fs-13);
    user-select: none;
}

.dp-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dc-space-2);
}

.dp-title {
    font-family: var(--dc-font-display);
    font-weight: 700;
    color: var(--dc-gold);
    margin-right: var(--dc-space-1);
}

.dp-pill {
    padding: var(--dc-space-1) var(--dc-space-2);
    font-size: var(--dc-fs-12);
}

.dp-hint {
    margin-top: var(--dc-space-1);
    font-size: var(--dc-fs-11);
    color: var(--dc-text-dim);
}

.dp-legend {
    margin-top: var(--dc-space-1);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dc-space-3);
    font-size: var(--dc-fs-11);
    color: var(--dc-text);
}

.dp-legend-item {
    display: inline-flex;
    align-items: center;
    gap: var(--dc-space-1);
}

.dp-swatch {
    display: inline-block;
    width: var(--dc-space-3);
    height: var(--dc-space-1);
    border-radius: var(--dc-radius-sm);
}

.dp-swatch--main {
    background: var(--dc-path-main);
}

.dp-swatch--parkour {
    background: var(--dc-path-parkour);
}

.dp-swatch--key-lock {
    background: var(--dc-path-key-lock);
}

.dp-swatch--shortcut {
    background: var(--dc-path-shortcut);
}

.dp-drawer {
    margin-top: var(--dc-space-2);
    padding-top: var(--dc-space-2);
    border-top: 1px solid var(--dc-border);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
}

.dp-row {
    justify-content: space-between;
}

.dp-input {
    width: 8.75rem;
}

.dp-presets {
    display: flex;
    gap: var(--dc-space-1);
}

.dp-axes {
    display: flex;
    gap: var(--dc-space-2);
}

.dp-axis {
    flex: 1;
    gap: var(--dc-space-1);
}

.dp-axis-input {
    width: 4.25rem;
}

.dp-min-hint {
    font-size: var(--dc-fs-11);
    color: var(--dc-text-mute);
}

.dp-submit {
    width: 100%;
}

.dp-hud :deep(.dp-return) { display: none; }
@media (any-pointer: coarse) {
    .dp-hint { display: none; }
}
@media (any-pointer: coarse), (max-width: 68.75em), (max-height: 40em) {
    .dp-hud.is-playing {
        inset: calc(var(--dc-edge-top) + var(--dc-toolbar-offset)) var(--dc-edge-right) auto auto;
        padding: 0;
        width: auto;
    }
    .is-playing .dp-bar > :not(#diorama-play-view-overview),
    .is-playing .dp-hint, .is-playing #diorama-play-view-overview span { display: none; }
    .is-playing :deep(.dp-return) { display: block; }
    .is-playing #diorama-play-view-overview { padding: 0; width: var(--dc-icon-button); height: var(--dc-icon-button); }
}
@media (any-pointer: coarse) {
    .dp-hud.is-playing, .is-playing #diorama-play-view-overview { border-radius: 50%; }
}
</style>
