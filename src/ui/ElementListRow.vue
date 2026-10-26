<script setup lang="ts">
import {useI18n} from '../i18n/vue.ts'
import Icon from './icons/Icon.vue'
import type {ElementRowSnapshot} from './ElementListPanel.vue'
import type {EntityType} from '../entity/constants.ts'

defineProps<{
    readonly row: ElementRowSnapshot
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
        <span class="dc-list-badge" :style="{background: row.badgeColor}">{{ row.badgeLabel }}</span>
        <span class="dc-list-info">{{ row.rowText }}</span>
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
