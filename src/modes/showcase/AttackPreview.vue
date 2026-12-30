<script setup lang="ts">
import {computed, reactive, onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import {segmentDisplayName} from '../../character/weapon/attack_chain.ts'
import {createPreviewTrack, previewChains, type PreviewSource} from './preview_track.ts'
import {canPreviewCharge, type SegmentCharge} from './actor.ts'
import AttackTreeSelect from './AttackTreeSelect.vue'
import PreviewScrubber from './PreviewScrubber.vue'
import {createPreviewController} from './preview_controller.ts'
import {createCombatTrack} from './combat_preview.ts'
import {createPreviewStage} from './preview_stage.ts'

const props = defineProps<{source: PreviewSource; title: string}>()
const emit = defineEmits<{close: []}>()
const {t} = useI18n()
const modal = ref<HTMLDialogElement>()
const canvas = ref<HTMLCanvasElement>()
const chains = previewChains(props.source)
const chainIndex = ref(0)
const chain = computed(() => chains[chainIndex.value])
const segment = ref('')
const charges = reactive<Record<string, SegmentCharge>>({})
for (const s of chains.flatMap(c => c.all)) charges[s.id] = {percent: 0, holdSeconds: 0}
const view = ref<'front' | 'angle' | 'side'>('front')
const compare = ref(false)
const battle = ref(false)
const distance = ref(props.source.attackModule === 'breath' || props.source.weapon.type === 'ranged' ? 3
    : props.source.bodyFormId === 'wyvern' || props.source.bodyFormId === 'horse' ? 1.6
        : props.source.bodyFormId === 'wolf' ? 1.2 : 0.9)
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
const draw = () => stage?.draw(view.value, zoom.value, compare.value || battle.value, battle.value ? distance.value : 0, chain.value.key === 'air')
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
    recording.value = battle.value || chain.value.key === 'air'
    failed.value = false
    if (segment.value || battle.value) compare.value = false
    const config = {...charges}
    let single: ReturnType<typeof createPreviewTrack> | undefined
    try {
        if (compare.value) single = createPreviewTrack(stage.single, props.source, [selection.value[0]], config, hz.value)
        const duel = recording.value ? await createCombatTrack(stage.scene, battle.value ? stage.single : undefined, {
            source: props.source, segments: selection.value, charges: config, distance: distance.value, hz: hz.value,
        }, job.signal) : undefined
        if (job.signal.aborted) {
            duel?.dispose()
            single?.dispose()
            return
        }
        const main = duel ?? createPreviewTrack(stage.scene, props.source, selection.value, config, hz.value)
        combat.value = battle.value ? duel : undefined
        playback.replace(main, single)
        if (resumePlayback) toggle()
    } catch (error) {
        single?.dispose()
        if (job.signal.aborted) return
        failed.value = true
        console.error(error)
    } finally {
        if (job === pending) recording.value = false
    }
}
const toggleBattle = () => {
    if (battle.value) view.value = 'side'
    rebuild()
}
const setDistance = (event: Event) => {
    const input = event.target as HTMLInputElement
    const value = Math.min(Number(input.max), Math.max(Number(input.min), input.valueAsNumber || distance.value))
    distance.value = Math.round(value * 100) / 100
    input.value = String(distance.value)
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
    if (event.key === 'Escape') {
        event.preventDefault()
        emit('close')
        return
    }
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
watch([zoom, view], draw)
watch(debug, render)
onMounted(() => {
    modal.value!.showModal()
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
    pending?.abort()
    playback.dispose()
    observer?.disconnect()
    stage?.dispose()
    modal.value?.close()
})
</script>

<template>
    <dialog ref="modal" class="preview dc-panel" :aria-label="title" @keydown.stop="keydown"
        @cancel.prevent="emit('close')" @pointerdown.stop @click.stop @wheel.stop>
        <header>
            <strong>{{ title }}</strong>
            <button @click="emit('close')">{{ t('showcase.preview.close') }} ×</button>
        </header>
        <p v-if="failed">{{ t('showcase.preview.failed') }}</p>
        <nav>
            <AttackTreeSelect :chains="chains" :index="chainIndex" :segment="segment" @choose="choose" />
            <label><input v-model="battle" class="battle" type="checkbox" @change="toggleBattle">{{ t('showcase.preview.battle') }}</label>
            <label v-if="battle">{{ t('showcase.preview.distance') }}
                <input type="number" min="0.3" max="30" step="0.05" :value="distance"
                    @keydown.enter="($event.target as HTMLInputElement).blur()" @change="setDistance"> m
            </label>
            <label v-if="!segment && !battle">
                <input v-model="compare" type="checkbox" @change="rebuild">{{ t('showcase.preview.compare') }}
            </label>
            <label><input v-model="debug" type="checkbox">{{ t('showcase.debug.attack') }}</label>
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
        <div v-if="selectedCharge" class="charges">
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
                <input type="number" min="0" max="30" step="0.01" :value="charges[selectedCharge.id].holdSeconds"
                    @keydown.enter="($event.target as HTMLInputElement).blur()"
                    @change="setHold(selectedCharge.id, $event)"> {{ t('showcase.preview.seconds') }}
            </label>
        </div>
        <div class="views">
            <canvas ref="canvas" />
            <span>{{ battle ? t('showcase.preview.empty') : compare ? t('showcase.preview.single') : t(`showcase.preview.${view}`) }}</span>
            <span>{{ battle ? t('showcase.preview.live') : compare ? t('showcase.preview.combo') : t(view === 'side' ? 'showcase.preview.front' : 'showcase.preview.side') }}</span>
        </div>
        <p v-if="recording" role="status">{{ t('showcase.preview.recording') }}</p>
        <template v-else-if="!failed && track && span">
            <div v-if="combat && feedback" class="feedback">
                <strong>{{ t('showcase.preview.damage') }} {{ Number(feedback.damage.toFixed(2)) }}</strong>
                <span>{{ t('showcase.preview.stop') }} {{ Math.round(feedback.stop * 1000) }} ms</span>
                <span>{{ t('showcase.preview.targetStop') }} {{ Math.round(feedback.targetStop * 1000) }} ms</span>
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
.preview { position: fixed; inset: 0; margin: auto; width: min(1080px, 95vw); max-height: 94vh; overflow: auto; padding: var(--dc-space-4); background: var(--dc-bg-1); color: var(--dc-text); border: 1px solid var(--dc-border-strong); pointer-events: auto; }
.preview::backdrop { background: rgb(0 0 0 / 66%); }
nav, header, .readout { display: flex; align-items: center; gap: var(--dc-space-2); flex-wrap: wrap; }
header, .readout { justify-content: space-between; margin-bottom: var(--dc-space-2); }
strong { color: var(--dc-gold); }
button, select, .views span { background: var(--dc-bg-2); border: 1px solid var(--dc-border-strong); border-radius: var(--dc-radius); padding: 6px 10px; font: inherit; color: inherit; cursor: pointer; }
button:disabled { opacity: .45; }
button:hover:not(:disabled), .selected { border-color: var(--dc-gold); color: var(--dc-gold); background: var(--dc-bg-3); }
.views { position: relative; margin: var(--dc-space-3) 0; }
.views span { cursor: default; position: absolute; left: 8px; top: 8px; opacity: .86; }
.views span:last-child { left: calc(50% + 8px); cursor: default; }
.views::after { content: ''; position: absolute; inset: 0 50% 0 auto; width: 1px; background: var(--dc-border); }
canvas { display: block; width: 100%; height: min(44vh, 40vw); }
.feedback { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; font-size: var(--dc-fs-13); margin-bottom: 6px; }
.feedback button { padding: 2px 6px; }
.charges, .charges > div { display: flex; flex-wrap: wrap; gap: var(--dc-space-2); align-items: center; }
.charges { margin-top: var(--dc-space-2); font-size: var(--dc-fs-13); }
.charges .presets { gap: 3px; }
.presets button { min-width: 48px; padding: 5px; }
input[type=number] { width: 64px; font: inherit; padding: 3px; color: var(--dc-text); background: var(--dc-bg-0); border: 1px solid var(--dc-border-strong); }
input:disabled { opacity: 0.45; }
input { accent-color: var(--dc-gold); }
label { display: inline-flex; gap: 5px; align-items: center; }
small { color: var(--dc-text-dim); }
</style>
