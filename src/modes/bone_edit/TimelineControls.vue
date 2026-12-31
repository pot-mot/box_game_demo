<script setup lang="ts">
import {HANDEDNESS, HANDEDNESS_LABELS} from '../../character/handedness.ts'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../../ui/icons/Icon.vue'
import {
    ANIM_SELECT_ID,
    BONE_FORM_SELECT_ID,
    BONE_TIMELINE_ZOOM_ID,
    HANDEDNESS_SELECT_ID,
    TIMELINE_MAX_PX_PER_SEC,
    TIMELINE_MIN_PX_PER_SEC,
} from './constants.ts'

const props = defineProps<{
    readonly onDragStart: (e: MouseEvent) => void
}>()

const {t} = useI18n()
</script>

<template>
    <div
        class="tl-handle"
        :title="t('bone_edit.timeline.drag_height')"
        @mousedown.prevent="props.onDragStart"
    />
    <div data-timeline-bar class="tl-bar">
        <span>{{ t('bone_edit.form') }}</span>
        <select
            :id="BONE_FORM_SELECT_ID"
            class="dc-select tl-form-select"
            :title="t('bone_edit.form.select_title')"
        />
        <button id="bone-timeline-play" type="button" class="dc-btn tl-btn" :title="t('bone_edit.timeline.play_pause')">
            <Icon name="play" size="sm" />
        </button>
        <button id="bone-timeline-stop" type="button" class="dc-btn tl-btn" :title="t('bone_edit.timeline.stop')">
            <Icon name="stop" size="sm" />
        </button>
        <label class="dc-label tl-loop">
            <span>{{ t('bone_edit.timeline.loop') }}</span>
            <input data-timeline-loop type="checkbox" class="dc-check">
        </label>
        <select
            :id="ANIM_SELECT_ID"
            class="dc-select tl-anim-select"
            :title="t('bone_edit.timeline.anim_list_title')"
        />
        <button data-timeline-new type="button" class="dc-btn tl-btn">
            {{ t('bone_edit.timeline.new_anim') }}
        </button>
        <button data-timeline-rename type="button" class="dc-btn tl-btn">
            {{ t('bone_edit.timeline.rename_anim') }}
        </button>
        <span>{{ t('bone_edit.timeline.duration') }}</span>
        <input data-timeline-duration type="number" class="dc-input tl-duration" step="0.01" min="0.01">
        <span>{{ t('bone_edit.timeline.speed') }}</span>
        <input data-timeline-speed type="number" class="dc-input tl-speed" step="0.1" min="0">
        <span>{{ t('bone_edit.timeline.zoom') }}</span>
        <input
            :id="BONE_TIMELINE_ZOOM_ID"
            type="number"
            class="dc-input tl-zoom"
            step="10"
            :min="String(TIMELINE_MIN_PX_PER_SEC)"
            :max="String(TIMELINE_MAX_PX_PER_SEC)"
            :title="t('bone_edit.timeline.zoom_title')"
        >
        <button data-timeline-add-key type="button" class="dc-btn tl-btn" :title="t('bone_edit.timeline.add_key_title')">
            {{ t('bone_edit.timeline.add_key') }}
        </button>
        <button data-timeline-add-event type="button" class="dc-btn tl-btn" :title="t('bone_edit.timeline.add_event_title')">
            {{ t('bone_edit.timeline.add_event') }}
        </button>
        <button data-timeline-del-key type="button" class="dc-btn tl-btn" :title="t('bone_edit.timeline.del_key_title')">
            {{ t('bone_edit.timeline.del_key') }}
        </button>
        <button data-timeline-copy type="button" class="dc-btn tl-btn">
            {{ t('bone_edit.timeline.copy') }}
        </button>
        <button data-timeline-paste type="button" class="dc-btn tl-btn">
            {{ t('bone_edit.timeline.paste') }}
        </button>
        <button data-timeline-onion type="button" class="dc-btn tl-btn">
            {{ t('bone_edit.timeline.onion_off') }}
        </button>
        <button id="bone-timeline-undo" type="button" class="dc-btn tl-btn" :title="t('bone_edit.timeline.undo')">
            <Icon name="undo" size="sm" />
        </button>
        <button id="bone-timeline-redo" type="button" class="dc-btn tl-btn" :title="t('bone_edit.timeline.redo')">
            <Icon name="redo" size="sm" />
        </button>
        <button data-timeline-export type="button" class="dc-btn tl-btn">
            {{ t('bone_edit.timeline.export') }}
        </button>
        <button data-timeline-import type="button" class="dc-btn tl-btn">
            {{ t('bone_edit.timeline.import') }}
        </button>
        <span data-timeline-handedness-label>{{ t('bone_edit.handedness') }}</span>
        <select
            :id="HANDEDNESS_SELECT_ID"
            class="dc-select tl-handedness"
            :title="t('bone_edit.handedness.select_title')"
        >
            <option v-for="value in HANDEDNESS" :key="value" :value="value">
                {{ t(HANDEDNESS_LABELS[value]) }}
            </option>
        </select>
    </div>
</template>

<style scoped>
.tl-handle {
    height: 0.375rem;
    cursor: ns-resize;
    background: var(--dc-bg-3);
    flex-shrink: 0;
}

.tl-bar {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    padding: var(--dc-space-1) var(--dc-space-2);
    flex-shrink: 0;
    flex-wrap: wrap;
}

.tl-btn {
    padding: var(--dc-space-half) var(--dc-space-2);
}

.tl-loop {
    display: inline-flex;
    align-items: center;
    gap: var(--dc-space-1);
}

.tl-form-select {
    max-width: 8.125rem;
}

.tl-anim-select {
    max-width: 12.5rem;
}

.tl-duration {
    width: 3.75rem;
}

.tl-speed {
    width: 3.125rem;
}

.tl-zoom {
    width: 4rem;
}

.tl-handedness {
    max-width: 6.25rem;
}

@media (max-width: 64em), (max-height: 33.75em) {
    .tl-bar {
        flex-wrap: nowrap;
        white-space: nowrap;
        overflow-x: auto;
        scrollbar-gutter: stable;
    }
    .tl-bar > * { flex: none; }
}

@media (orientation: portrait) and (max-height: 42.5em) {
    :global(.bone-timeline) { --timeline-max-height: 32dvh; }
}
</style>
