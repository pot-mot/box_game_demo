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
    readonly onReseed: () => void
}>()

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
        <button type="button" class="sch-ter-btn" @click="props.onReseed(); blurTarget($event)">
            {{ t('showcase.terrain.reseed') }}
        </button>
        <div class="sch-ter-section">
            {{ t('showcase.terrain.recipes') }}
        </div>
        <div class="sch-ter-list">
            <span v-for="spec in props.recipes" :key="spec.id" class="sch-ter-chip">
                {{ spec.labelKey !== undefined ? t(spec.labelKey) : spec.id }}
            </span>
        </div>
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
.sch-ter-list { max-height: 32vh; overflow-y: auto; scrollbar-gutter: stable; display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.sch-ter-chip {
    background: var(--dc-bg-1); border: 1px solid var(--dc-border); border-radius: var(--dc-radius);
    padding: 2px 8px; font-size: 11px; color: var(--dc-text-dim);
}
</style>
