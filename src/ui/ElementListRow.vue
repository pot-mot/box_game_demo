<script setup lang="ts">
import {useI18n} from '../i18n/vue.ts'
import Icon from './icons/Icon.vue'
import type {ElementRowSnapshot} from './ElementListPanel.vue'
import {TYPE_ICONS} from './element_list_tree.ts'
import type {EntityType} from '../entity/constants.ts'

defineProps<{
    readonly row: ElementRowSnapshot
    readonly expandable?: boolean
    readonly expanded?: boolean
    readonly childCount?: number
    readonly onToggleExpand?: () => void
    readonly actions: {
        readonly onSelect: (type: EntityType, id: number) => void
        readonly onDelete?: (type: EntityType, id: number) => void
        readonly onHover?: (type: EntityType | undefined, id: number | undefined) => void
    }
}>()

const {t} = useI18n()
</script>

<template>
    <div
        class="dc-list-row"
        :class="{'is-selected': row.selected}"
        :data-id="String(row.id)"
        :data-type="row.type"
        :tabindex="actions.onDelete === undefined ? 0 : undefined"
        :role="actions.onDelete === undefined ? 'button' : undefined"
        @click="actions.onSelect(row.type, row.id)"
        @keydown.enter.self="actions.onSelect(row.type, row.id)"
        @keydown.space.self.prevent="actions.onSelect(row.type, row.id)"
        @mouseenter="actions.onHover?.(row.type, row.id)"
    >
        <button
            v-if="expandable"
            type="button"
            class="dc-list-expand"
            :aria-expanded="Boolean(expanded)"
            @click.stop="onToggleExpand?.()"
        >
            <Icon :name="expanded ? 'chevron-down' : 'chevron-right'" size="sm" />
        </button>
        <Icon
            :name="TYPE_ICONS[row.type]"
            size="sm"
            class-name="dc-list-type-icon"
            :style="{color: row.badgeColor}"
        />
        <span
            v-if="row.type === 'character'"
            class="dc-list-faction"
            :style="{color: row.badgeColor}"
        >{{ row.badgeLabel }}</span>
        <span class="dc-list-info" :title="row.rowText">{{ row.rowText }}</span>
        <span v-if="expandable && childCount !== undefined" class="dc-list-count">{{ childCount }}</span>
        <button
            v-if="actions.onDelete !== undefined"
            type="button"
            class="dc-list-del ep-del"
            :title="t('element.delete')"
            @click.stop="actions.onDelete?.(row.type, row.id)"
        >
            <Icon name="close" size="sm" />
        </button>
    </div>
</template>

<style scoped>
.dc-list-row {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
    padding: var(--dc-space-half) var(--dc-space-1);
    border-radius: var(--dc-radius-sm);
    font-family: inherit;
    font-size: var(--dc-fs-12);
    line-height: 1.35;
    color: var(--dc-text);
    cursor: pointer;
    transition: background var(--dc-transition);
}

.dc-list-row:hover {
    background: var(--dc-bg-3);
}

.dc-list-row.is-selected {
    background: color-mix(in srgb, var(--dc-blue) 32%, transparent);
}

.dc-list-type-icon {
    flex: none;
}

.dc-list-faction {
    font-size: var(--dc-fs-11);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    flex: none;
    line-height: 1;
}

.dc-list-expand {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--dc-text-mute);
    cursor: pointer;
    flex: none;
}

.dc-list-expand:hover {
    color: var(--dc-text);
}

.dc-list-count {
    font-size: var(--dc-fs-11);
    font-variant-numeric: tabular-nums;
    color: var(--dc-text-mute);
    flex: none;
}

@media (max-width: 68.75em), (max-height: 33.75em) {
    .dc-list-row { font-size: var(--dc-fs-12); padding: 0; min-height: 1.875rem; }
    .dc-list-del { width: 1.875rem; height: 1.875rem; flex: none; }
}
</style>
