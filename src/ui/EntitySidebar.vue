<script setup lang="ts">
import type {ShallowRef} from 'vue'
import type {EntityType} from '../entity/constants.ts'
import DebugViewPanel, {type DebugViewSource} from './DebugViewPanel.vue'
import ElementListPanel, {type ElementRowSnapshot} from './ElementListPanel.vue'

const props = defineProps<{
    readonly top?: number
    readonly label?: string
    readonly debug?: DebugViewSource
    readonly rows: ShallowRef<readonly ElementRowSnapshot[]>
    readonly onSelect: (type: EntityType, id: number) => void
    readonly onDelete?: (type: EntityType, id: number) => void
    readonly onHover?: (type: EntityType | undefined, id: number | undefined) => void
}>()
</script>

<template>
    <aside
        class="entity-sidebar dc-scroll"
        :aria-label="props.label"
        :style="props.top === undefined ? undefined : {top: `${props.top}px`}"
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
    inset: var(--dc-space-4) auto var(--dc-space-4) var(--dc-space-4);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
    width: min(26rem, 46vw);
    pointer-events: none;
}

.entity-sidebar > :deep(.dc-panel) {
    flex: none;
    pointer-events: auto;
}
</style>
