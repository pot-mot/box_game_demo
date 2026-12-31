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
    gap: calc(var(--dc-space-1) * 7); background: var(--dc-bg-0); color: var(--dc-text);
    font-family: var(--dc-font-body); font-size: var(--dc-fs-14); line-height: 1.6; user-select: none;
}
.sch-menu-head { text-align: center; }
.sch-menu-title { font-family: var(--dc-font-display); font-size: var(--dc-fs-32); font-weight: 700; color: var(--dc-gold); letter-spacing: var(--dc-tracking-2); }
.sch-menu-sub { color: var(--dc-text-dim); margin-top: var(--dc-space-tight); }
.sch-menu-grid {
    display: grid; grid-template-columns: repeat(3, 15rem);
    gap: var(--dc-space-4); max-width: 90vw;
}
.sch-menu-card {
    display: flex; flex-direction: column; gap: var(--dc-space-tight); text-align: left;
    background: var(--dc-bg-2); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius-lg); padding: var(--dc-space-4) calc(var(--dc-space-1) * 4.5); cursor: pointer;
    font: inherit; transition: background .12s, border-color .12s, transform .12s;
}
.sch-menu-card:hover { background: var(--dc-bg-3); border-color: var(--dc-orange); transform: translateY(-0.125rem); }
.sch-menu-card-title { font-size: var(--dc-fs-16); font-weight: 700; color: var(--dc-gold-bright); }
.sch-menu-card-desc { font-size: var(--dc-fs-12); color: var(--dc-text-dim); line-height: 1.5; }

.sch-menu {
    padding: calc(var(--dc-edge-top) + var(--dc-toolbar-offset)) var(--dc-edge-right) var(--dc-edge-bottom) var(--dc-edge-left);
    overflow-y: auto;
    scrollbar-gutter: stable both-edges;
    justify-content: safe center;
}
.sch-menu-head, .sch-menu-grid { flex: none; }
.sch-menu-grid {
    width: min(100%, 47rem);
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
}
@media (max-width: 37.5em), (max-height: 32.5em) {
    .sch-menu, .sch-menu-grid { gap: var(--dc-space-2); }
    .sch-menu-card { padding: var(--dc-space-3); }
    .sch-menu-sub { margin-bottom: var(--dc-space-2); }
}
</style>
