<script setup lang="ts">
import {computed, ref} from 'vue'
import {ITEM_CATEGORIES, ITEM_CATEGORY_LABELS, ITEM_DEFS, findItemDef, itemDisplayName, type ItemCategory, type ItemDef} from '../../../inventory/items.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import ItemDetail from '../../play/inventory_ui/ItemDetail.vue'
import {BODY_FORMS, HUMANOID_BODY_FORM_ID} from '../../../entity/character/body_form/index.ts'
import {shapeInfo} from '../../../inventory/grid.ts'
import ItemSilhouette from '../../play/inventory_ui/ItemSilhouette.vue'

const props = defineProps<{
    readonly onChangeForm: (formId: string) => void
    readonly canEquip: (formId: string, def: ItemDef) => boolean
    readonly onEquip: (def: ItemDef | undefined) => void
    readonly onSelect: (def: ItemDef) => void
}>()

const {t} = useI18n()

const filter = ref<ItemCategory | 'all'>('all')
const activeId = ref<string>()

const tabs: ReadonlyArray<{readonly key: ItemCategory | 'all'; readonly labelKey: StringLocaleKey}> = [
    {key: 'all', labelKey: 'showcase.catalog.all'},
    ...ITEM_CATEGORIES.map(category => ({key: category, labelKey: ITEM_CATEGORY_LABELS[category]})),
]

const grid = ref<HTMLElement>()

const selectedDef = computed(() => findItemDef(activeId.value))
const detailOpen = ref(false)
const shape = computed(() => selectedDef.value && shapeInfo(selectedDef.value.shape, 0))
const formId = ref(HUMANOID_BODY_FORM_ID)
const equipped = ref(false)
const canEquip = computed(() => selectedDef.value && props.canEquip(formId.value, selectedDef.value))

const closeDetail = (): void => {
    detailOpen.value = false
}

const changeForm = (event: Event): void => {
    const select = event.currentTarget
    if (!(select instanceof HTMLSelectElement)) return
    formId.value = select.value
    equipped.value = false
    props.onChangeForm(formId.value)
    select.blur()
}

const toggleEquipment = (): void => {
    equipped.value = !equipped.value
    props.onEquip(equipped.value ? selectedDef.value : undefined)
}

const selectItem = (def: ItemDef): void => {
    detailOpen.value = true
    if (activeId.value === def.id) return
    activeId.value = def.id
    equipped.value = false
    props.onSelect(def)
}

const setFilter = (key: ItemCategory | 'all', e: MouseEvent): void => {
    closeDetail()
    if (grid.value) grid.value.scrollTop = 0
    filter.value = key
    if (e.currentTarget instanceof HTMLButtonElement) e.currentTarget.blur()
}
</script>

<template>
    <div class="dc-panel sch-cat" @keydown.esc.stop="closeDetail">
        <label class="dc-panel sch-cat-form">
            {{ t('showcase.catalog.form') }}
            <select :value="formId" class="dc-select" @change="changeForm">
                <option v-for="form in BODY_FORMS" :key="form.id" :value="form.id">{{ t(form.nameKey) }}</option>
            </select>
        </label>
        <div class="sch-cat-title">
            {{ t('showcase.catalog.title') }}
        </div>
        <div class="sch-cat-sub">
            {{ t('showcase.catalog.subtitle') }}
        </div>
        <div class="sch-cat-tabs dc-scroll">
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
        <div ref="grid" class="sch-cat-grid dc-scroll">
            <button
                v-for="def in ITEM_DEFS"
                v-show="filter === 'all' || filter === def.category"
                :key="def.id"
                type="button"
                class="sch-cat-cell"
                :class="{active: activeId === def.id}"
                :title="itemDisplayName(def)"
                :aria-pressed="activeId === def.id"
                aria-haspopup="dialog"
                @click="selectItem(def)"
            >
                <span class="sch-cat-icon">
                    <ItemSilhouette :def="def" class="sch-cat-profile" />
                </span>
                <span class="sch-cat-label">{{ itemDisplayName(def) }}</span>
            </button>
        </div>
        <ItemDetail v-if="detailOpen && selectedDef && shape" :key="selectedDef.id"
            class="sch-cat-detail" :def-id="selectedDef.id" :count="1" @close="closeDetail">
            <div class="sch-cat-shape" :style="{'--columns': shape.w}" :aria-label="t('play.inventory.cells')">
                <span v-for="(filled, index) in shape.mask.flat()" :key="index" :class="{filled}" />
            </div>
            <span>{{ shape.w }} × {{ shape.h }}</span>
            <button v-if="canEquip" type="button" class="dc-btn"
                :aria-pressed="equipped" @click="toggleEquipment">
                {{ equipped ? t('play.inventory.unequip') : t('showcase.catalog.try_on') }}
            </button>
        </ItemDetail>
    </div>
