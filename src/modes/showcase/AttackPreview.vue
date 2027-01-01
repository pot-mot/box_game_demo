<script setup lang="ts">
import {useEscapeClose} from '../../ui/components/use_escape_close.ts'
import {computed, reactive, onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import {segmentDisplayName} from '../../character/weapon/attack_chain.ts'
import {hasRangedPreview, previewChains, type PreviewSource} from './preview_track.ts'
import {canPreviewCharge, type SegmentCharge} from './actor.ts'
import AttackTreeSelect from './AttackTreeSelect.vue'
import PanelCloseButton from '../../ui/components/PanelCloseButton.vue'
import PreviewScrubber from './PreviewScrubber.vue'
import {createPreviewController} from './preview_controller.ts'
import {createCombatTrack} from './combat_preview.ts'
import {defaultShowcaseDebugState, type ShowcaseDebugKind} from './actor_debug.ts'
import {createPreviewStage} from './preview_stage.ts'

const props = defineProps<{
    bindPreviewTick?: (tick: ((dt: number) => void) | undefined) => void
    source: PreviewSource
    title: string
    initialSwimming?: boolean
    debugState?: Readonly<Record<ShowcaseDebugKind, boolean>>
    floorTiltDeg?: number
    floorYawDeg?: number
}>()
const emit = defineEmits<{close: []}>()
const {t} = useI18n()
const modal = ref<HTMLDialogElement>()
const canvas = ref<HTMLCanvasElement>()
const chains = previewChains(props.source)
const chainIndex = ref(0)
const chain = computed(() => chains[chainIndex.value])
const airMode = ref<'jump' | 'flight'>('jump')
const groundMode = computed<'ground' | 'swim'>(() => props.initialSwimming ? 'swim' : 'ground')
const mode = computed(() => chain.value.key === 'air' ? airMode.value : groundMode.value)
const segment = ref('')
const charges = reactive<Record<string, SegmentCharge>>({})
for (const s of chains.flatMap(c => c.all)) charges[s.id] = {percent: 0, holdSeconds: 0}
const view = ref<'front' | 'angle' | 'side'>('angle')
const distance = ref(hasRangedPreview(props.source) ? 3
    : props.source.bodyFormId === 'wyvern' || props.source.bodyFormId === 'horse' ? 1.6
        : props.source.bodyFormId === 'wolf' ? 1.2 : 0.9)
const distanceDraft = ref(String(distance.value))
const holdDraft = ref('0')
type CombatTrack = Awaited<ReturnType<typeof createCombatTrack>>
const combat = shallowRef<CombatTrack>()
const recording = ref(false)
let pending: AbortController | undefined
const feedback = shallowRef<ReturnType<CombatTrack['sample']>>()
const views = ['front', 'side', 'angle'] as const
const zoom = ref(1)
const failed = ref(false)
const selection = computed(() => segment.value ? chain.value.all.filter(s => s.id === segment.value) : chain.value.combo)
const chargeable = computed(() => selection.value.filter(canPreviewCharge))
const chargeId = ref('')
const selectedCharge = computed(() => chargeable.value.find(s => s.id === chargeId.value) ?? chargeable.value[0])
let stage: ReturnType<typeof createPreviewStage> | undefined
let observer: ResizeObserver | undefined
const draw = () => stage?.draw(
    view.value,
    zoom.value,
    distance.value,
    mode.value !== 'ground',
    props.debugState,
    props.floorTiltDeg ?? 0,
    props.floorYawDeg ?? 0,
)
const playback = createPreviewController(() => {
    feedback.value = combat.value?.sample()
    draw()
})
const {track, hz, frame, start, span, isolated, bounds, loop, speed, playing, debug,
    render, seek, selectPhase, jumpToHit, toggle} = playback
let resumePlayback = true
const rebuild = async () => {
    if (!stage) return
    if (track.value && !recording.value) resumePlayback = playing.value
    playback.pause()
    pending?.abort()
    const job = pending = new AbortController()
    recording.value = true
    failed.value = false
    const config = {...charges}
    try {
        const duel = await createCombatTrack(stage.live, stage.empty, {
            floorTiltDeg: props.floorTiltDeg, floorYawDeg: props.floorYawDeg,
            source: props.source, mode: mode.value, segments: selection.value, charges: config, distance: distance.value, hz: hz.value,
        }, job.signal)
        if (job.signal.aborted) {
            duel.dispose()
            return
        }
        combat.value = duel
        playback.replace(duel)
        if (resumePlayback) toggle()
    } catch (error) {
        if (job.signal.aborted) return
        failed.value = true
        console.error(error)
    } finally {
        if (job === pending) recording.value = false
    }
}
const setDistance = (event: Event) => {
    const input = event.target as HTMLInputElement
    const value = Math.min(Number(input.max), Math.max(Number(input.min), input.valueAsNumber || distance.value))
    const next = Math.round(value * 100) / 100
    input.value = String(next)
    distanceDraft.value = String(next)
    if (next === distance.value) return
    distance.value = next
    rebuild()
}
const switchRate = (event: Event) => {
    const value = Number((event.target as HTMLSelectElement).value)
    if (value === 30 || value === 60 || value === 120) playback.setRate(value)
}
const scrub = (index: number) => {
    if (index < bounds.value.first || index > bounds.value.last) jumpToHit(index)
    else seek(index)
}
const setHold = (id: string, event: Event) => {
    const input = event.target as HTMLInputElement
    const value = Math.min(Number(input.max), Math.max(0, input.valueAsNumber || 0))
    const amount = Math.round(value * 100) / 100
    input.value = String(amount)
    holdDraft.value = String(amount)
    setCharge(id, 'holdSeconds', amount)
}
const setCharge = async (id: string, key: keyof SegmentCharge, amount: number) => {
    if (charges[id][key] === amount) return
    const previous = isolated.value === undefined ? undefined : span.value
    charges[id] = {...charges[id], [key]: amount}
    const task = rebuild()
    const job = pending
    await task
    if (job === pending && !failed.value && previous && track.value) {
        const i = track.value.spans.findIndex(s => s.phase === previous.phase && s.hit === previous.hit)
        if (i >= 0) selectPhase(i)
    }
}
const choose = (i: number, id?: string) => {
    chainIndex.value = i
    segment.value = id ?? (chain.value.combo.length > 1 ? '' : chain.value.all[0].id)
    chargeId.value = segment.value || chargeable.value[0]?.id || ''
    rebuild()
}
const keydown = (event: KeyboardEvent) => {
    if (recording.value || failed.value) return
    if (event.code === 'Space' && event.target instanceof HTMLInputElement) return
    if (event.target instanceof HTMLSelectElement || (event.target instanceof HTMLInputElement && event.target.type === 'number')) return
    if (event.code === 'Space') {
        event.preventDefault()
        if (!event.repeat) toggle()
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        seek(frame.value + (event.shiftKey ? 5 : 1) * (event.key === 'ArrowLeft' ? -1 : 1))
    }
}
watch(distance, value => { distanceDraft.value = String(value) })
watch(() => selectedCharge.value ? charges[selectedCharge.value.id].holdSeconds : undefined, value => {
    if (value !== undefined) holdDraft.value = String(value)
}, {immediate: true})
// 相机只重绘缓存中的当前姿态，不能重建轨道或改动播放时钟。
watch([zoom, view], draw, {flush: 'post'})
useEscapeClose(() => true, () => emit('close'))
watch(() => props.debugState, state => {
    debug.value = state ?? defaultShowcaseDebugState()
    render()
}, {deep: true, immediate: true})
watch([() => props.floorTiltDeg, () => props.floorYawDeg], () => rebuild())
watch([airMode, groundMode], rebuild)
onMounted(() => {
    props.bindPreviewTick?.(playback.tick)
    if (typeof modal.value!.show === 'function') modal.value!.show()
    else modal.value!.setAttribute('open', '')
    try {
        stage = createPreviewStage(canvas.value!, props.source.bodyFormId)
        stage.resize()
        observer = new ResizeObserver(() => { stage?.resize(); draw() })
        observer.observe(canvas.value!)
        choose(0)
    } catch (error) {
        failed.value = true
        console.error(error)
    }
})
onBeforeUnmount(() => {
    props.bindPreviewTick?.(undefined)
    pending?.abort()
    playback.dispose()
    observer?.disconnect()
    stage?.dispose()
    modal.value?.close()
})
</script>

<template>
    <dialog ref="modal" class="preview dc-panel" :aria-label="title" @keydown="keydown"
        @cancel.prevent @pointerdown.stop @click.stop @wheel.stop>
        <header>
            <strong>{{ title }}</strong>
            <PanelCloseButton @click="emit('close')" />
        </header>
        <nav class="settings">
            <AttackTreeSelect :chains="chains" :index="chainIndex" :segment="segment" @choose="choose" />
            <label>{{ t('showcase.preview.distance') }}
                <input v-model="distanceDraft" type="number" min="0.3" max="30" step="0.05"
                    @keydown.enter="($event.target as HTMLInputElement).blur()" @change="setDistance"> m
            </label>
            <select v-model="view" class="view-select" :aria-label="t('showcase.preview.view')">
                <option v-for="v in views" :key="v" :value="v">{{ t(`showcase.preview.${v}`) }}</option>
            </select>
            <select :value="hz" class="hz-select" :disabled="recording" :aria-label="t('showcase.preview.hz')" @change="switchRate">
                <option v-for="r in [30,60,120]" :key="r" :value="r">{{ r }} Hz</option>
            </select>
            <select v-model.number="zoom" :aria-label="t('showcase.preview.zoom')">
                <option v-for="z in [0.6, 0.8, 1, 1.25, 1.5]" :key="z" :value="z">{{ Math.round(z * 100) }}%</option>
            </select>
        </nav>
        <div class="charges">
            <select v-if="chain.key === 'air'" v-model="airMode" class="environment" :aria-label="t('showcase.preview.environment')">
                <option value="jump">{{ t('showcase.preview.jump') }}</option>
                <option value="flight">{{ t('showcase.preview.flight') }}</option>
            </select>
            <template v-if="selectedCharge">
                <select v-if="chargeable.length > 1" v-model="chargeId" :aria-label="t('showcase.preview.chargeSegment')">
                    <option v-for="s in chargeable" :key="s.id" :value="s.id">{{ segmentDisplayName(s) }}</option>
                </select>
                <strong v-else>{{ segmentDisplayName(selectedCharge) }}</strong>
                <span>{{ t('showcase.preview.charge') }}</span>
                <div class="presets">
                    <button v-for="p in [0,25,50,75,100]" :key="p" :class="{selected: charges[selectedCharge.id].percent === p}"
                        :aria-pressed="charges[selectedCharge.id].percent === p"
                        @click="setCharge(selectedCharge.id, 'percent', p)">{{ p }}%</button>
                </div>
                <label v-if="charges[selectedCharge.id].percent === 100">{{ t('showcase.preview.hold') }}
                    <input v-model="holdDraft" type="number" min="0" max="30" step="0.01"
                        @keydown.enter="($event.target as HTMLInputElement).blur()"
                        @change="setHold(selectedCharge.id, $event)"> {{ t('showcase.preview.seconds') }}
                </label>
            </template>
        </div>
        <div class="views">
            <canvas ref="canvas" />
            <span>{{ t('showcase.preview.empty') }}</span>
            <span>{{ t('showcase.preview.live') }}</span>
        </div>
        <p v-if="failed" role="alert">{{ t('showcase.preview.failed') }}</p>
        <p v-else-if="recording" role="status">{{ t('showcase.preview.recording') }}</p>
        <template v-else-if="track && span">
            <div v-if="combat && feedback" class="feedback">
                <strong>{{ t('showcase.preview.damage') }} {{ Number(feedback.damage.toFixed(2)) }}</strong>
                <strong v-if="feedback.flinch">{{ t('showcase.preview.flinch') }}</strong>
                <span v-if="!combat.impacts.length">{{ t('showcase.preview.miss') }}</span>
                <button v-for="index in combat.impacts" :key="index" @click="jumpToHit(index)">{{ t('showcase.preview.hit') }} F{{ index + 1 }}</button>
            </div>
            <div class="readout">
                <strong>F{{ frame + 1 }} / {{ track.count }}</strong>
                <span>{{ Math.round((frame - start) * 1000 / hz) }} ms · {{ hz }} Hz</span>
                <span>{{ t(`showcase.preview.${span.phase}`) }} · F{{ span.first + 1 }}–{{ span.last + 1 }}</span>
            </div>
            <PreviewScrubber :spans="track.spans" :count="track.count" :frame="frame" :isolated="isolated"
                @seek="scrub" @phase="selectPhase" />
            <nav>
                <button class="selected" @click="toggle">{{ t(playing ? 'showcase.pause' : 'showcase.preview.play') }}</button>
                <button :disabled="frame === bounds.first" @click="seek(frame-1)">‹ {{ t('showcase.preview.prev') }}</button>
                <button :disabled="frame === bounds.last" @click="seek(frame+1)">{{ t('showcase.preview.next') }} ›</button>
                <select v-model.number="speed" :aria-label="t('showcase.preview.rate')">
                    <option v-for="rate in [0.125,0.25,0.5,1]" :key="rate" :value="rate">{{ rate }}×</option>
                </select>
                <label><input v-model="loop" type="checkbox">{{ t(isolated === undefined ? 'showcase.preview.repeat' : 'showcase.preview.loop') }}</label>
                <small>{{ t('showcase.preview.hint') }}</small>
            </nav>
        </template>
    </dialog>
</template>

<style scoped>
.preview { position: fixed; inset: 0; margin: auto; z-index: 250; width: min(67.5rem, 95vw); max-height: 94vh; overflow: auto; padding: var(--dc-space-4); background: var(--dc-bg-1); color: var(--dc-text); border: 1px solid var(--dc-border-strong); pointer-events: auto; }
/* 录制、换段和命中均不参与画布尺寸计算。空配置行留给满蓄设置。 */
.preview[open] {
    display: grid;
    box-sizing: border-box;
    height: min(94dvh, calc(min(44vh, 40vw) + 22.5rem));
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 2.5rem 2.625rem 2.625rem minmax(10rem, 1fr) 2.25rem 1.625rem 5.5rem 2.75rem;
    scrollbar-gutter: stable both-edges;
}
.preview > p { margin: 0; align-self: center; }
.settings > :first-child { flex: 0 0 15rem; }
.settings > :first-child :deep(.trigger) { max-width: 15rem; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
@media (max-width: 56.25em) {
    .preview[open] { grid-template-rows: 2.5rem 5.125rem 3rem minmax(10rem, 1fr) 2.25rem 1.625rem 5.875rem 5rem; }
    .settings > :first-child { flex-basis: 100%; }
}
.preview::backdrop { background: rgb(0 0 0 / 66%); }
nav, header, .readout { display: flex; align-items: center; gap: var(--dc-space-2); }
nav { flex-wrap: wrap; }
.settings { white-space: nowrap; }
header, .readout { justify-content: space-between; margin-bottom: var(--dc-space-2); }
strong { color: var(--dc-gold); }
button, select, .views span { background: var(--dc-bg-2); border: 1px solid var(--dc-border-strong); border-radius: var(--dc-radius); padding: var(--dc-space-tight) var(--dc-space-compact); font: inherit; color: inherit; cursor: pointer; }
button:disabled { opacity: .45; }
button:hover:not(:disabled), .selected { border-color: var(--dc-gold); color: var(--dc-gold); background: var(--dc-bg-3); }
.views { position: relative; min-height: 0; margin: var(--dc-space-2) 0; }
.views span { cursor: default; position: absolute; left: 0.5rem; top: 0.5rem; opacity: .86; }
.views span:last-child { left: calc(50% + 0.5rem); cursor: default; }
.views::after { content: ''; position: absolute; inset: 0 50% 0 auto; width: 1px; background: var(--dc-border); }
canvas { display: block; width: 100%; height: 100%; }
.feedback { display: flex; gap: var(--dc-space-3); align-items: center; overflow-x: auto; white-space: nowrap; font-size: var(--dc-fs-13); margin-bottom: var(--dc-space-tight); }
.feedback button { padding: var(--dc-space-half) var(--dc-space-tight); }
.charges, .charges > div { display: flex; white-space: nowrap; gap: var(--dc-space-2); align-items: center; }
.charges { overflow-x: auto; font-size: var(--dc-fs-13); }
.charges .presets { gap: calc(var(--dc-space-1) * 0.75); }
.presets button { min-width: 3rem; padding: calc(var(--dc-space-1) * 1.25); }
input[type=number] { width: 4rem; font: inherit; padding: calc(var(--dc-space-1) * 0.75); color: var(--dc-text); background: var(--dc-bg-0); border: 1px solid var(--dc-border-strong); }
input:disabled { opacity: 0.45; }
input { accent-color: var(--dc-gold); }
label { display: inline-flex; gap: calc(var(--dc-space-1) * 1.25); align-items: center; }
small { color: var(--dc-text-dim); }

.preview {
    inset: var(--dc-safe-top) var(--dc-safe-right) var(--dc-safe-bottom) var(--dc-safe-left);
    max-width: var(--dc-usable-width);
    max-height: var(--dc-usable-height);
}
@media (min-width: 72em) {
    .preview {
        left: calc(var(--dc-edge-left) + 21.75rem);
        right: calc(var(--dc-edge-right) + 17.5rem);
        margin-inline: auto;
        width: auto;
        max-width: min(67.5rem, calc(100vw - 41rem));
    }
}
@media (max-width: 42.5em), (max-height: 32.5em) {
    .preview[open] {
        height: var(--dc-usable-height);
        grid-template-rows: auto auto 3rem minmax(10rem, 1fr) 2.25rem auto 5.875rem auto;
        padding: var(--dc-space-2);
        scrollbar-gutter: stable;
    }
    header, .readout { flex-wrap: wrap; }
    .settings { padding-bottom: var(--dc-space-2); }
}

@media (orientation: landscape) and (max-height: 32.5em) and (min-width: 38.75em) {
    .preview[open] {
        grid-template-columns: minmax(0, 1fr) minmax(0, min(44%, 21rem));
        grid-template-rows: auto auto 2.75rem 2.25rem auto 5.5rem auto;
        column-gap: var(--dc-space-3);
    }
    .preview > :not(.views) { grid-column: 2; }
    .views {
        grid-column: 1;
        grid-row: 1 / -1;
        position: sticky;
        top: 0;
        align-self: start;
        height: calc(var(--dc-usable-height) - var(--dc-space-6));
        margin: 0;
    }
    .settings > :first-child, .settings > :first-child :deep(.trigger) { max-width: 100%; }
}
</style>
