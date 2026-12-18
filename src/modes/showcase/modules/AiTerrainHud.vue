<script setup lang="ts">
import type {ShallowRef} from 'vue'
import {useI18n} from '../../../i18n/vue.ts'

export interface AiHudRow {
    readonly color: string
    readonly text: string
}

const props = defineProps<{
    readonly rows: ShallowRef<readonly AiHudRow[]>
    readonly onReset: () => void
}>()

const {t} = useI18n()

const handleReset = (e: MouseEvent): void => {
    props.onReset()
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div class="dc-panel sch-ai-hud">
        <div class="sch-ai-title">
            {{ t('showcase.ai.title') }}
        </div>
        <div class="sch-ai-sub">
            {{ t('showcase.ai.subtitle') }}
        </div>
        <button type="button" class="sch-ai-reset" @click="handleReset">
            {{ t('showcase.ai.reset') }}
        </button>
        <div class="sch-ai-list">
            <div v-for="(row, idx) in props.rows.value" :key="idx" class="sch-ai-row">
                <span class="sch-ai-dot" :style="{background: row.color}" />
                <span>{{ row.text }}</span>
            </div>
        </div>
    </div>
</template>

<style scoped>
.sch-ai-hud {
    position: fixed; top: var(--dc-space-4); left: var(--dc-space-4); width: 460px;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-12); line-height: 1.5;
    padding: var(--dc-space-3) 14px; user-select: none;
}
.sch-ai-title { font-family: var(--dc-font-display); font-size: 15px; font-weight: 700; color: var(--dc-gold); letter-spacing: 1px; }
.sch-ai-sub { color: var(--dc-text-dim); font-size: 11px; margin: 2px 0 8px; }
.sch-ai-reset {
    background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 3px 10px; cursor: pointer; font: inherit; margin-bottom: 8px;
}
.sch-ai-reset:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-ai-list { max-height: 60vh; overflow-y: auto; scrollbar-gutter: stable; display: flex; flex-direction: column; gap: 2px; }
.sch-ai-row { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
.sch-ai-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
</style>
