<script setup lang="ts">
import {ref, type Ref} from 'vue'
import {useI18n} from '../../../i18n/vue.ts'
import {V2_ELBOW_ANGLES, V2_FRAMING} from '../constants.ts'
import type {PreviewPose} from './preview_body.ts'

const props = defineProps<{
    readonly status: Ref<'loading' | 'ready' | 'error'>
    readonly frame: (preset: keyof typeof V2_FRAMING) => void
    readonly select: (pose: PreviewPose, elbow?: number) => void
}>()
const {t} = useI18n()
const poses = ['rest', 'squat', 'sword'] as const
const active = ref<PreviewPose | 'elbow'>('rest')
const angle = ref(0)
const selectPose = (pose: PreviewPose) => {
    active.value = pose
    angle.value = 0
    props.select(pose)
}
const bend = (value: number) => {
    active.value = 'elbow'
    angle.value = value
    if (value === V2_ELBOW_ANGLES[1]) props.select('bend')
    else if (value === V2_ELBOW_ANGLES[2]) props.select('deep')
    else props.select('rest', value)
}
</script>

<template>
    <section class="dc-panel dc-scene-controls dc-scroll joint-preview">
        <strong>{{ t('showcase.module.humanoid_v2.title') }}</strong>
        <div v-if="status.value !== 'ready'" role="status">
            {{ t(status.value === 'error' ? 'showcase.v2.error' : 'showcase.v2.loading') }}
        </div>
        <template v-else>
            <div class="dc-row">
                <button v-for="pose in poses" :key="pose" class="dc-btn" :class="{'is-active': active === pose}"
                        @click="selectPose(pose)">{{ t(`showcase.v2.${pose}`) }}</button>
            </div>
            <label class="dc-row">
                {{ t('showcase.v2.elbow') }}
                <input type="range" min="0" :max="V2_ELBOW_ANGLES[2]" :value="angle"
                       @input="bend(($event.target as HTMLInputElement).valueAsNumber)" />
                {{ angle }}°
            </label>
            <div class="dc-row">
                <button v-for="value in V2_ELBOW_ANGLES" :key="value" class="dc-btn"
                        :class="{'is-active': active === 'elbow' && angle === value}"
                        @click="bend(value)">{{ value }}°</button>
            </div>
            <div class="dc-row">
                <button v-for="(_, preset) in V2_FRAMING" :key="preset" class="dc-btn"
                        @click="frame(preset)">{{ t(`showcase.v2.${preset}`) }}</button>
            </div>
        </template>
    </section>
</template>

<style scoped>
.joint-preview { position: fixed; z-index: 140; padding: var(--dc-space-3); }
.joint-preview strong { color: var(--dc-gold-bright); }
.dc-row { flex-wrap: wrap; }
input { min-width: 0; flex: 1; accent-color: var(--dc-gold); }
</style>
