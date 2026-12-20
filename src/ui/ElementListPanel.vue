<script setup lang="ts">
import {computed, ref, type ShallowRef} from 'vue'
import type {EntityType} from '../entity/constants.ts'
import type {StringLocaleKey} from '../i18n/index.ts'
import {useI18n} from '../i18n/vue.ts'
import Icon from './icons/Icon.vue'
import PanelDisclosure from './PanelDisclosure.vue'

/** 实体列表分组标识（与展示名解耦，展示名走本地化） */
const ENTITY_GROUPS = ['character', 'box', 'area', 'terrain', 'building', 'fragment', 'interactable', 'item', 'other'] as const
type EntityGroup = typeof ENTITY_GROUPS[number]

const TYPE_GROUPS: Record<EntityType, EntityGroup> = {
    character: 'character',
    'box': 'box',
    'area': 'area',
    terrain: 'terrain',
    'building_generator': 'building',
    'fragment/common': 'fragment',
    'interactable': 'interactable',
    item: 'item',
}

const GROUP_LABELS: Record<EntityGroup, StringLocaleKey> = {
    character: 'element.group.character',
    box: 'element.group.box',
    area: 'element.group.area',
    terrain: 'element.group.terrain',
    building: 'element.group.building',
    fragment: 'element.group.fragment',
    interactable: 'element.group.interactable',
    item: 'element.group.item',
    other: 'element.group.other',
}

export interface ElementRowSnapshot {
    readonly key: string
    readonly id: number
    readonly type: EntityType
    readonly badgeLabel: string
    readonly badgeColor: string
    readonly rowText: string
    readonly selected: boolean
}

const props = defineProps<{
    readonly rows: ShallowRef<readonly ElementRowSnapshot[]>
    readonly onSelect: (type: EntityType, id: number) => void
    readonly onDelete?: (type: EntityType, id: number) => void
    readonly onHover?: (type: EntityType | undefined, id: number | undefined) => void
}>()

const {t} = useI18n()
const collapsed = ref(false)

const toggleCollapsed = (): void => {
    collapsed.value = !collapsed.value
    if (collapsed.value) props.onHover?.(undefined, undefined)
}

const groupedRows = computed(() => {
    const map = new Map<EntityGroup, ElementRowSnapshot[]>()
    for (const row of props.rows.value) {
        const group = TYPE_GROUPS[row.type] ?? 'other'
        let list = map.get(group)
        if (list === undefined) {
            list = []
            map.set(group, list)
        }
        list.push(row)
    }
    return ENTITY_GROUPS.map(group => ({
        group,
        labelKey: GROUP_LABELS[group],
        items: map.get(group) ?? [],
    })).filter(section => section.items.length > 0)
})

const isEmpty = computed(() => props.rows.value.length === 0)
</script>

<template>
    <div id="element-list-panel" class="dc-panel dc-panel--compact element-list-panel">
        <PanelDisclosure class="element-list-toggle" :expanded="!collapsed" controls="element-list-content" @toggle="toggleCollapsed">
            {{ t('element.title') }} ({{ props.rows.value.length }})
        </PanelDisclosure>
        <div v-show="!collapsed" id="element-list-content" class="dc-list dc-scroll element-list-content" @mouseleave="props.onHover?.(undefined, undefined)">
            <div
                v-for="(section, index) in groupedRows"
                :key="section.group"
                class="dc-list"
            >
                <div
                    class="dc-list-group-title"
                    :class="{'dc-list-group-title--first': index === 0}"
                >
                    {{ t(section.labelKey) }}
                </div>
                <div
                    v-for="row in section.items"
                    :key="row.key"
                    class="dc-list-row"
                    :class="{'is-selected': row.selected}"
                    :data-id="String(row.id)"
                    :data-type="row.type"
                    :tabindex="props.onDelete === undefined ? 0 : undefined"
                    :role="props.onDelete === undefined ? 'button' : undefined"
                    @click="props.onSelect(row.type, row.id)"
                    @keydown.enter.self="props.onSelect(row.type, row.id)"
                    @keydown.space.self.prevent="props.onSelect(row.type, row.id)"
                    @mouseenter="props.onHover?.(row.type, row.id)"
                >
                    <span class="dc-list-badge" :style="{background: row.badgeColor}">{{ row.badgeLabel }}</span>
                    <span class="dc-list-info">{{ row.rowText }}</span>
                    <button
                        v-if="props.onDelete !== undefined"
                        type="button"
                        class="dc-list-del ep-del"
                        :title="t('element.delete')"
                        @click.stop="props.onDelete?.(row.type, row.id)"
                    >
                        <Icon name="close" size="sm" />
                    </button>
                </div>
            </div>
            <div v-if="isEmpty" class="dc-list-empty">
                {{ t('element.empty') }}
            </div>
        </div>
    </div>
</template>

<style scoped>
.element-list-panel {
    user-select: none;
}

.element-list-content {
    max-height: 36vh;
}

.dc-list-group-title {
    font-size: var(--dc-fs-11);
    font-weight: 700;
    color: var(--dc-text-mute);
    padding: var(--dc-space-1) var(--dc-space-1) 0;
    margin-top: var(--dc-space-1);
    border-top: 1px solid var(--dc-border);
}

.dc-list-group-title--first {
    border-top: none;
    margin-top: 0;
    padding-top: 0;
}

.dc-list-row {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
    padding: 2px var(--dc-space-1);
    border-radius: var(--dc-radius-sm);
    cursor: pointer;
    transition: background var(--dc-transition);
}

.dc-list-row:hover {
    background: var(--dc-bg-3);
}

.dc-list-row.is-selected {
    background: color-mix(in srgb, var(--dc-blue) 32%, transparent);
}

.dc-list-badge {
    font-size: var(--dc-fs-10);
    padding: 1px var(--dc-space-1);
    border-radius: var(--dc-radius-sm);
    margin-right: var(--dc-space-1);
    color: var(--dc-text);
}
</style>
