<script setup lang="ts">
import type {Ref} from 'vue'
import type {EntityType} from '../entity/constants.ts'
import DebugViewPanel, {type DebugViewSource} from './DebugViewPanel.vue'
import ElementListPanel, {type ElementRowSnapshot} from './ElementListPanel.vue'

const props = defineProps<{
    readonly belowToolbar?: boolean
    readonly label?: string
    readonly debug?: DebugViewSource
    readonly rows: Ref<readonly ElementRowSnapshot[]>
    readonly onSelect: (type: EntityType, id: number) => void
    readonly onDelete?: (type: EntityType, id: number) => void
    readonly onHover?: (type: EntityType | undefined, id: number | undefined) => void
}>()
</script>

<template>
    <aside
        class="entity-sidebar dc-scroll"
        :aria-label="props.label"
        :class="{'entity-sidebar--below-toolbar': props.belowToolbar}"
    >
        <DebugViewPanel v-if="props.debug" :source="props.debug" />
        <ElementListPanel
            :rows="props.rows"
            :on-select="props.onSelect"
            :on-delete="props.onDelete"
            :on-hover="props.onHover"
        />
        <slot />
    </aside>
</template>

<style scoped>
.entity-sidebar {
    position: fixed;
    inset: var(--dc-edge-top) auto calc(var(--dc-edge-bottom) + var(--dc-toolbar-offset) + var(--dc-space-2)) var(--dc-edge-left);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
    width: min(26rem, 46vw);
    height: fit-content;
    max-height: calc(var(--dc-usable-height) - var(--dc-toolbar-offset) - var(--dc-space-2));
    pointer-events: none;
}

.entity-sidebar--below-toolbar {
    top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset));
}

body:has(#terrain-sculpt-panel[data-visible="true"], #building-brush-panel[data-visible="true"]) .entity-sidebar {
    max-height: min(46vh, calc(var(--dc-usable-height) - var(--dc-toolbar-offset) - 14rem));
}

.entity-sidebar > :deep(.dc-panel) {
    flex: none;
    pointer-events: auto;
}

.entity-sidebar > :deep(.element-list-panel) {
    display: flex;
    flex-direction: column;
    flex-shrink: 1;
    min-height: 5rem;
}

.entity-sidebar :deep(.element-list-content) {
    flex: 1;
    min-height: 0;
}

.entity-sidebar :deep(.element-list-toggle) {
    flex: none;
}

.entity-sidebar > :deep(.element-list-panel:has([aria-expanded="false"])) {
    min-height: auto;
}

@media (max-width: 68.75em), (max-height: 33.75em) {
    .entity-sidebar {
        width: min(18rem, 48vw);
        pointer-events: auto;
        height: fit-content;
        max-height: calc(var(--dc-usable-height) - var(--dc-toolbar-offset) - var(--dc-space-2));
        gap: var(--dc-space-1);
    }
    .entity-sidebar--below-toolbar {
        top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset));
        max-height: calc(var(--dc-usable-height) - var(--dc-toolbar-offset));
    }
    .entity-sidebar > :deep(.dc-panel--compact) { padding: var(--dc-space-1) var(--dc-space-2); }
    .entity-sidebar :deep(.element-list-content) { max-height: none; }
}
@media (max-width: 51.25em) {
    .entity-sidebar { max-height: calc(var(--dc-usable-height) - 2 * var(--dc-toolbar-offset) - var(--dc-space-2)); }
}
@media (orientation: portrait) and (max-width: 37.5em) {
    .entity-sidebar { max-height: min(46dvh, var(--dc-usable-height) - 2 * var(--dc-toolbar-offset) - var(--dc-space-2)); width: min(18rem, 70vw); }
}
@media (orientation: portrait) and (max-width: 37.5em) {
    body:has(.entity-panel-shell) .entity-sidebar {
        max-height: calc((var(--dc-usable-height) - 2 * var(--dc-toolbar-offset) - var(--dc-space-2)) / 2);
    }
}
</style>
