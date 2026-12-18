<script setup lang="ts">
import {reactive} from 'vue'
import type {CharacterDebugView} from '../../character/debug_views.ts'
import {CHARACTER_DEBUG_VIEWS} from '../../character/debug_views.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import type {EditDebugViewSource} from './debug_view_panel.ts'

const DEBUG_LABEL_KEYS: Record<CharacterDebugView, StringLocaleKey> = {
    collision: 'edit.debug.collision',
    attack: 'edit.debug.attack',
    hurt: 'edit.debug.hurt',
    detect: 'edit.debug.detect',
    vision: 'edit.debug.vision',
}

const props = defineProps<{
    readonly source: EditDebugViewSource
}>()

const {t} = useI18n()

const checkedMap = reactive<Record<CharacterDebugView, boolean>>({
    collision: false,
    attack: false,
    hurt: false,
    detect: false,
    vision: false,
})

for (const view of CHARACTER_DEBUG_VIEWS) {
    props.source.setDebugVisible(view, false)
}

const onToggle = (view: CharacterDebugView, e: Event): void => {
    const input = e.target as HTMLInputElement
    checkedMap[view] = input.checked
    props.source.setDebugVisible(view, input.checked)
}
</script>

<template>
    <div id="edit-debug-panel" class="dc-panel edit-debug-panel">
        <div class="dc-panel__title">
            {{ t('edit.debug.title') }}
        </div>
        <div class="edit-debug-grid">
            <label
                v-for="view in CHARACTER_DEBUG_VIEWS"
                :key="view"
                class="dc-label edit-debug-item"
            >
                <input
                    :id="`edit-debug-${view}`"
                    type="checkbox"
                    class="dc-check"
                    :checked="checkedMap[view]"
                    @change="onToggle(view, $event)"
                >
                <span>{{ t(DEBUG_LABEL_KEYS[view]) }}</span>
            </label>
        </div>
    </div>
</template>

<style scoped>
.edit-debug-panel {
    position: fixed;
    top: 120px;
    left: var(--dc-space-4);
    padding: var(--dc-space-2) var(--dc-space-3);
    min-width: 360px;
    user-select: none;
}

.edit-debug-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--dc-space-1) var(--dc-space-3);
    margin-top: var(--dc-space-1);
}

.edit-debug-item {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
}
</style>
