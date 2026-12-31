<script setup lang="ts">
import type {Ref} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../../ui/icons/Icon.vue'

const props = defineProps<{
    readonly selected: Ref<boolean>
    readonly editEnabled: Ref<boolean>
    readonly canUndo: Ref<boolean>
    readonly canRedo: Ref<boolean>
    readonly inspectorOpen: Ref<boolean>
    readonly timelineOffset: Ref<number>
    readonly onTogglePlay: () => void
    readonly onUndo: () => void
    readonly onRedo: () => void
    readonly onToggleEdit: () => void
    readonly onToggleInspector: () => void
    readonly onClear: () => void
}>()

const {t} = useI18n()
</script>

<template>
    <div
        class="bone-edit-touch dc-panel"
        :data-inspector="String(props.inspectorOpen.value)"
        :style="{'--timeline-offset': `${props.timelineOffset.value}px`}"
    >
        <button
            class="dc-icon-btn"
            type="button"
            data-tool="play"
            :aria-label="t('bone_edit.timeline.play_pause')"
            @click="props.onTogglePlay"
        >
            <Icon name="play" />
        </button>
        <button
            class="dc-icon-btn"
            type="button"
            data-tool="undo"
            :aria-label="t('bone_edit.timeline.undo')"
            :disabled="!props.canUndo.value"
            @click="props.onUndo"
        >
            <Icon name="undo" />
        </button>
        <button
            class="dc-icon-btn"
            type="button"
            data-tool="redo"
            :aria-label="t('bone_edit.timeline.redo')"
            :disabled="!props.canRedo.value"
            @click="props.onRedo"
        >
            <Icon name="redo" />
        </button>
        <button
            class="dc-icon-btn"
            type="button"
            data-tool="edit"
            :aria-label="t('bone_edit.view.edit_enabled')"
            :aria-pressed="props.editEnabled.value"
            @click="props.onToggleEdit"
        >
            <Icon :name="props.editEnabled.value ? 'unlock' : 'lock'" />
        </button>
        <button
            class="dc-icon-btn"
            type="button"
            data-tool="inspector"
            :aria-label="t('bone_edit.touch.inspector')"
            :disabled="!props.selected.value"
            :aria-pressed="props.inspectorOpen.value"
            @click="props.onToggleInspector"
        >
            <Icon name="pencil" />
        </button>
        <button
            v-if="props.selected.value"
            class="dc-icon-btn"
            type="button"
            data-tool="clear"
            :aria-label="t('bone_edit.touch.clear')"
            @click="props.onClear"
        >
            <Icon name="close" />
        </button>
    </div>
</template>

<style scoped>
.bone-edit-touch { display: none; }
@media (any-pointer: coarse) {
    .bone-edit-touch {
        position: fixed;
        inset: auto var(--dc-edge-right) calc(var(--dc-safe-bottom) + var(--timeline-offset, 0px) + var(--dc-space-2)) var(--dc-edge-left);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--dc-space-1);
        width: fit-content;
        max-width: var(--dc-usable-width);
        margin-inline: auto;
        padding: var(--dc-space-1);
        z-index: 130;
        touch-action: manipulation;
        user-select: none;
    }
    .dc-icon-btn { background: var(--dc-bg-2); color: var(--dc-gold-bright); }
    .dc-icon-btn[aria-pressed=true] { background: var(--dc-gold); color: var(--dc-bg-0); }
    .dc-icon-btn:disabled { opacity: 0.55; }
    :global(body:has(.bone-edit-touch:not([data-inspector="true"])) #skeleton-panel) { display: none; }
}
</style>
