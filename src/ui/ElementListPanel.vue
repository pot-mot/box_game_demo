<script setup lang="ts">
import {computed, ref, type ShallowRef} from 'vue'
import type {EntityType} from '../entity/constants.ts'
import type {StringLocaleKey} from '../i18n/index.ts'
import {useI18n} from '../i18n/vue.ts'
import PanelDisclosure from './PanelDisclosure.vue'
import ElementListRow from './ElementListRow.vue'

/** 实体列表分组标识（与展示名解耦，展示名走本地化） */
const ENTITY_GROUPS = ['character', 'box', 'area', 'terrain', 'building', 'fragment', 'interactable', 'item', 'diorama', 'slope', 'other'] as const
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
    diorama: 'diorama',
    slope_block: 'slope',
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
    diorama: 'element.group.diorama',
    slope: 'element.group.slope',
    other: 'element.group.other',
}

export interface ElementRowSnapshot {
    readonly parentId?: number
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
    const children = new Map<number, ElementRowSnapshot[]>()
    for (const row of props.rows.value) {
        if (row.type === 'diorama') children.set(row.id, [])
    }
    const map = new Map<EntityGroup, ElementRowSnapshot[]>()
    for (const row of props.rows.value) {
        const nested = row.parentId === undefined ? undefined : children.get(row.parentId)
        if (nested) {
            nested.push(row)
            continue
        }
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
        items: (map.get(group) ?? []).map(row => ({
            row, children: row.type === 'diorama' ? children.get(row.id) : undefined,
        })),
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
                <template v-for="{row, children} in section.items" :key="row.key">
                    <ElementListRow :row="row" :actions="props" />
                    <div v-if="children?.length" class="dc-list dc-list-children">
                        <ElementListRow v-for="child in children" :key="child.key" :row="child" :actions="props" />
                    </div>
                </template>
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

.dc-list-children {
    margin-left: var(--dc-space-2);
    padding-left: var(--dc-space-2);
    border-left: 1px solid var(--dc-border);
}
</style>