</template>

<style scoped>
.sch-cat {
    position: fixed;
    inset: calc(var(--dc-edge-top) + var(--dc-toolbar-offset)) var(--dc-edge-right) var(--dc-edge-bottom) auto;
    z-index: 100;
    width: min(30rem, 43vw);
    box-sizing: border-box;
    padding: var(--dc-space-3);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
    font-size: var(--dc-fs-12);
    user-select: none;
}
.sch-cat-form {
    position: fixed;
    top: var(--dc-edge-top);
    left: var(--dc-edge-left);
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    padding: var(--dc-space-2);
}
.sch-cat-title {
    color: var(--dc-gold-bright);
    font: 700 var(--dc-fs-16) var(--dc-font-display);
}
.sch-cat-sub { color: var(--dc-text-dim); }
.sch-cat-tabs { display: flex; flex-wrap: wrap; gap: var(--dc-space-1); }
.sch-cat-tab, .sch-cat-cell {
    background: var(--dc-bg-1);
    color: var(--dc-text-dim);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    padding: var(--dc-space-1);
    cursor: pointer;
    font: inherit;
}
.sch-cat-tab { padding-inline: var(--dc-space-2); }
.sch-cat-tab:hover, .sch-cat-cell:hover { border-color: var(--dc-border-strong); }
.sch-cat-tab.active, .sch-cat-cell.active, .sch-cat-detail [aria-pressed="true"] {
    color: var(--dc-gold-bright);
    border-color: var(--dc-gold);
    /* 由主题金色派生选中底色。 */
    background: color-mix(in srgb, var(--dc-gold) 12%, transparent);
}
.sch-cat-grid {
    /* 行列共用固定边长，滚动视口高度不影响行轨道。 */
    --cell-size: 4.5rem;
    flex: 1 1 0;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, var(--cell-size));
    grid-auto-rows: var(--cell-size);
    gap: var(--dc-space-1);
    align-content: start;
    justify-content: space-evenly;
}
.sch-cat-cell {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    grid-template-columns: minmax(0, 1fr);
    overflow: hidden;
    font-size: var(--dc-fs-11);
}
.sch-cat-icon { min-height: 0; display: flex; justify-content: center; align-items: center; }
.sch-cat-profile { width: 100%; height: 100%; min-width: 0; min-height: 0; }
.sch-cat-label { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.sch-cat .sch-cat-detail {
    left: auto;
    right: calc(100% + var(--dc-space-3));
    transform: translateY(-50%);
    width: min(22rem, 32vw);
    box-sizing: border-box;
}
.sch-cat-shape { display: grid; grid-template-columns: repeat(var(--columns), var(--dc-icon-sm)); }
.sch-cat-shape span { aspect-ratio: 1; background: var(--dc-bg-0); border: 1px solid var(--dc-bg-2); }
.sch-cat-shape .filled { background: var(--dc-gold); }
@media (max-height: 32rem) {
    .sch-cat-sub { display: none; }
    .sch-cat-tabs { flex-wrap: nowrap; overflow-x: auto; white-space: nowrap; }
}

@media (max-width: 47.5em) {
    .sch-cat-form { top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset)); max-width: var(--dc-usable-width); flex-wrap: wrap; }
    .sch-cat { width: var(--dc-usable-width); top: auto; height: 44dvh; }
}
</style>
