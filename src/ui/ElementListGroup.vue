<script setup lang="ts">
import {useI18n} from '../i18n/vue.ts'
import type {EntityType} from '../entity/constants.ts'
import Icon from './icons/Icon.vue'
import ElementListRow from './ElementListRow.vue'
import {GROUP_ICONS, type ElementTypeGroup} from './element_list_tree.ts'

defineOptions({name: 'ElementListGroup'})

const props = defineProps<{
    readonly groups: readonly ElementTypeGroup[]
    readonly depth: number
    readonly forceExpand: boolean
    readonly isExpanded: (key: string, defaultExpanded: boolean) => boolean
    readonly onToggle: (key: string, defaultExpanded: boolean) => void
    readonly actions: {
        readonly onSelect: (type: EntityType, id: number) => void
        readonly onDelete?: (type: EntityType, id: number) => void
        readonly onHover?: (type: EntityType | undefined, id: number | undefined) => void
    }
}>()

const {t} = useI18n()

const groupExpanded = (key: string): boolean =>
    props.forceExpand || props.isExpanded(key, props.depth === 0)

const nodeExpanded = (key: string): boolean =>
    props.forceExpand || props.isExpanded(key, false)
</script>

<template>
    <div
        v-for="(section, index) in props.groups"
        :key="section.key"
        class="dc-list"
    >
        <button
            type="button"
            class="dc-list-group-title"
            :class="{'dc-list-group-title--first': index === 0}"
            :aria-expanded="groupExpanded(section.key)"
            @click="props.onToggle(section.key, props.depth === 0)"
        >
            <Icon :name="groupExpanded(section.key) ? 'chevron-down' : 'chevron-right'" size="sm" />
            <Icon :name="GROUP_ICONS[section.group]" size="sm" class-name="dc-list-group-icon" />
            <span class="dc-list-group-label">{{ t(section.labelKey) }}</span>
            <span class="dc-list-group-count">({{ section.totalCount }})</span>
        </button>
        <template v-if="groupExpanded(section.key)">
            <template v-for="item in section.items" :key="item.row.key">
                <ElementListRow
                    :row="item.row"
                    :actions="props.actions"
                    :expandable="item.nodeGroups.length > 0"
                    :expanded="nodeExpanded(item.row.key)"
                    :child-count="item.nodeGroups.length > 0 ? item.totalDescendants : undefined"
                    :on-toggle-expand="() => props.onToggle(item.row.key, false)"
                />
                <div
                    v-if="item.nodeGroups.length > 0 && nodeExpanded(item.row.key)"
                    class="dc-list dc-list-children"
                >
                    <div
                        v-for="nodeGroup in item.nodeGroups"
                        :key="nodeGroup.key"
                        class="dc-list"
                    >
                        <button
                            type="button"
                            class="dc-list-node-title"
                            :data-node-id="nodeGroup.nodeId"
                            :aria-expanded="nodeExpanded(nodeGroup.key)"
                            @click="props.onToggle(nodeGroup.key, false)"
                        >
                            <Icon :name="nodeExpanded(nodeGroup.key) ? 'chevron-down' : 'chevron-right'" size="sm" />
                            <Icon :name="nodeGroup.isRootZone ? 'map-pin' : 'diorama-group'" size="sm" class-name="dc-list-group-icon" />
                            <span class="dc-list-group-label">
                                {{ nodeGroup.isRootZone ? t('element.node.root') : nodeGroup.nodeId }}
                            </span>
                            <span class="dc-list-group-count">({{ nodeGroup.totalCount }})</span>
                        </button>
                        <div
                            v-if="nodeExpanded(nodeGroup.key)"
                            class="dc-list dc-list-children"
                        >
                            <ElementListGroup
                                :groups="nodeGroup.groups"
                                :depth="props.depth + 1"
                                :force-expand="props.forceExpand"
                                :is-expanded="props.isExpanded"
                                :on-toggle="props.onToggle"
                                :actions="props.actions"
                            />
                        </div>
                    </div>
                </div>
            </template>
        </template>
    </div>
</template>

<style scoped>
.dc-list-group-title,
.dc-list-node-title {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
    width: 100%;
    background: transparent;
    border: 0;
    text-align: start;
    cursor: pointer;
    font-family: inherit;
    font-size: var(--dc-fs-12);
    line-height: 1.35;
    color: var(--dc-text-dim);
    padding: var(--dc-space-1) var(--dc-space-1) 0;
    border-radius: var(--dc-radius-sm);
}

.dc-list-group-title {
    font-weight: 600;
    margin-top: var(--dc-space-1);
    border-top: 1px solid var(--dc-border);
    border-radius: 0;
}

.dc-list-node-title {
    font-weight: 500;
}

.dc-list-group-title:hover,
.dc-list-node-title:hover {
    color: var(--dc-text);
    background: var(--dc-bg-3);
}

.dc-list-group-title--first {
    border-top: none;
    margin-top: 0;
    padding-top: 0;
}

.dc-list-group-icon {
    flex: none;
    color: var(--dc-text-mute);
}

.dc-list-group-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.dc-list-group-count {
    font-size: var(--dc-fs-11);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    color: var(--dc-text-mute);
    flex: none;
}

.dc-list-children {
    margin-left: var(--dc-space-2);
    padding-left: var(--dc-space-2);
    border-left: 1px solid var(--dc-border);
}
</style>
