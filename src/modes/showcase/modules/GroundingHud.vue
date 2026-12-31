<script setup lang="ts">
import {computed, ref, watch, type Ref} from 'vue'
import {useI18n} from '../../../i18n/vue.ts'
import {BODY_FORM_IDS, bodyFormOf} from '../../../entity/character/body_form/index.ts'
import {sampleSupport} from '../../../entity/character/pose_processing/support_curve.ts'
import {GROUNDING_STAGE as stage} from '../constants.ts'
import DebugViewPanel, {type DebugViewSource} from '../../../ui/DebugViewPanel.vue'

const props = defineProps<{
    readonly debug: DebugViewSource
    readonly locked: Ref<number>
    readonly resetStage: (form: string, slope: number) => void
    readonly setWalk: (walk: boolean) => void
    readonly setLines: (bones: boolean, contacts: boolean) => void
    readonly preview: (index: number, stance: number, phase: number) => void
}>()
const {t} = useI18n()
const form = ref(BODY_FORM_IDS[0])
const slope = ref<number>(stage.defaultSlope)
const walk = ref(false)
const bones = ref(false)
const contacts = ref(true)
const index = ref(0)
const chains = computed(() => bodyFormOf(form.value).skeleton.support ?? [])
const stance = ref(0)
const phase = ref(0)
const resetCurve = (): void => {
    const def = chains.value[index.value]
    stance.value = def?.stance ?? 0
    phase.value = def?.walk ?? 0
}
watch([form, slope], () => {
    index.value = 0
    resetCurve()
    props.resetStage(form.value, slope.value)
}, {immediate: true})
watch(index, resetCurve)
watch(walk, enabled => props.setWalk(enabled))
watch([bones, contacts], () => props.setLines(bones.value, contacts.value))
watch([index, stance, phase], () => props.preview(index.value, stance.value, phase.value), {immediate: true})
const curve = computed(() => Array.from({length: stage.sampleCount + 1}, (_, i) => {
    const weight = sampleSupport((i / stage.sampleCount + phase.value) % 1, stance.value)
    return `${i},${22 - weight * 20}`
}).join(' '))
</script>

<template>
    <aside class="support-panel dc-scroll">
        <div class="dc-panel dc-panel--compact support-fields">
            <strong>{{ t('showcase.module.grounding.title') }}</strong>
            <label>{{ t('showcase.grounding.form') }}
                <select v-model="form" class="dc-select">
                    <option v-for="id in BODY_FORM_IDS" :key="id" :value="id">{{ t(bodyFormOf(id).nameKey) }}</option>
                </select>
            </label>
            <label>{{ t('showcase.grounding.slope') }} {{ slope }}°
                <input v-model.number="slope" type="range" :min="-stage.maxSlope" :max="stage.maxSlope">
            </label>
            <label><input v-model="walk" class="dc-check" type="checkbox">{{ t('showcase.grounding.walk') }}</label>
            <label><input v-model="bones" class="dc-check" type="checkbox">{{ t('showcase.grounding.bones') }}</label>
            <label><input v-model="contacts" class="dc-check" type="checkbox">{{ t('showcase.grounding.contact') }}</label>
            <span>{{ t('showcase.grounding.locked') }} {{ props.locked.value }} / {{ chains.length }}</span>
            <template v-if="chains.length">
                <label>{{ t('showcase.grounding.limb') }}
                    <select v-model="index" class="dc-select">
                        <option v-for="(chain, i) in chains" :key="chain.joints[0]" :value="i">{{ i + 1 }}</option>
                    </select>
                </label>
                <label>{{ t('showcase.grounding.stance') }} {{ Math.round(stance * 100) }}%
                    <input v-model.number="stance" type="range" min="0.1" max="0.9" step="0.01">
                </label>
                <label>{{ t('showcase.grounding.phase') }} {{ Math.round(phase * 100) }}%
                    <input v-model.number="phase" type="range" min="0" max="1" step="0.01">
                </label>
                <svg viewBox="0 0 100 24" aria-hidden="true">
                    <polyline :points="curve" fill="none" stroke="currentColor" stroke-width="1" />
                </svg>
                <span>{{ t('showcase.grounding.hint') }}</span>
                <button type="button" class="dc-btn" @click="resetCurve">{{ t('showcase.grounding.reset') }}</button>
            </template>
        </div>
        <DebugViewPanel :source="props.debug" />
    </aside>
</template>

<style scoped>
.support-panel {
    position: fixed;
    inset: calc(var(--dc-edge-top) + var(--dc-toolbar-offset)) var(--dc-edge-right) var(--dc-edge-bottom) auto;
    width: min(22rem, 40vw);
    pointer-events: none;
}
.support-panel :deep(.dc-panel) {
    pointer-events: auto;
    margin-bottom: var(--dc-space-2);
}
.support-fields {
    display: grid;
    gap: var(--dc-space-2);
}
.support-fields label {
    display: flex;
    gap: var(--dc-space-2);
    align-items: center;
    flex-wrap: wrap;
}
.support-fields svg { width: 100%; }
</style>
