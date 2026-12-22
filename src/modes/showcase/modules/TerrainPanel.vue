<script setup lang="ts">
import {computed, type Ref} from 'vue'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'

export interface TerrainGeneratorOption {
    readonly id: string
    readonly labelKey?: StringLocaleKey
}

export interface PrefabPackOption {
    readonly id: string
    readonly titleKey: StringLocaleKey
    readonly specs: ReadonlyArray<{readonly id: string; readonly recipeId: string; readonly labelKey: StringLocaleKey}>
}

const props = defineProps<{
    readonly generators: readonly TerrainGeneratorOption[]
    readonly activeGenerator: Ref<string>
    readonly recipes: ReadonlyArray<{readonly id: string; readonly labelKey?: StringLocaleKey}>
    readonly packs: readonly PrefabPackOption[]
    readonly onSwitchViewMode: (mode: 'single' | 'gallery') => void
    readonly onSelectPack: (packId: string) => void
    readonly onSelectGenerator: (id: string) => void
    readonly form: {
        viewMode: 'single' | 'gallery'
        packId: string
        recipe: string
        seed: string
        sizeX: string
        sizeY: string
        sizeZ: string
        ops: string
        playing: boolean
        cursor: number
        total: number
        showSockets: boolean
        showAnchors: boolean
    }
    readonly onSelectRecipe: (recipe: string) => void
    readonly onSpawnImmediate: () => void
    readonly onRegenerate: () => void
    readonly onStep: () => void
    readonly onPlay: () => void
    readonly onToggleOverlays: () => void
}>()

const form = props.form
const fields = ['seed', 'sizeX', 'sizeY', 'sizeZ', 'ops'] as const
const labels = ['showcase.terrain.seed', 'panel.x', 'panel.y', 'panel.z', 'showcase.terrain.ops_per_step'] as const
const {t} = useI18n()

const activePack = computed(() =>
    props.packs.find(p => p.id === form.packId) ?? props.packs[0],
)

