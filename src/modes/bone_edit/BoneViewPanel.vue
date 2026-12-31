<script setup lang="ts">
import {ref} from 'vue'
import type {SkeletonEntitiesContext, SkeletonViewSettings} from '../../entity/skeleton/world.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import {BONE_EDIT_LOCK_ID, BONE_SHOW_BONES_ID, BONE_SHOW_JOINTS_ID, BONE_SHOW_MODEL_ID} from './constants.ts'

const props = defineProps<{
    readonly world: SkeletonEntitiesContext
}>()

const {t} = useI18n()

const settings = ref<SkeletonViewSettings>({...props.world.getViewSettings()})

const ROWS: ReadonlyArray<{
    readonly key: keyof SkeletonViewSettings
    readonly id: string
    readonly labelKey: StringLocaleKey
}> = [
    {key: 'editEnabled', id: BONE_EDIT_LOCK_ID, labelKey: 'bone_edit.view.edit_enabled'},
    {key: 'showJoints', id: BONE_SHOW_JOINTS_ID, labelKey: 'bone_edit.view.show_joints'},
    {key: 'showBones', id: BONE_SHOW_BONES_ID, labelKey: 'bone_edit.view.show_bones'},
    {key: 'showModel', id: BONE_SHOW_MODEL_ID, labelKey: 'bone_edit.view.show_model'},
]

const onToggle = (key: keyof SkeletonViewSettings, e: Event): void => {
    const checked = (e.target as HTMLInputElement).checked
    props.world.setViewSettings({[key]: checked})
    Object.assign(settings.value, props.world.getViewSettings())
}
</script>

<template>
    <div
        id="bone-view-panel"
        class="dc-panel dc-scroll bone-view-panel"
        :data-edit-enabled="String(settings.editEnabled)"
        :data-show-joints="String(settings.showJoints)"
        :data-show-bones="String(settings.showBones)"
        :data-show-model="String(settings.showModel)"
    >
        <div class="dc-panel__title">
            {{ t('bone_edit.view.title') }}
        </div>
        <label
            v-for="row in ROWS"
            :key="row.key"
            class="dc-label bone-view-panel__row"
        >
            <input
                :id="row.id"
                type="checkbox"
                class="dc-check"
                :checked="settings[row.key]"
                @change="onToggle(row.key, $event)"
            >
            <span>{{ t(row.labelKey) }}</span>
        </label>
    </div>
</template>

<style scoped>
.bone-view-panel {
    position: fixed;
    top: calc(var(--dc-safe-top) + 8.75rem);
    left: var(--dc-edge-left);
    right: auto;
    z-index: 150;
    width: 12.5rem;
    padding: var(--dc-space-2) var(--dc-space-compact);
    max-height: calc(100vh - 18.75rem);
}

.bone-view-panel__row {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    cursor: pointer;
}

@media (max-height: 37.5em) {
    .bone-view-panel { top: var(--dc-edge-top); max-height: calc(52dvh - var(--dc-edge-top)); }
}

@media (orientation: portrait) and (max-width: 37.5em) {
    .bone-view-panel {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset));
        width: var(--dc-usable-width);
        max-height: 18dvh;
    }
    .dc-panel__title { grid-column: 1 / -1; }
}

@media (orientation: portrait) and (max-height: 42.5em) {
    .bone-view-panel {
        display: flex;
        overflow-x: auto;
        gap: var(--dc-space-3);
        white-space: nowrap;
    }
    .bone-view-panel__row { flex: none; }
    .dc-panel__title { display: none; }
}
</style>
