<script setup lang="ts">
import {computed} from 'vue'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import {estimateStepGeneration, formatStepDuration} from '../building_generation_ops.ts'
import {BUILDING_DEFAULT_OPS_PER_STEP, BUILDING_DEFAULT_STEPS_PER_SEC} from '../constants.ts'

export type TargetCategory = 'building' | 'prefab' | 'diorama'

export interface TargetOption {
    readonly id: string
    readonly labelKey?: StringLocaleKey
}

export interface PrefabPackOption {
    readonly id: string
    readonly titleKey: StringLocaleKey
    readonly specs: ReadonlyArray<{readonly id: string; readonly recipeId: string; readonly labelKey: StringLocaleKey}>
}

const props = defineProps<{
    readonly targetsByCategory: Record<TargetCategory, readonly TargetOption[]>
    readonly packs: readonly PrefabPackOption[]
    readonly onSwitchViewMode: (mode: 'single' | 'gallery') => void
    readonly onSelectPack: (packId: string) => void
    readonly onSelectCategory: (category: TargetCategory) => void
    readonly onSelectTarget: (category: TargetCategory, targetId: string) => void
    readonly onSwitchGenMode: (mode: 'immediate' | 'step') => void
    readonly onSpeedChange: () => void
    readonly onParamsChange: (resetCamera?: boolean) => void
    readonly onRegenerate: () => void
    readonly onStep: () => void
    readonly onPlay: () => void
    readonly onToggleOverlays: () => void
    readonly form: {
        viewMode: 'single' | 'gallery'
        category: TargetCategory
        targetId: string
        genMode: 'immediate' | 'step'
        packId: string
        seed: string
        sizeX: string
        sizeY: string
        sizeZ: string
        sizeConfigurable: boolean
        opsPerStep: string
        stepsPerSec: string
        playing: boolean
        cursor: number
        total: number
        showSockets: boolean
        showAnchors: boolean
    }
}>()

const form = props.form
const {t} = useI18n()

const categories: ReadonlyArray<{readonly id: TargetCategory; readonly labelKey: StringLocaleKey}> = [
    {id: 'building', labelKey: 'showcase.terrain.cat_building'},
    {id: 'prefab', labelKey: 'showcase.terrain.cat_prefab'},
    {id: 'diorama', labelKey: 'showcase.terrain.cat_diorama'},
]

const sizeFields = [
    {key: 'sizeX', id: 'showcase-terrain-size-x', labelKey: 'panel.x'},
    {key: 'sizeY', id: 'showcase-terrain-size-y', labelKey: 'panel.y'},
    {key: 'sizeZ', id: 'showcase-terrain-size-z', labelKey: 'panel.z'},
] as const

const activeTargets = computed(() => props.targetsByCategory[form.category])

const activePack = computed(() =>
    props.packs.find(p => p.id === form.packId) ?? props.packs[0],
)

const durationLabel = computed(() => {
    const opsPerStep = Math.max(1, Number.parseInt(form.opsPerStep, 10) || BUILDING_DEFAULT_OPS_PER_STEP)
    const stepsPerSec = Math.max(0.1, Number.parseFloat(form.stepsPerSec) || BUILDING_DEFAULT_STEPS_PER_SEC)
    const estimate = estimateStepGeneration(form.total, opsPerStep, stepsPerSec)
    const formatted = formatStepDuration(estimate.totalSeconds, {
        seconds: t('showcase.terrain.unit_sec'),
        minutes: t('showcase.terrain.unit_min'),
    })
    return t({key: 'showcase.terrain.duration', args: [formatted]})
})

