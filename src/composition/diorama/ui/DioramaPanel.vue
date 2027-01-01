<script setup lang="ts">
import {onMounted, ref} from 'vue'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'

const props = defineProps<{readonly editor: HTMLElement}>()
const host = ref<HTMLElement>()
// 动态蓝图表单由面板控制器持有，挂载时保留尚未应用的编辑内容。
onMounted(() => host.value?.appendChild(props.editor))
</script>

<template>
    <EntityPanelShell id="diorama-panel" title-key="entity.diorama_control" :z-index="30" class="diorama-panel">
        <div ref="host" class="diorama-panel__host" />
    </EntityPanelShell>
</template>

<style scoped>
.diorama-panel {
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

@media (min-width: 68.76em) and (min-height: 33.76em) {
    .diorama-panel {
        width: min(23.75rem, var(--dc-usable-width));
        max-height: 84vh;
    }
}

.diorama-panel__host {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.diorama-panel__host :deep(.diorama-editor) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
}

.diorama-panel__host :deep(.diorama-tabs) {
    display: flex;
    gap: var(--dc-space-1);
    border-bottom: 1px solid var(--dc-border);
    padding-bottom: var(--dc-space-1);
    flex: none;
}

.diorama-panel__host :deep(.diorama-tab) {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--dc-space-1);
    padding: var(--dc-space-1) var(--dc-space-1);
    border: 0;
    border-radius: var(--dc-radius-sm);
    background: transparent;
    color: var(--dc-text-mute);
    font-size: var(--dc-fs-12);
    cursor: pointer;
    transition: background var(--dc-transition), color var(--dc-transition);
}

.diorama-panel__host :deep(.diorama-tab:hover) {
    background: var(--dc-bg-3);
    color: var(--dc-text);
}

.diorama-panel__host :deep(.diorama-tab.is-active) {
    background: color-mix(in srgb, var(--dc-blue) 28%, transparent);
    color: var(--dc-text);
    font-weight: 700;
}

.diorama-panel__host :deep(.diorama-tab__count) {
    font-size: var(--dc-fs-10);
    color: var(--dc-text-mute);
    font-weight: 400;
}

.diorama-panel__host :deep(.diorama-body) {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
}

.diorama-panel__host :deep(.diorama-pane) {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
}

.diorama-panel__host :deep(.diorama-pane[hidden]) {
    display: none;
}

.diorama-panel__host :deep(.diorama-size-box) {
    gap: var(--dc-space-1);
}

.diorama-panel__host :deep(.diorama-size-axis) {
    flex: 1;
}

.diorama-panel__host :deep(.diorama-summary) {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--dc-space-1);
    padding: var(--dc-space-2);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius-sm);
    background: var(--dc-bg-2);
}

.diorama-panel__host :deep(.diorama-summary__cell) {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--dc-space-half);
}

.diorama-panel__host :deep(.diorama-summary__val) {
    font-size: var(--dc-fs-14);
    font-weight: 700;
    color: var(--dc-text);
}

.diorama-panel__host :deep(.diorama-summary__lbl) {
    font-size: var(--dc-fs-10);
    color: var(--dc-text-mute);
}

.diorama-panel__host :deep(.diorama-overview-actions) {
    gap: var(--dc-space-2);
}

.diorama-panel__host :deep(.diorama-toolbar) {
    gap: var(--dc-space-1);
    flex-wrap: wrap;
}

.diorama-panel__host :deep(.diorama-toolbar .dc-btn) {
    display: inline-flex;
    align-items: center;
    gap: var(--dc-space-1);
}

.diorama-panel__host :deep(.diorama-item-list .dc-list-row) {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
}

.diorama-panel__host :deep(.diorama-filter) {
    width: 100%;
    font-size: var(--dc-fs-11);
}

.diorama-panel__host :deep(.diorama-item-list) {
    max-height: 11rem;
    overflow-y: auto;
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius-sm);
    padding: var(--dc-space-1);
}

.diorama-panel__host :deep(.diorama-fold__summary) {
    cursor: pointer;
    font-weight: 700;
}

.diorama-panel__host :deep(.diorama-json) {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
}

.diorama-panel__host :deep(.diorama-json__input) {
    width: 100%;
    min-height: 12rem;
    resize: vertical;
    white-space: pre;
    font-family: var(--dc-font-mono);
    font-size: var(--dc-fs-11);
}

.diorama-panel__host :deep(.diorama-footer) {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-1);
    padding-top: var(--dc-space-2);
    border-top: 1px solid var(--dc-border);
}

.diorama-panel__host :deep(.diorama-footer__actions) {
    gap: var(--dc-space-2);
    align-items: center;
}

.diorama-panel__host :deep(.diorama-footer__apply) {
    flex: 1;
}

.diorama-panel__host :deep(.diorama-footer__unsaved) {
    flex: none;
}

.diorama-panel__host :deep(.diorama-diagnostics) {
    max-height: 5.5rem;
    white-space: pre-wrap;
    font-size: var(--dc-fs-11);
    color: var(--dc-text-mute);
}

.diorama-panel__host :deep(.diorama-diagnostics[data-severity="error"]) {
    color: var(--dc-red);
}

.diorama-panel__host :deep(.diorama-diagnostics[data-severity="warning"]) {
    color: var(--dc-amber);
}
</style>
