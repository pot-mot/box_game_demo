<script setup lang="ts">
import {type Ref} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../../ui/icons/Icon.vue'

const props = defineProps<{
    enabled: Ref<boolean>
    selected: Ref<boolean>
    placing: Ref<boolean>
    panel: Ref<'list' | 'inspector' | undefined>
    deleting: Ref<boolean>
    onDelete: () => void
    onClear: () => void
}>()
const {placing, panel, deleting} = props
const {t} = useI18n()

const togglePlace = () => {
    panel.value = undefined
    deleting.value = false
    placing.value = !placing.value
}
const toggle = (target: 'list' | 'inspector') => {
    const closing = panel.value === target
    placing.value = false
    deleting.value = false
    panel.value = closing ? undefined : target
}
</script>

<template>
    <div class="edit-touch" :data-panel="panel ?? 'none'">
        <div class="edit-touch__top">
            <button class="dc-icon-btn" type="button" data-tool="place" :aria-label="t('input.action.spawn_entity')"
                :disabled="!props.enabled.value" :aria-pressed="placing" @click="togglePlace">
                <Icon name="plus" size="lg" />
            </button>
            <button class="dc-icon-btn" type="button" data-tool="list" :aria-label="t('edit.touch.list')"
                :aria-pressed="panel === 'list'" @click="toggle('list')"><Icon name="entity-list" /></button>
            <button class="dc-icon-btn" type="button" data-tool="inspector" :aria-label="t('edit.touch.inspector')"
                :disabled="!props.selected.value" :aria-pressed="panel === 'inspector'" @click="toggle('inspector')"><Icon name="pencil" /></button>
        </div>
        <div v-if="props.enabled.value && !panel && (props.selected.value || placing)" class="edit-touch__tools dc-panel">
            <template v-if="placing">
                <span>{{ t('edit.touch.place') }}</span>
                <button class="dc-icon-btn" type="button" :aria-label="t('edit.touch.cancel')" @click="placing = false"><Icon name="close" /></button>
            </template>
            <template v-else-if="deleting">
                <span>{{ t('edit.touch.confirm') }}</span>
                <button class="dc-icon-btn" type="button" :aria-label="t('edit.touch.cancel')" @click="props.deleting.value = false"><Icon name="close" /></button>
                <button class="dc-icon-btn danger" type="button" data-tool="confirm" :aria-label="t('input.action.delete_entity')" @click="onDelete"><Icon name="check" /></button>
            </template>
            <template v-else>
                <button class="dc-icon-btn danger" type="button" data-tool="delete" :aria-label="t('input.action.delete_entity')" @click="props.deleting.value = true">
                    <Icon name="trash" />
                </button>
                <button class="dc-icon-btn" type="button" data-tool="clear" :aria-label="t('edit.touch.clear')" @click="onClear">
                    <Icon name="close" />
                </button>
            </template>
        </div>
    </div>
</template>

<style scoped>
.edit-touch { display: none; }
@media (pointer: coarse) {
    .edit-touch { display: block; }
    .edit-touch__top, .edit-touch__tools {
        position: fixed;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--dc-space-1);
        z-index: 105;
        touch-action: manipulation;
        user-select: none;
    }
    .edit-touch__top { top: var(--dc-edge-top); right: calc(var(--dc-edge-right) + var(--dc-toolbar-offset)); }
    .edit-touch__tools {
        inset: auto var(--dc-edge-right) calc(var(--dc-edge-bottom) + var(--dc-toolbar-offset)) var(--dc-edge-left);
        width: fit-content;
        max-width: var(--dc-usable-width);
        margin-inline: auto;
        padding: var(--dc-space-1);
        font-size: var(--dc-fs-13);
    }
    .edit-touch__tools span { padding-inline: var(--dc-space-2); }
    .dc-icon-btn { background: var(--dc-bg-2); color: var(--dc-gold-bright); }
    .dc-icon-btn[aria-pressed=true] { background: var(--dc-gold); color: var(--dc-bg-0); }
    .dc-icon-btn:disabled { opacity: .55; }
    .danger { color: var(--dc-danger); }
    :global(body:has(.edit-touch:not([data-panel="list"])) .entity-sidebar),
    :global(body:has(.edit-touch:not([data-panel="inspector"])) #entity-control-panel),
    :global(body:has(.edit-touch:not([data-panel="none"])) #building-brush-panel),
    :global(body:has(.edit-touch:not([data-panel="none"])) #terrain-sculpt-panel),
    :global(body:has(.edit-touch__tools) #spawn-mode-panel) { display: none; }
}
</style>
