<script setup lang="ts">
import type {Ref} from 'vue'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'

const props = defineProps<{
    readonly prompt: Ref<string>
    readonly statusKey: Ref<StringLocaleKey>
    readonly onToggleInventory: () => void
}>()

const {t} = useI18n()

const handleOpen = (e: MouseEvent): void => {
    props.onToggleInventory()
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div class="dc-panel sch-inv">
        <div class="sch-inv-title">
            {{ t('showcase.module.inventory.title') }}
        </div>
        <div class="sch-inv-sub">
            {{ t('showcase.inventory.controls') }}
        </div>
        <div class="sch-inv-prompt">
            {{ props.prompt.value }}
        </div>
        <div class="sch-inv-status">
            {{ t(props.statusKey.value) }}
        </div>
        <button type="button" class="sch-inv-btn" @click="handleOpen">
            {{ t('showcase.inventory.open') }}
        </button>
    </div>
</template>

<style scoped>
.sch-inv {
    position: fixed; top: var(--dc-space-4); left: var(--dc-space-4); width: 340px;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-12); line-height: 1.5;
    padding: var(--dc-space-3) 14px; user-select: none;
}
.sch-inv-title { font-family: var(--dc-font-display); font-size: 15px; font-weight: 700; color: var(--dc-gold); letter-spacing: 1px; }
.sch-inv-sub { color: var(--dc-text-dim); font-size: 11px; margin: 2px 0 8px; }
.sch-inv-prompt { min-height: 18px; color: var(--dc-gold); font-size: 12px; }
.sch-inv-status { border-top: 1px solid var(--dc-border); margin-top: 6px; padding-top: 6px; color: var(--dc-text-dim); min-height: 18px; font-size: 12px; }
.sch-inv-btn {
    margin-top: 8px; background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 3px 10px; cursor: pointer; font: inherit;
}
.sch-inv-btn:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
</style>