const blurTarget = (e: MouseEvent): void => {
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div class="dc-panel dc-scroll sch-ter">
        <div class="sch-ter-title">
            {{ t('showcase.terrain.title') }}
        </div>
        <div class="sch-ter-sub">
            {{ t('showcase.terrain.subtitle') }}
        </div>

        <div class="sch-ter-tabs">
            <button
                id="showcase-terrain-mode-single"
                type="button"
                class="sch-ter-tab"
                :class="{active: form.viewMode === 'single'}"
                @click="props.onSwitchViewMode('single'); blurTarget($event)"
            >
                {{ t('showcase.terrain.mode_single') }}
            </button>
            <button
                id="showcase-terrain-mode-gallery"
                type="button"
                class="sch-ter-tab"
                :class="{active: form.viewMode === 'gallery'}"
                @click="props.onSwitchViewMode('gallery'); blurTarget($event)"
            >
                {{ t('showcase.terrain.mode_gallery') }}
            </button>
        </div>

        <div class="sch-ter-section">
            {{ t('showcase.terrain.generator') }}
        </div>
        <div class="sch-ter-tabs">
            <button
                v-for="gen in props.generators"
                :key="gen.id"
                type="button"
                class="sch-ter-tab"
                :class="{active: props.activeGenerator.value === gen.id}"
                @click="props.onSelectGenerator(gen.id); blurTarget($event)"
            >
                {{ gen.labelKey !== undefined ? t(gen.labelKey) : gen.id }}
            </button>
        </div>

        <template v-if="form.viewMode === 'single'">
            <div class="sch-ter-section">{{ t('showcase.terrain.building') }}</div>
            <select id="showcase-terrain-recipe" v-model="form.recipe" class="dc-select" @change="props.onSelectRecipe(form.recipe)">
                <option v-for="spec in props.recipes" :key="spec.id" :value="spec.id">
                    {{ spec.labelKey !== undefined ? t(spec.labelKey) : spec.id }}
                </option>
            </select>
            <label v-for="(key, i) in fields" :key="key" class="dc-label">
                {{ t(labels[i]!) }}
                <input
                    :id="'showcase-terrain-' + key.replace('size', 'size-').toLowerCase()"
                    class="dc-input sch-ter-input"
                    type="number"
                    :value="form[key]"
                    @input="form[key] = ($event.target as HTMLInputElement).value"
                />
            </label>
            <div class="sch-ter-tabs">
                <button class="sch-ter-btn" @click="props.onSpawnImmediate(); blurTarget($event)">{{ t('showcase.terrain.spawn_now') }}</button>
                <button class="sch-ter-btn" @click="props.onRegenerate(); blurTarget($event)">{{ t('showcase.terrain.regenerate') }}</button>
                <button class="sch-ter-btn" :disabled="form.playing || form.cursor >= form.total" @click="props.onStep(); blurTarget($event)">{{ t('showcase.terrain.step') }}</button>
                <button class="sch-ter-btn" :disabled="!form.total" @click="props.onPlay(); blurTarget($event)">
                    {{ t(form.playing ? 'showcase.terrain.pause' : form.cursor >= form.total ? 'showcase.terrain.reset' : 'showcase.terrain.play') }}
                </button>
            </div>
            <div class="sch-ter-progress">{{ t({key: 'showcase.terrain.progress', args: [String(form.cursor), String(form.total)]}) }}</div>
        </template>

        <template v-else>
            <div class="sch-ter-section">{{ t('showcase.terrain.prefab_pack') }}</div>
            <div class="sch-ter-tabs">
                <button
                    v-for="pack in props.packs"
                    :key="pack.id"
                    type="button"
                    class="sch-ter-tab"
                    :class="{active: form.packId === pack.id}"
                    @click="props.onSelectPack(pack.id); blurTarget($event)"
                >
                    {{ t(pack.titleKey) }}
                </button>
            </div>
            <div v-if="activePack !== undefined" class="sch-ter-pack-list">
                <button
                    v-for="spec in activePack.specs"
                    :key="spec.recipeId"
                    type="button"
                    class="sch-ter-tab sch-ter-pack-item"
                    :class="{active: form.recipe === spec.recipeId}"
                    @click="props.onSelectRecipe(spec.recipeId); blurTarget($event)"
                >
                    {{ t(spec.labelKey) }}
                </button>
            </div>
        </template>

        <div class="sch-ter-checks">
            <label class="dc-label sch-ter-check">
                <input v-model="form.showSockets" type="checkbox" @change="props.onToggleOverlays()">
                <span>{{ t('showcase.terrain.show_sockets') }}</span>
            </label>
            <label class="dc-label sch-ter-check">
                <input v-model="form.showAnchors" type="checkbox" @change="props.onToggleOverlays()">
                <span>{{ t('showcase.terrain.show_anchors') }}</span>
            </label>
        </div>
    </div>
</template>

<style scoped>
.sch-ter {
    position: fixed;
    top: var(--dc-space-4);
    left: var(--dc-space-4);
    width: 310px;
    max-height: calc(100vh - var(--dc-space-6) * 2);
    overflow-y: auto;
    font-family: var(--dc-font-body);
    font-size: var(--dc-fs-13);
    line-height: 1.5;
    padding: var(--dc-space-3) var(--dc-space-4);
    user-select: none;
}

.sch-ter-title {
    font-family: var(--dc-font-display);
    font-size: var(--dc-fs-16);
    font-weight: 700;
    color: var(--dc-gold);
}

.sch-ter-sub {
    color: var(--dc-text-dim);
    font-size: var(--dc-fs-11);
    margin: var(--dc-space-1) 0 var(--dc-space-2);
}

.sch-ter-section {
    color: var(--dc-text-mute);
    font-size: var(--dc-fs-11);
    letter-spacing: 1px;
    margin: var(--dc-space-2) 0 var(--dc-space-1);
}

.sch-ter-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dc-space-1);
}

.sch-ter-tab {
    background: var(--dc-bg-3);
    color: var(--dc-text-dim);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    padding: var(--dc-space-1) var(--dc-space-2);
    cursor: pointer;
    font: inherit;
    font-size: var(--dc-fs-12);
}

.sch-ter-tab:hover {
    background: var(--dc-bg-2);
    border-color: var(--dc-border-strong);
}

.sch-ter-tab.active {
    background: var(--dc-bg-3);
    border-color: var(--dc-orange);
    color: var(--dc-gold-bright);
}

.sch-ter-btn {
    background: var(--dc-bg-3);
    color: var(--dc-text);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    padding: var(--dc-space-1) var(--dc-space-2);
    cursor: pointer;
    font: inherit;
    font-size: var(--dc-fs-12);
    margin-top: var(--dc-space-1);
}

.sch-ter-btn:hover {
    background: var(--dc-bg-2);
    border-color: var(--dc-border-strong);
}

.sch-ter-input {
    width: 50%;
}

.sch-ter-pack-list {
    margin-top: var(--dc-space-2);
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--dc-space-1);
}

.sch-ter-pack-item {
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.sch-ter-checks {
    margin-top: var(--dc-space-2);
    padding-top: var(--dc-space-2);
    border-top: 1px solid var(--dc-border);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-1);
}

.sch-ter-check {
    justify-content: flex-start;
    gap: var(--dc-space-2);
    font-size: var(--dc-fs-12);
}
</style>
