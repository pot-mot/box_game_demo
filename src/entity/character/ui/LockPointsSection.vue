<script setup lang="ts">
import {humanoidJointDisplayName} from '../body_form/humanoid/skeleton/skeleton.ts'
import {useI18n} from '../../../i18n/vue.ts'
import Section from '../../../ui/components/Section.vue'
import Icon from '../../../ui/icons/Icon.vue'
import {
    JOINT_LOCK_POINT_OPTIONS,
    LOCK_POINT_DEFAULT_JOINT,
    OFFSET_AXIS_LABELS,
    type LockPointEditRow,
} from './helpers.ts'

const props = defineProps<{
    readonly lockPoints: LockPointEditRow[]
}>()

const {locale, t} = useI18n()

const addPoint = (): void => {
    props.lockPoints.push({jointId: LOCK_POINT_DEFAULT_JOINT, offset: ['0', '0', '0']})
}

const removePoint = (index: number): void => {
    props.lockPoints.splice(index, 1)
}

const jointOptionLabel = (id: string, name: string): string => {
    void locale.value
    return `${humanoidJointDisplayName(id, name)} (${id})`
}
</script>

<template>
    <Section title-key="character.section.lock_points" />
    <div class="dc-hint lock-points__hint">
        {{ t('character.default_lock_point') }}
    </div>
    <div class="dc-scroll lock-points__list">
        <div
            v-for="(point, index) in props.lockPoints"
            :key="index"
            class="lock-point-row dc-row lock-points__row"
        >
            <select
                v-model="point.jointId"
                class="lock-point-joint dc-select lock-points__joint"
            >
                <option v-for="opt in JOINT_LOCK_POINT_OPTIONS" :key="opt.id" :value="opt.id">
                    {{ jointOptionLabel(opt.id, opt.name) }}
                </option>
            </select>
            <label v-for="(axisKey, axis) in OFFSET_AXIS_LABELS" :key="axis" class="dc-label">
                <span>{{ t(axisKey) }}</span>
                {{ ' ' }}
                <input
                    v-model="point.offset[axis]"
                    type="number"
                    step="0.01"
                    class="dc-input lock-point-offset lock-points__offset"
                >
            </label>
            <button type="button" class="dc-list-del" @click="removePoint(index)">
                <Icon name="close" size="sm" />
            </button>
        </div>
    </div>
    <button type="button" class="dc-btn lock-points__add" @click="addPoint">
        {{ t('character.add_lock_point') }}
    </button>
</template>

<style scoped>
.lock-points__hint {
    margin-bottom: var(--dc-space-half);
}

.lock-points__list {
    max-height: 7.5rem;
    margin: var(--dc-space-half) 0;
}

.lock-points__row {
    gap: var(--dc-space-1);
    font-size: var(--dc-fs-11);
    padding: var(--dc-space-half) 0;
}

.lock-points__joint {
    max-width: 7.375rem;
    font-size: var(--dc-fs-11);
}

.lock-points__offset {
    width: 2.625rem;
}

.lock-points__add {
    font-size: var(--dc-fs-12);
}
</style>
