<script setup lang="ts">
import type {Ref} from 'vue'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'

export interface InteractableShowcaseRow {
    readonly id: number
    readonly labelKey: StringLocaleKey
}

const props = defineProps<{
    readonly rows: Ref<readonly InteractableShowcaseRow[]>
    readonly moduleKey: Ref<StringLocaleKey>
    readonly statusKey: Ref<StringLocaleKey>
    readonly rangesVisible: Ref<boolean>
    readonly onActivate: (id: number) => void
    readonly onKill: () => void
    readonly onReset: () => void
}>()

const {t} = useI18n()

const blurTarget = (e: MouseEvent): void => {
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div class="dc-panel sch-it">
        <div class="sch-it-title">
            {{ t('showcase.interact.title') }}
        </div>
        <div class="sch-it-sub">
            {{ t('showcase.interact.subtitle') }}
        </div>
        <div class="sch-it-sub">
            {{ t('showcase.interact.controls') }}
        </div>
        <button type="button" class="dc-btn sch-it-range-toggle" :aria-pressed="props.rangesVisible.value"
            data-action="toggle-interaction-ranges" @click="props.rangesVisible.value = !props.rangesVisible.value; blurTarget($event)">
            {{ t('showcase.interact.show_ranges') }}
        </button>
        <div class="dc-scroll sch-it-list">
            <div v-for="row in props.rows.value" :key="row.id" class="sch-it-row">
                <span class="sch-it-label">{{ t(row.labelKey) }}</span>
                <button type="button" class="sch-it-btn" @click="props.onActivate(row.id); blurTarget($event)">
                    {{ t('showcase.interact.activate') }}
                </button>
            </div>
        </div>
        <div class="sch-it-prompt">
            {{ t('character.attack_module') }} · {{ t(props.moduleKey.value) }}
        </div>
        <div class="sch-it-status">
            {{ t(props.statusKey.value) }}
        </div>
        <div class="sch-it-actions">
            <button type="button" class="sch-it-btn" @click="props.onKill(); blurTarget($event)">
                {{ t('showcase.interact.kill') }}
            </button>
            <button type="button" class="sch-it-btn" @click="props.onReset(); blurTarget($event)">
                {{ t('showcase.interact.reset') }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.sch-it {
    position: fixed; top: var(--dc-space-4); left: var(--dc-space-4); width: 320px;
    font-family: var(--dc-font-body); font-size: var(--dc-fs-13); line-height: 1.5;
    padding: var(--dc-space-3) 14px; user-select: none;
}
.sch-it-range-toggle { margin-bottom: var(--dc-space-2); }
.sch-it-list { max-height: 45vh; overflow-y: auto; }
.sch-it-title { font-family: var(--dc-font-display); font-size: 15px; font-weight: 700; color: var(--dc-gold); }
.sch-it-sub { color: var(--dc-text-dim); font-size: 11px; margin: 2px 0 8px; }
.sch-it-row { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.sch-it-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sch-it-btn {
    background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 3px 10px; cursor: pointer; font: inherit; font-size: 12px;
}
.sch-it-btn:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-it-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.sch-it-prompt { margin-top: 8px; min-height: 18px; color: var(--dc-gold); font-size: 12px; }
.sch-it-status { border-top: 1px solid var(--dc-border); margin-top: 4px; padding-top: 6px; color: var(--dc-text-dim); min-height: 18px; font-size: 12px; }
</style>
