<script setup lang="ts">
import type {Ref} from 'vue'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'

export interface TerrainGeneratorOption {
    readonly id: string
    readonly labelKey?: StringLocaleKey
}

const props = defineProps<{
    readonly generators: readonly TerrainGeneratorOption[]
    readonly activeGenerator: Ref<string>
    readonly recipes: ReadonlyArray<{readonly id: string; readonly labelKey?: StringLocaleKey}>
    readonly onSelectGenerator: (id: string) => void
    readonly form: {
        recipe: string
        seed: string
        sizeX: string
        sizeY: string
        sizeZ: string
        ops: string
        playing: boolean
        cursor: number
        total: number
    }
    readonly onSelectRecipe: (recipe: string) => void
    readonly onRegenerate: () => void
    readonly onStep: () => void
    readonly onPlay: () => void
}>()

const form = props.form
const fields = ['seed', 'sizeX', 'sizeY', 'sizeZ', 'ops'] as const
const labels = ['showcase.terrain.seed', 'panel.x', 'panel.y', 'panel.z', 'showcase.terrain.ops_per_step'] as const
const {t} = useI18n()

const blurTarget = (e: MouseEvent): void => {
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div class="dc-panel sch-ter">
        <div class="sch-ter-title">
            {{ t('showcase.terrain.title') }}
        </div>
        <div class="sch-ter-sub">
            {{ t('showcase.terrain.subtitle') }}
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
        <div class="sch-ter-section">{{ t('showcase.terrain.building') }}</div>
        <select id="showcase-terrain-recipe" v-model="form.recipe" class="dc-select" @change="props.onSelectRecipe(form.recipe)">
            <option v-for="spec in props.recipes" :key="spec.id" :value="spec.id">
                {{ spec.labelKey !== undefined ? t(spec.labelKey) : spec.id }}
            </option>
        </select>
        <label v-for="(key, i) in fields" :key="key" class="dc-label">
            {{ t(labels[i]!) }}
            <input :id="'showcase-terrain-' + key.replace('size', 'size-').toLowerCase()" class="dc-input sch-ter-input"
                type="number" :value="form[key]" @input="form[key] = ($event.target as HTMLInputElement).value" />
        </label>
        <div class="sch-ter-tabs">
            <button class="sch-ter-btn" @click="props.onRegenerate(); blurTarget($event)">{{ t('showcase.terrain.regenerate') }}</button>
            <button class="sch-ter-btn" :disabled="form.playing || form.cursor >= form.total" @click="props.onStep(); blurTarget($event)">{{ t('showcase.terrain.step') }}</button>
            <button class="sch-ter-btn" :disabled="!form.total" @click="props.onPlay(); blurTarget($event)">
                {{ t(form.playing ? 'showcase.terrain.pause' : form.cursor >= form.total ? 'showcase.terrain.reset' : 'showcase.terrain.play') }}
            </button>
            <button class="sch-ter-btn" @click="props.onRegenerate(); blurTarget($event)">{{ t('showcase.terrain.reset') }}</button>
        </div>
        <div class="sch-ter-progress">{{ t({key: 'showcase.terrain.progress', args: [String(form.cursor), String(form.total)]}) }}</div>
    </div>
</template>

<style scoped>
.sch-ter {
    position: fixed; top: var(--dc-space-4); left: var(--dc-space-4); width: 300px;
    font-family: var(--dc-font-body); font-size: var(--dc-fs-13); line-height: 1.5;
    padding: var(--dc-space-3) 14px; user-select: none;
}
.sch-ter-title { font-family: var(--dc-font-display); font-size: 15px; font-weight: 700; color: var(--dc-gold); }
.sch-ter-sub { color: var(--dc-text-dim); font-size: 11px; margin: 2px 0 8px; }
.sch-ter-section { color: var(--dc-text-mute); font-size: 11px; letter-spacing: 1px; margin: 8px 0 4px; }
.sch-ter-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
.sch-ter-tab {
    background: var(--dc-bg-3); color: var(--dc-text-dim); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 3px 10px; cursor: pointer; font: inherit; font-size: 12px;
}
.sch-ter-tab:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-ter-tab.active { background: var(--dc-bg-3); border-color: var(--dc-orange); color: var(--dc-gold-bright); }
.sch-ter-btn {
    background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 4px 12px; cursor: pointer; font: inherit; margin-top: 6px;
}
.sch-ter-btn:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-ter-input { width: 50%; }
</style>
