<script setup lang="ts">
import type {Ref} from 'vue'
import type {ShowcaseModule, ShowcaseModuleId} from './module.ts'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly modules: readonly ShowcaseModule[]
    readonly visible: Ref<boolean>
    readonly onSelect: (id: ShowcaseModuleId) => void
}>()

const {t} = useI18n()
</script>

<template>
    <div class="sch-menu" :style="{display: props.visible.value ? 'flex' : 'none'}">
        <div class="sch-menu-head">
            <div class="sch-menu-title">
                {{ t('showcase.menu.title') }}
            </div>
            <div class="sch-menu-sub">
                {{ t('showcase.menu.subtitle') }}
            </div>
        </div>
        <div class="sch-menu-grid">
            <button
                v-for="mod in props.modules"
                :key="mod.id"
                type="button"
                class="sch-menu-card"
                @click="props.onSelect(mod.id)"
            >
                <span class="sch-menu-card-title">{{ t(mod.title) }}</span>
                <span class="sch-menu-card-desc">{{ t(mod.description) }}</span>
            </button>
        </div>
    </div>
</template>

<style scoped>
.sch-menu {
    position: fixed; inset: 0; z-index: 150;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 28px; background: var(--dc-bg-0); color: var(--dc-text);
    font-family: var(--dc-font-body); font-size: var(--dc-fs-14); line-height: 1.6; user-select: none;
}
.sch-menu-head { text-align: center; }
.sch-menu-title { font-family: var(--dc-font-display); font-size: 32px; font-weight: 700; color: var(--dc-gold); letter-spacing: 2px; }
.sch-menu-sub { color: var(--dc-text-dim); margin-top: 6px; }
.sch-menu-grid {
    display: grid; grid-template-columns: repeat(3, 240px);
    gap: 16px; max-width: 90vw;
}
.sch-menu-card {
    display: flex; flex-direction: column; gap: 6px; text-align: left;
    background: var(--dc-bg-2); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius-lg); padding: 16px 18px; cursor: pointer;
    font: inherit; transition: background .12s, border-color .12s, transform .12s;
}
.sch-menu-card:hover { background: var(--dc-bg-3); border-color: var(--dc-orange); transform: translateY(-2px); }
.sch-menu-card-title { font-size: 16px; font-weight: 700; color: var(--dc-gold-bright); }
.sch-menu-card-desc { font-size: 12px; color: var(--dc-text-dim); line-height: 1.5; }
</style>
