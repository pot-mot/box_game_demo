<script setup lang="ts">
import type {Ref} from 'vue'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import {TRACK_ROW_HEIGHT} from './constants.ts'

export interface TrackRowItem {
    readonly targetId: string
    readonly kind: 'joint' | 'bone' | 'event'
    readonly keyframeCount: number
    readonly interpValue?: string
}

const INTERP_OPTIONS: ReadonlyArray<readonly [string, StringLocaleKey]> = [
    ['linear_none', 'bone_edit.interp.linear'],
    ['bezier_none', 'bone_edit.interp.linear_bezier'],
    ['bezier_ease_in', 'bone_edit.interp.ease_in'],
    ['bezier_ease_out', 'bone_edit.interp.ease_out'],
    ['bezier_strike_peak', 'bone_edit.interp.strike_peak'],
]

const props = defineProps<{
    readonly rows: Ref<readonly TrackRowItem[]>
    readonly onInterpChange: (kind: 'joint' | 'bone', targetId: string, value: string) => void
}>()

const {t} = useI18n()

const handleInterpChange = (row: TrackRowItem, e: Event): void => {
    if (row.kind === 'event') return
    props.onInterpChange(row.kind, row.targetId, (e.target as HTMLSelectElement).value)
}
</script>

<template>
    <div
        v-for="row in props.rows.value"
        :key="`${row.kind}:${row.targetId}`"
        :data-track-target="row.targetId"
        class="track-row"
        :style="{height: `${TRACK_ROW_HEIGHT}px`}"
    >
        <span class="track-row__label">{{ row.targetId }}</span>
        <span
            class="dc-mute track-row__count"
            :data-keyframe-count="String(row.keyframeCount)"
        >
            {{ row.keyframeCount }}
        </span>
        <select
            v-if="row.kind !== 'event' && row.interpValue !== undefined"
            class="dc-select track-row__interp"
            :value="row.interpValue"
            @change="handleInterpChange(row, $event)"
        >
            <option v-for="[value, labelKey] in INTERP_OPTIONS" :key="value" :value="value">
                {{ t(labelKey) }}
            </option>
        </select>
    </div>
</template>

<style scoped>
.track-row {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
    padding: 0 var(--dc-space-1);
    border-bottom: 1px solid var(--dc-border);
}

.track-row__label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.track-row__count {
    min-width: 1.125rem;
    text-align: right;
}

.track-row__interp {
    width: 5.25rem;
    min-height: 0;
    height: 100%;
    padding-block: 0;
    font-size: var(--dc-fs-10);
}
</style>
