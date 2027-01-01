<script setup lang="ts">
import {computed, ref, type Ref} from 'vue'
import type {EntityType} from '../entity/constants.ts'
import {useI18n} from '../i18n/vue.ts'
import Icon from './icons/Icon.vue'
import PanelDisclosure from './PanelDisclosure.vue'
import ElementListGroup from './ElementListGroup.vue'
import {buildElementTree, type ElementRowSnapshot} from './element_list_tree.ts'

export type {ElementRowSnapshot} from './element_list_tree.ts'

const props = defineProps<{
    readonly rows: Ref<readonly ElementRowSnapshot[]>
    readonly onSelect: (type: EntityType, id: number) => void
    readonly onDelete?: (type: EntityType, id: number) => void
    readonly onHover?: (type: EntityType | undefined, id: number | undefined) => void
}>()

const {t} = useI18n()
const collapsed = ref(false)
const searchQuery = ref('')
const expandedState = ref<Record<string, boolean>>({})

const toggleCollapsed = (): void => {
    collapsed.value = !collapsed.value
    if (collapsed.value) props.onHover?.(undefined, undefined)
}

const tree = computed(() =>
    buildElementTree(props.rows.value, searchQuery.value, t, t('element.node.root')),
)

const isSearching = computed(() => searchQuery.value.trim().length > 0)
const isEmpty = computed(() => props.rows.value.length === 0)
const isNoMatch = computed(() => !isEmpty.value && tree.value.groups.length === 0)

const isExpanded = (key: string, defaultExpanded: boolean): boolean =>
    expandedState.value[key] ?? defaultExpanded

const toggleNode = (key: string, defaultExpanded: boolean): void => {
    const current = isExpanded(key, defaultExpanded)
    expandedState.value = {...expandedState.value, [key]: !current}
}

const setAllExpanded = (expanded: boolean): void => {
    const next: Record<string, boolean> = {...expandedState.value}
    for (const key of tree.value.collapsibleKeys) {
        next[key] = expanded
    }
    expandedState.value = next
}

const clearSearch = (): void => {
    searchQuery.value = ''
}
</script>

<template>
    <div id="element-list-panel" class="dc-panel dc-panel--compact element-list-panel">
        <PanelDisclosure class="element-list-toggle" :expanded="!collapsed" controls="element-list-content" @toggle="toggleCollapsed">
            {{ t('element.title') }} ({{ props.rows.value.length }})
        </PanelDisclosure>
        <div v-show="!collapsed" id="element-list-content" class="dc-list dc-scroll element-list-content" @mouseleave="props.onHover?.(undefined, undefined)">
            <div v-if="!isEmpty" class="element-list-toolbar">
                <div class="element-list-search">
                    <input
                        v-model="searchQuery"
                        type="search"
                        class="dc-input element-list-search__input"
                        :placeholder="t('element.search_placeholder')"
                        :aria-label="t('element.search_placeholder')"
                    />
                    <button
                        v-if="isSearching"
                        type="button"
                        class="element-list-search__clear"
                        :title="t('element.search_clear')"
                        :aria-label="t('element.search_clear')"
                        @click="clearSearch"
                    >
                        <Icon name="close" size="sm" />
                    </button>
                </div>
                <div class="element-list-toolbar__actions">
                    <button
                        type="button"
                        class="dc-btn element-list-toolbar__btn"
                        @click="setAllExpanded(true)"
                    >
                        {{ t('element.expand_all') }}
                    </button>
                    <button
                        type="button"
                        class="dc-btn element-list-toolbar__btn"
                        @click="setAllExpanded(false)"
                    >
                        {{ t('element.collapse_all') }}
                    </button>
                </div>
            </div>
            <ElementListGroup
                :groups="tree.groups"
                :depth="0"
                :force-expand="isSearching"
                :is-expanded="isExpanded"
                :on-toggle="toggleNode"
                :actions="props"
            />
            <div v-if="isEmpty" class="dc-list-empty">
                {{ t('element.empty') }}
            </div>
            <div v-else-if="isNoMatch" class="dc-list-empty">
                {{ t('element.no_match') }}
            </div>
        </div>
    </div>
</template>

<style scoped>
.element-list-panel {
    font-family: var(--dc-font-body);
    user-select: none;
}

.element-list-content {
    max-height: 36vh;
}

.element-list-toolbar {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-1);
    padding-bottom: var(--dc-space-1);
    margin-bottom: var(--dc-space-1);
    border-bottom: 1px solid var(--dc-border);
}

.element-list-search {
    position: relative;
    display: flex;
    align-items: center;
}

.element-list-search__input {
    width: 100%;
    padding-right: var(--dc-space-5);
    font-family: inherit;
    font-size: var(--dc-fs-12);
}

.element-list-search__clear {
    position: absolute;
    right: var(--dc-space-1);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--dc-text-mute);
    cursor: pointer;
}

.element-list-search__clear:hover {
    color: var(--dc-text);
}

.element-list-toolbar__actions {
    display: flex;
    gap: var(--dc-space-1);
}

.element-list-toolbar__btn {
    flex: 1;
    padding: var(--dc-space-half) var(--dc-space-1);
    font-family: inherit;
    font-size: var(--dc-fs-12);
}
</style>