const blurTarget = (e: MouseEvent): void => {
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div class="dc-panel dc-scroll sch-ter dc-scene-controls">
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

        <template v-if="form.viewMode === 'single'">
            <div class="sch-ter-section">{{ t('showcase.terrain.target') }}</div>
            <div class="sch-ter-tabs">
                <button
                    v-for="cat in categories"
                    :key="cat.id"
                    :id="'showcase-terrain-cat-' + cat.id"
                    type="button"
                    class="sch-ter-tab"
                    :class="{active: form.category === cat.id}"
                    @click="props.onSelectCategory(cat.id); blurTarget($event)"
                >
                    {{ t(cat.labelKey) }}
                </button>
            </div>
            <select
                id="showcase-terrain-recipe"
                v-model="form.targetId"
                class="dc-select sch-ter-select"
                @change="props.onSelectTarget(form.category, form.targetId)"
            >
                <option v-for="spec in activeTargets" :key="spec.id" :value="spec.id">
                    {{ spec.labelKey !== undefined ? t(spec.labelKey) : spec.id }}
                </option>
            </select>

            <div class="sch-ter-section">{{ t('showcase.terrain.gen_mode') }}</div>
            <div class="sch-ter-tabs">
                <button
                    id="showcase-terrain-gen-immediate"
                    type="button"
                    class="sch-ter-tab"
                    :class="{active: form.genMode === 'immediate'}"
                    @click="props.onSwitchGenMode('immediate'); blurTarget($event)"
                >
                    {{ t('showcase.terrain.mode_immediate') }}
                </button>
                <button
                    id="showcase-terrain-gen-step"
                    type="button"
                    class="sch-ter-tab"
                    :class="{active: form.genMode === 'step'}"
                    @click="props.onSwitchGenMode('step'); blurTarget($event)"
                >
                    {{ t('showcase.terrain.mode_step') }}
                </button>
            </div>

            <label class="dc-row dc-label sch-ter-field">
                {{ t('showcase.terrain.seed') }}
                <input
                    id="showcase-terrain-seed"
                    class="dc-input sch-ter-input"
                    type="number"
                    :value="form.seed"
                    @input="form.seed = ($event.target as HTMLInputElement).value"
                    @change="props.onParamsChange()"
                />
            </label>

            <template v-if="form.sizeConfigurable">
                <label v-for="field in sizeFields" :key="field.key" class="dc-row dc-label sch-ter-field">
                    {{ t(field.labelKey) }}
                    <input
                        :id="field.id"
                        class="dc-input sch-ter-input"
                        type="number"
                        min="1"
                        :value="form[field.key]"
                        @input="form[field.key] = ($event.target as HTMLInputElement).value"
                        @change="props.onParamsChange(true)"
                    />
                </label>
            </template>

            <template v-if="form.genMode === 'step'">
                <label class="dc-row dc-label sch-ter-field">
                    {{ t('showcase.terrain.ops_per_step') }}
                    <input
                        id="showcase-terrain-ops"
                        class="dc-input sch-ter-input"
                        type="number"
                        min="1"
                        step="1"
                        :value="form.opsPerStep"
                        @input="form.opsPerStep = ($event.target as HTMLInputElement).value"
                        @change="props.onSpeedChange()"
                    />
                </label>
                <label class="dc-row dc-label sch-ter-field">
                    {{ t('showcase.terrain.steps_per_sec') }}
                    <input
                        id="showcase-terrain-rate"
                        class="dc-input sch-ter-input"
                        type="number"
                        min="0.1"
                        step="any"
                        :value="form.stepsPerSec"
                        @input="form.stepsPerSec = ($event.target as HTMLInputElement).value"
                        @change="props.onSpeedChange()"
                    />
                </label>
                <div class="sch-ter-tabs">
                    <button
                        class="sch-ter-btn"
                        :disabled="form.playing || form.cursor >= form.total"
                        @click="props.onStep(); blurTarget($event)"
                    >
                        {{ t('showcase.terrain.step') }}
                    </button>
                    <button
                        class="sch-ter-btn"
                        :disabled="!form.total"
                        @click="props.onPlay(); blurTarget($event)"
                    >
                        {{ t(form.playing ? 'showcase.terrain.pause' : form.cursor >= form.total ? 'showcase.terrain.reset' : 'showcase.terrain.play') }}
                    </button>
                </div>
                <div class="sch-ter-progress">
                    {{ t({key: 'showcase.terrain.progress', args: [String(form.cursor), String(form.total)]}) }}
                </div>
                <div class="sch-ter-progress">
                    {{ durationLabel }}
                </div>
            </template>
            <template v-else>
                <div class="sch-ter-tabs">
                    <button class="sch-ter-btn" @click="props.onRegenerate(); blurTarget($event)">
                        {{ t('showcase.terrain.rebuild') }}
                    </button>
                </div>
            </template>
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
                    :class="{active: form.category === 'prefab' && form.targetId === spec.recipeId}"
                    @click="props.onSelectTarget('prefab', spec.recipeId); blurTarget($event)"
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
    width: 19.375rem;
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
    letter-spacing: var(--dc-tracking-1);
    margin: var(--dc-space-2) 0 var(--dc-space-1);
}

.sch-ter-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dc-space-1);
}

.sch-ter-select {
    width: 100%;
    margin-top: var(--dc-space-1);
}

.sch-ter-field {
    justify-content: space-between;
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
    width: 7.5rem;
    flex: none;
}

.sch-ter-progress {
    color: var(--dc-text-dim);
    font-size: var(--dc-fs-12);
    margin-top: var(--dc-space-1);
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
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--dc-space-2);
    font-size: var(--dc-fs-12);
}
</style>
