<script setup lang="ts">
import {reactive} from 'vue'
import type {SkeletonEntitiesContext, SkeletonViewSettings} from '../../entity/skeleton/world.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import {BONE_EDIT_LOCK_ID, BONE_SHOW_BONES_ID, BONE_SHOW_JOINTS_ID, BONE_SHOW_MODEL_ID} from './constants.ts'

const props = defineProps<{
    readonly world: SkeletonEntitiesContext
}>()

const {t} = useI18n()

const settings = reactive<SkeletonViewSettings>({...props.world.getViewSettings()})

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
    Object.assign(settings, props.world.getViewSettings())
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
    top: 140px;
    left: var(--dc-space-4);
    right: auto;
    z-index: 150;
    width: 200px;
    padding: var(--dc-space-2) 10px;
    max-height: calc(100vh - 300px);
}

.bone-view-panel__row {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    cursor: pointer;
}
</style>
