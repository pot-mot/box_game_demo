<script setup lang="ts">
import {reactive, ref} from 'vue'
import {CHARACTER_DEBUG_VIEWS, type CharacterDebugView} from '../character/debug_views.ts'
import type {StringLocaleKey} from '../i18n/index.ts'
import {useI18n} from '../i18n/vue.ts'
import PanelDisclosure from './PanelDisclosure.vue'

export interface DebugViewSource {
    readonly setDebugVisible: (view: CharacterDebugView, visible: boolean) => void
    readonly setDebugFocusedOnly: (focusedOnly: boolean) => void
}

const DEBUG_LABEL_KEYS: Record<CharacterDebugView, StringLocaleKey> = {
    collision: 'edit.debug.collision',
    attack: 'edit.debug.attack',
    hurt: 'edit.debug.hurt',
    detect: 'edit.debug.detect',
    vision: 'edit.debug.vision',
}

const props = defineProps<{
    readonly source: DebugViewSource
}>()

const {t} = useI18n()
const focusedOnly = ref(false)
const expanded = ref(true)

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

const onFocusToggle = (e: Event): void => {
    const input = e.target as HTMLInputElement
    focusedOnly.value = input.checked
    props.source.setDebugFocusedOnly(input.checked)
}
</script>

<template>
    <div id="edit-debug-panel" class="dc-panel dc-panel--compact edit-debug-panel">
        <PanelDisclosure :expanded="expanded" controls="edit-debug-content" @toggle="expanded = !expanded">
            {{ t('edit.debug.title') }}
        </PanelDisclosure>
        <div v-show="expanded" id="edit-debug-content">
            <label class="dc-label edit-debug-item edit-debug-scope">
                <input id="edit-debug-focused-only" type="checkbox" class="dc-check" :checked="focusedOnly" @change="onFocusToggle">
                <span>{{ t('edit.debug.focused_only') }}</span>
            </label>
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
    </div>
</template>

<style scoped>
.edit-debug-panel {
    user-select: none;
}

.edit-debug-scope {
    margin-top: var(--dc-space-1);
}

.edit-debug-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 7rem), 1fr));
    gap: var(--dc-space-1) var(--dc-space-3);
    margin-top: var(--dc-space-1);
}

.edit-debug-item {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    cursor: pointer;
}
</style>
