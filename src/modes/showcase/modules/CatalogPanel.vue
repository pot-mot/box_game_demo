<script setup lang="ts">
import {computed, ref} from 'vue'
import {ITEM_CATEGORIES, ITEM_CATEGORY_LABELS, ITEM_DEFS, itemDisplayDescription, itemDisplayName, type ItemCategory, type ItemDef} from '../../../inventory/items.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import ItemSilhouette from '../../play/inventory_ui/ItemSilhouette.vue'

const props = defineProps<{
    readonly categoryColorHex: (def: ItemDef) => string
    readonly subLineOf: (def: ItemDef) => string
    readonly onSelect: (def: ItemDef) => void
}>()

const {locale, t} = useI18n()

const filter = ref<ItemCategory | 'all'>('all')
const activeId = ref<string | undefined>(undefined)

const tabs: ReadonlyArray<{readonly key: ItemCategory | 'all'; readonly labelKey: StringLocaleKey}> = [
    {key: 'all', labelKey: 'showcase.catalog.all'},
    ...ITEM_CATEGORIES.map(category => ({key: category, labelKey: ITEM_CATEGORY_LABELS[category]})),
]

const visibleDefs = computed(() => {
    void locale.value
    return filter.value === 'all' ? ITEM_DEFS : ITEM_DEFS.filter(def => def.category === filter.value)
})

const selectedDef = computed(() => {
    const id = activeId.value
    return id === undefined ? undefined : ITEM_DEFS.find(d => d.id === id)
})

const selectItem = (def: ItemDef, e: MouseEvent): void => {
    activeId.value = def.id
    props.onSelect(def)
    ;(e.currentTarget as HTMLElement | null)?.blur()
}

const setFilter = (key: ItemCategory | 'all', e: MouseEvent): void => {
    filter.value = key
    ;(e.currentTarget as HTMLElement | null)?.blur()
}
</script>

<template>
    <div class="dc-panel sch-cat">
        <div class="sch-cat-title">
            {{ t('showcase.catalog.title') }}
        </div>
        <div class="sch-cat-sub">
            {{ t('showcase.catalog.subtitle') }}
        </div>
        <div class="sch-cat-tabs">
            <button
                v-for="tab in tabs"
                :key="tab.key"
                type="button"
                class="sch-cat-tab"
                :class="{active: filter === tab.key}"
                @click="setFilter(tab.key, $event)"
            >
                {{ t(tab.labelKey) }}
            </button>
        </div>
        <div class="sch-cat-grid">
            <button
                v-for="def in visibleDefs"
                :key="def.id"
                type="button"
                class="sch-cat-cell"
                :class="{active: activeId === def.id}"
                @click="selectItem(def, $event)"
            >
                <span class="sch-cat-icon" :style="{color: props.categoryColorHex(def)}">
                    <ItemSilhouette :def="def" class="sch-cat-profile" />
                </span>
                <span class="sch-cat-label">{{ itemDisplayName(def) }}</span>
            </button>
        </div>
        <div class="sch-cat-detail">
            <template v-if="selectedDef !== undefined">
                <div class="sch-cat-head">
                    <ItemSilhouette :def="selectedDef" class="sch-cat-profile" :style="{color: props.categoryColorHex(selectedDef)}" />
                    <div class="sch-cat-name">
                        {{ itemDisplayName(selectedDef) }}
                    </div>
                </div>
                <div class="sch-cat-subline">
                    {{ props.subLineOf(selectedDef) }}
                </div>
                <div class="sch-cat-desc">
                    {{ itemDisplayDescription(selectedDef) }}
                </div>
            </template>
            <div v-else class="sch-cat-desc">
                {{ t('showcase.catalog.hint') }}
            </div>
        </div>
    </div>
</template>

<style scoped>
.sch-cat {
    position: fixed; top: var(--dc-space-4); right: var(--dc-space-4); bottom: var(--dc-space-4); width: 468px;
    font-family: var(--dc-font-body); font-size: var(--dc-fs-13); line-height: 1.5;
    padding: var(--dc-space-3) 14px; display: flex; flex-direction: column; user-select: none;
}
.sch-cat-title { font-family: var(--dc-font-display); font-size: 15px; font-weight: 700; color: var(--dc-gold); }
.sch-cat-sub { color: var(--dc-text-dim); font-size: 11px; margin: 2px 0 8px; }
.sch-cat-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
.sch-cat-tab {
    background: var(--dc-bg-3); color: var(--dc-text-dim); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 3px 10px; cursor: pointer; font: inherit; font-size: 12px;
}
.sch-cat-tab:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-cat-tab.active { background: var(--dc-bg-3); border-color: var(--dc-orange); color: var(--dc-gold-bright); }
.sch-cat-grid { flex: 1; overflow-y: auto; scrollbar-gutter: stable; display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; align-content: start; }
.sch-cat-cell {
    display: flex; flex-direction: column; align-items: stretch; gap: 3px;
    aspect-ratio: 1; padding: 4px 3px; overflow: hidden;
    background: var(--dc-bg-1); color: var(--dc-text-dim); border: 1px solid var(--dc-border); border-radius: var(--dc-radius);
    cursor: pointer; font: inherit; font-size: 10px; line-height: 1.15;
}
.sch-cat-cell:hover { border-color: var(--dc-border-strong); }
.sch-cat-cell.active { border-color: var(--dc-gold); background: color-mix(in srgb, var(--dc-gold) 12%, transparent); color: var(--dc-gold-bright); }
.sch-cat-profile { width: var(--dc-icon-lg); height: var(--dc-icon-lg); }
.sch-cat-icon { display: flex; align-items: center; justify-content: center; flex: 1; min-height: 0; }
.sch-cat-label {
    flex: none; display: flex; align-items: center; justify-content: center; text-align: center;
    overflow: hidden; word-break: break-all;
}
.sch-cat-detail { border-top: 1px solid var(--dc-border); margin-top: 8px; padding-top: 8px; min-height: 76px; }
.sch-cat-head { display: flex; align-items: center; gap: 8px; }
.sch-cat-name { font-weight: 700; color: var(--dc-gold-bright); }
.sch-cat-subline { color: var(--dc-text-dim); font-size: 12px; }
.sch-cat-desc { color: var(--dc-text-dim); font-size: 12px; margin-top: 3px; }
</style>
