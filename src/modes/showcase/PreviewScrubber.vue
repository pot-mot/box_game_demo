<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import type {PreviewSpan} from './preview_timeline.ts'

const props = defineProps<{
    spans: readonly PreviewSpan[]
    count: number
    frame: number
    isolated?: number
}>()
const emit = defineEmits<{seek: [frame: number]; phase: [index?: number]}>()
const {t} = useI18n()
const rail = ref<HTMLElement>()
const widthEm = ref(0)
let observer: ResizeObserver | undefined
onMounted(() => {
    observer = new ResizeObserver(([entry]) => {
        widthEm.value = entry.contentRect.width / parseFloat(getComputedStyle(entry.target).fontSize)
    })
    observer.observe(rail.value!)
})
onBeforeUnmount(() => observer?.disconnect())

const last = computed(() => Math.max(1, props.count - 1))
const progress = computed(() => props.frame / last.value * 100)
const spacing = 7.25 // em，和下方标签的最小宽度共用单位
// 刻线始终对准真实帧位。短阶段和长蓄力挤在一起时，只平移文字并用引线连接。
const markers = computed(() => {
    const starts = [...props.spans.map(s => s.first), last.value]
    const length = Math.max(widthEm.value, starts.length * spacing)
    let left = spacing / 2
    return starts.map((frame, i) => {
        const ratio = frame / last.value
        const x = Math.min(Math.max(left, ratio * length), length - (starts.length - i - 0.5) * spacing)
        left = x + spacing
        const span = props.spans[i]
        return {at: ratio * 100, label: x / length * 100, frame, span,
            caption: span ? [['ready', 'return', 'takeoff', 'fall'].includes(span.phase) ? '' : span.hit,
                t(`showcase.preview.${span.phase}`)].join(' ').trim() : '',
            text: `${+(ratio * 100).toFixed(1)}% · F${frame + 1}`}
    })
})
</script>

<template>
    <div class="scroll">
        <div ref="rail" class="phases" :style="{minWidth: markers.length * spacing + 'em'}">
            <div class="rail">
                <div class="elapsed" :style="{width: progress + '%'}" />
                <i v-for="(s,i) in spans" :key="s.id" :class="{active: i === isolated}"
                    :style="{left: markers[i].at + '%', width: markers[i+1].at - markers[i].at + '%'}" />
                <svg width="100%" height="15" aria-hidden="true">
                    <line v-for="m in markers" :key="m.label" :x1="m.at + '%'" y1="0" :x2="m.label + '%'" y2="15" />
                </svg>
                <input class="scrub" type="range" min="0" :max="count-1" :value="frame"
                    :aria-label="t('showcase.preview.timeline')" :aria-valuetext="`F${frame+1} · ${progress.toFixed(1)}%`"
                    @input="emit('seek', Number(($event.target as HTMLInputElement).value))">
            </div>
            <button v-for="(m,i) in markers" :key="i" :style="{left: m.label + '%'}"
                :class="{current: m.span && frame >= m.span.first && frame <= m.span.last}"
                :aria-pressed="m.span ? isolated === i : undefined"
                @click="m.span ? emit('phase', isolated === i ? undefined : i) : emit('seek', m.frame)">
                <span>{{ m.text }}</span>
                <b v-if="m.span">{{ m.caption }}</b>
            </button>
        </div>
    </div>
</template>

<style scoped>
.scroll { overflow-x: auto; padding: 0 var(--dc-space-2); margin-bottom: var(--dc-space-2); }
.phases { position: relative; height: 4.5rem; font-variant-numeric: tabular-nums; }
.rail { position: absolute; inset: 0.5rem 0 auto; height: 0.5625rem; background: #514737; border-radius: var(--dc-radius); }
.elapsed { height: 100%; background: var(--dc-gold); border-radius: inherit; }
i { position: absolute; top: -0.125rem; height: 0.8125rem; border-left: 2px solid var(--dc-bg-1); box-sizing: border-box; }
i.active { outline: 1px solid var(--dc-gold); outline-offset: 1px; }
svg { position: absolute; top: 0.6875rem; left: 0; stroke: var(--dc-border-strong); }
.scrub { appearance: none; position: absolute; inset: -0.4375rem -0.5rem auto; width: calc(100% + 1rem); height: 1.4375rem; margin: 0; background: transparent; cursor: ew-resize; }
.scrub::-webkit-slider-thumb { appearance: none; width: 1rem; height: 1.25rem; border-radius: var(--dc-radius-lg); border: 2px solid #312310; background: #fff0bc; }
button { position: absolute; top: 2.125rem; transform: translateX(-50%); padding: calc(var(--dc-space-1) * 0.25) 0; border: 0; background: transparent; font: inherit; font-size: var(--dc-fs-12); white-space: nowrap; color: var(--dc-text-dim); cursor: pointer; }
b { display: block; font-size: var(--dc-fs-13); font-weight: 500; color: var(--dc-text); }
button:hover, button.current, button:hover b, button.current b, button[aria-pressed=true] b { color: var(--dc-gold); }
button[aria-pressed=true] b { text-decoration: underline; text-underline-offset: 0.1875rem; }
</style>
