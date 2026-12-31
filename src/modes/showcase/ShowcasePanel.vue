<script setup lang="ts">
import {stageFrame} from './actor_framing.ts'
import {computed, onMounted, onBeforeUnmount, ref, type Ref} from 'vue'
import type {ActorStatus, SkillTimerStatus} from './actor.ts'
import {SHOWCASE_DEBUG_KINDS, type ShowcaseDebugKind} from './actor_debug.ts'
import {SPEED_OPTIONS} from './constants.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import AttackPreview from './AttackPreview.vue'
import Icon from '../../ui/icons/Icon.vue'
import type {PanelCallbacks, PanelOptions, PanelRowInfo} from './panel.ts'

const DEBUG_LABEL_KEYS: Readonly<Record<ShowcaseDebugKind, StringLocaleKey>> = {
    collision: 'showcase.debug.collision',
    hurt: 'showcase.debug.hurt',
    attack: 'showcase.debug.attack',
}

export interface ShowcaseRefreshState {
    readonly statuses: readonly ActorStatus[]
    readonly playing: boolean
    readonly speed: number
    readonly focusedId: number | null
    readonly debug: Readonly<Record<ShowcaseDebugKind, boolean>>
}

const props = defineProps<{
    readonly infos: Ref<readonly PanelRowInfo[]>
    readonly activeTabKey: Ref<string | undefined>
    readonly state: Ref<ShowcaseRefreshState>
    readonly callbacks: PanelCallbacks
    readonly options?: PanelOptions
}>()

const {locale, t} = useI18n()

const controls = ref<HTMLElement>()
const detail = ref<HTMLElement>()
let observer: ResizeObserver | undefined
const measure = () => {
    const style = getComputedStyle(document.documentElement)
    const inset = (side: string) => parseFloat(style.getPropertyValue('--dc-safe-' + side)) || 0
    props.callbacks.onLayout?.(stageFrame(window.innerWidth, window.innerHeight,
        controls.value!.getBoundingClientRect(), detail.value!.getBoundingClientRect(),
        {top: inset('top'), right: inset('right'), bottom: inset('bottom')}))
}
onMounted(() => {
    if (!props.callbacks.onLayout) return
    observer = new ResizeObserver(measure)
    observer.observe(controls.value!)
    observer.observe(detail.value!)
    window.addEventListener('resize', measure)
    measure()
})
onBeforeUnmount(() => {
    observer?.disconnect()
    window.removeEventListener('resize', measure)
})

const debugOpen = ref(false)
const preview = ref(false)
const setPreview = (open: boolean): void => {
    preview.value = open
    props.callbacks.onPreview?.(open)
}
const selectedAction = ref(props.options?.actionSelect?.initialValue ?? '')

const statusById = computed(() => new Map(props.state.value.statuses.map(st => [st.id, st])))
const infoById = computed(() => new Map(props.infos.value.map(info => [info.id, info])))

const clampPct = (ratio: number): string => `${Math.round(Math.min(Math.max(ratio, 0), 1) * 100)}%`

const rowHitText = (st: ActorStatus | undefined): string => {
    void locale.value
    if (st === undefined) return t('showcase.status.action')
    if (st.isBlocking) return t('showcase.status.blocking')
    if (st.mode === 'idle') return t(st.swimming ? 'entity.state.floating' : 'showcase.status.idle')
    if (st.mode === 'charging') return t('showcase.status.charging')
    return st.isMelee
        ? t({key: 'showcase.status.hit', args: [st.hitNumber, st.totalHits]})
        : t('showcase.status.shooting')
}

const rowPhaseText = (st: ActorStatus | undefined): string => {
    void locale.value
    if (st === undefined) return ''
    if (st.phaseName === 'idle' || st.mode === 'charging') return ''
    return t(`showcase.preview.${st.phaseName}`)
}

const focusedStatus = computed(() => {
    const id = props.state.value.focusedId
    return id === null ? undefined : statusById.value.get(id)
})

const previewSource = computed(() => infoById.value.get(props.state.value.focusedId ?? -1)?.preview?.())

const detailTitle = computed(() => {
    void locale.value
    const st = focusedStatus.value
    if (st === undefined) return ''
    const info = infoById.value.get(st.id)
    return info === undefined ? `${st.weaponName} · ${st.attackModuleLabel}` : optionLabel(info)
})

const detailHit = computed(() => {
    const st = focusedStatus.value
    if (st === undefined) return ''
    if (st.isBlocking) return t('showcase.detail.status_blocking')
    if (st.mode === 'idle') return t(st.swimming ? 'showcase.detail.status_floating' : 'showcase.detail.status_idle')
    if (st.mode === 'charging') return t('showcase.detail.status_charging')
    return st.isMelee
        ? t({key: 'showcase.detail.combo', args: [st.hitNumber, st.totalHits]})
        : t('showcase.detail.ranged')
})

const detailPhase = computed(() => {
    const st = focusedStatus.value
    if (st === undefined) return ''
    const pct = (st.phaseProgress * 100).toFixed(0)
    if (st.phaseName === 'idle') return t('showcase.detail.phase_none')
    if (st.mode === 'charging') return t('showcase.detail.phase_charging')
    return st.phaseName === 'done'
        ? t({key: 'showcase.detail.phase_done', args: [pct]})
        : t({key: 'showcase.detail.phase_running', args: [t(`showcase.preview.${st.phaseName}`), pct]})
})

const detailLink = computed(() => {
    const st = focusedStatus.value
    if (st === undefined) return ''
    if (st.mode === 'idle') return t('showcase.detail.link_none')
    if (st.mode === 'charging') return t('showcase.detail.link_charging')
    return t({key: 'showcase.detail.link', args: [t(st.link)]})
})

const elapsedCell = (elapsed: number, total: number, color: string): {width: string; background: string; text: string} => {
    if (elapsed >= 0 && total > 0) {
        return {width: clampPct(elapsed / total), background: color, text: `${elapsed.toFixed(2)}s`}
    }
    return {width: '0%', background: 'transparent', text: total > 0 ? `${total.toFixed(2)}s` : '-'}
}

const cooldownCell = (timer: SkillTimerStatus): {width: string; background: string; text: string} => {
    if (timer.cooldown > 0) {
        return {
            width: clampPct(timer.cooldownRemaining / timer.cooldown),
            background: timer.cooldownRemaining > 0 ? 'var(--dc-danger)' : 'var(--dc-info)',
            text: `${timer.cooldownRemaining.toFixed(1)}s`,
        }
    }
    return {width: '0%', background: 'transparent', text: '0.0s'}
}

const blurTarget = (e: Event): void => {
    ;(e.currentTarget as HTMLElement | null)?.blur()
}

const onFormChange = (e: Event): void => {
    props.callbacks.onTab?.((e.currentTarget as HTMLSelectElement).value)
    blurTarget(e)
}

const onSpeedChange = (e: Event): void => {
    props.callbacks.onSpeed(Number((e.currentTarget as HTMLSelectElement).value))
    blurTarget(e)
}

const onFocusSelectChange = (e: Event): void => {
    const val = (e.target as HTMLSelectElement).value
    props.callbacks.onFocus(val === '' ? null : Number(val))
    blurTarget(e)
}

const onActionChange = (e: Event): void => {
    const val = (e.target as HTMLSelectElement).value
    selectedAction.value = val
    props.callbacks.onAction?.(val)
    blurTarget(e)
}

const optionLabel = (info: PanelRowInfo): string => {
    void locale.value
    const name = info.nameOf()
    const sub = info.subOf()
    return sub.length > 0 && sub !== name ? `${name} · ${sub}` : name
}
</script>

<template>
    <div ref="controls" :lang="locale" class="dc-panel sch-panel dc-scene-controls" :class="{'has-focus': props.state.value.focusedId !== null, 'has-detail': focusedStatus !== undefined}"
        role="region" :aria-label="t(props.options?.titleKey ?? 'showcase.title')">
        <div class="sch-title">
            {{ t(props.options?.titleKey ?? 'showcase.title') }}
        </div>
        <div class="sch-sub">
            {{ t(props.options?.subtitleKey ?? 'showcase.subtitle') }}
        </div>

        <div v-if="props.options?.tabs !== undefined && props.options.tabs.length > 1" class="sch-tabs">
            <select class="sch-select sch-form" :aria-label="t('showcase.grounding.form')" :value="props.activeTabKey.value"
                @change="onFormChange">
                <option v-for="tab in props.options.tabs" :key="tab.key" :value="tab.key">{{ t(tab.labelKey) }}</option>
            </select>
            <button
                v-for="tab in props.options.tabs"
                :key="tab.key"
                type="button"
                class="sch-tab"
                :class="{active: props.activeTabKey.value === tab.key}"
                @click="props.callbacks.onTab?.(tab.key); blurTarget($event)"
            >
                {{ t(tab.labelKey) }}
            </button>
        </div>

        <div class="sch-controls">
            <button type="button" class="sch-btn sch-transport" :aria-label="t(props.state.value.playing ? 'showcase.pause' : 'showcase.resume')" @click="props.callbacks.onTogglePause(); blurTarget($event)">
                <Icon v-show="props.state.value.playing" name="pause" size="sm" />
                <Icon v-show="!props.state.value.playing" name="play" size="sm" />
                <span>{{ t(props.state.value.playing ? 'showcase.pause' : 'showcase.resume') }}</span>
            </button>
            <button type="button" class="sch-btn sch-transport" :aria-label="t('showcase.step')" @click="props.callbacks.onStep(); blurTarget($event)">
                <Icon class-name="sch-compact" name="step" size="sm" />
                <span>{{ t('showcase.step') }}</span>
            </button>
            <button
                v-for="opt in SPEED_OPTIONS"
                :key="opt"
                type="button"
                class="sch-btn sch-speed"
                :class="{active: props.state.value.speed === opt}"
                @click="props.callbacks.onSpeed(opt); blurTarget($event)"
            >
                {{ `${opt}×` }}
            </button>
            <select class="sch-select sch-compact" :aria-label="t('showcase.preview.rate')"
                :value="props.state.value.speed" @change="onSpeedChange">
                <option v-for="opt in SPEED_OPTIONS" :key="opt" :value="opt">{{ opt }}×</option>
            </select>
            <select
                class="sch-select sch-focus" :aria-label="t('showcase.focus_none')"
                :value="props.state.value.focusedId === null ? '' : String(props.state.value.focusedId)"
                @change="onFocusSelectChange"
            >
                <option value="">{{ t('showcase.focus_none') }}</option>
                <option v-for="info in props.infos.value" :key="info.id" :value="String(info.id)">
                    {{ optionLabel(info) }}
                </option>
            </select>
            <button type="button" class="sch-btn sch-compact" :aria-expanded="debugOpen"
                :aria-label="t('showcase.debug.title')" :title="t('showcase.debug.title')" @click="debugOpen = !debugOpen">
                <span>{{ t('showcase.debug.title') }}</span>
                <Icon :name="debugOpen ? 'chevron-down' : 'chevron-right'" size="sm" />
            </button>
        </div>

        <div v-if="props.options?.actionSelect !== undefined" class="sch-action">
            <span class="sch-action-label">{{ t(props.options.actionSelect.labelKey) }}</span>
            <select class="sch-select" :aria-label="t(props.options.actionSelect.labelKey)" :value="selectedAction" @change="onActionChange">
                <option v-for="choice in props.options.actionSelect.choices" :key="choice.value" :value="choice.value">
                    {{ t(choice.labelKey) }}
                </option>
            </select>
        </div>

        <div class="sch-debug" :class="{'is-open': debugOpen}">
            <span class="sch-debug-label">{{ t('showcase.debug.title') }}</span>
            <button
                v-for="kind in SHOWCASE_DEBUG_KINDS"
                :key="kind"
                type="button"
                class="sch-btn" :aria-pressed="props.state.value.debug[kind]"
                :class="{active: props.state.value.debug[kind]}"
                @click="props.callbacks.onDebugToggle(kind, !props.state.value.debug[kind]); blurTarget($event)"
            >
                {{ t(DEBUG_LABEL_KEYS[kind]) }}
            </button>
        </div>

        <div class="sch-list">
            <div
                v-for="info in props.infos.value"
                :key="info.id"
                class="sch-row"
                :class="{focused: props.state.value.focusedId === info.id}"
                @click="props.callbacks.onFocus(info.id)"
            >
                <span class="sch-dot" :style="{background: info.colorHex}" />
                <div class="sch-names">
                    <span class="sch-skill">{{ info.nameOf() }}</span>
                    <span class="sch-weapon" />
                    <span v-if="info.subOf() !== info.nameOf()" class="sch-hold">{{ info.subOf() }}</span>
                </div>
                <div class="sch-mid">
                    <div>{{ rowHitText(statusById.get(info.id)) }}</div>
                    <span
                        class="sch-phase"
                        :class="{done: statusById.get(info.id)?.phaseName === 'done' || statusById.get(info.id)?.phaseName === 'idle'}"
                    >
                        {{ rowPhaseText(statusById.get(info.id)) }}
                    </span>
                </div>
                <div class="sch-rowbar">
                    <div
                        class="sch-rowfill"
                        :style="{width: clampPct(statusById.get(info.id)?.phaseProgress ?? 0)}"
                    />
                </div>
            </div>
        </div>
    </div>

    <div ref="detail" v-show="focusedStatus !== undefined" class="dc-panel sch-detail">
        <template v-if="focusedStatus !== undefined">
            <div class="sch-title">{{ detailTitle }}</div>
            <button v-if="previewSource" class="sch-btn sch-preview" type="button" @click="setPreview(true)">{{ t('showcase.preview.open') }}</button>
            <div class="sch-readout"><span>{{ detailHit }}</span><span>{{ detailPhase }}</span></div>
            <div class="sch-progress-label">{{ t('showcase.total_progress') }}</div>
            <div class="sch-totalbar">
                <div class="sch-totalfill" :style="{width: clampPct(focusedStatus.attackProgress)}" />
            </div>
            <div class="sch-skillhead">
                <span class="sch-skillspacer" />
                <span>{{ t('showcase.timer.action') }}</span>
                <span>{{ t('showcase.timer.recovery') }}</span>
                <span>{{ t('showcase.timer.cooldown') }}</span>
            </div>
            <div>
                <div v-for="(timer, idx) in focusedStatus.slotTimers" :key="idx" class="sch-skillrow">
                    <span class="sch-skilllabel">{{ timer.label }}</span>
                    <div
                        v-for="(cell, cIdx) in [
                            elapsedCell(timer.actionElapsed, timer.duration, 'var(--dc-orange-bright)'),
                            elapsedCell(timer.recoveryElapsed, timer.recovery, 'var(--dc-info)'),
                            cooldownCell(timer),
                        ]"
                        :key="cIdx"
                        class="sch-cell"
                    >
                        <div class="sch-cellbar">
                            <div class="sch-cellfill" :style="{width: cell.width, background: cell.background}" />
                        </div>
                        <div class="sch-celltext">{{ cell.text }}</div>
                    </div>
                </div>
            </div>
            <div class="sch-link">{{ detailLink }}</div>
            <button type="button" class="sch-btn sch-unfocus" @click="props.callbacks.onFocus(null)">
                {{ t('showcase.unfocus') }}
            </button>
        </template>
    </div>
    <AttackPreview v-if="preview && previewSource" :source="previewSource" :initial-swimming="focusedStatus?.swimming" :title="detailTitle" @close="setPreview(false)" />
</template>

<style scoped>
.sch-panel {
    position: fixed; width: 21rem;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-13); line-height: 1.5;
    padding: var(--dc-space-roomy) var(--dc-space-4) var(--dc-space-3); user-select: none;
}
.sch-title { font-family: var(--dc-font-display); font-size: var(--dc-fs-16); font-weight: 700; color: var(--dc-gold); letter-spacing: var(--dc-tracking-1); }
.sch-sub { color: var(--dc-text-dim); font-size: var(--dc-fs-11); margin: var(--dc-space-half) 0 var(--dc-space-compact); }
.sch-tabs { display: flex; flex-wrap: wrap; gap: var(--dc-space-1); margin-bottom: var(--dc-space-2); }
.sch-tab {
    background: var(--dc-bg-3); color: var(--dc-text-dim); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: calc(var(--dc-space-1) * 0.75) var(--dc-space-compact); cursor: pointer; font: inherit; font-size: var(--dc-fs-12);
}
.sch-tab:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-tab.active { background: var(--dc-bg-3); border-color: var(--dc-orange); color: var(--dc-gold-bright); }
.sch-controls { display: flex; flex-wrap: wrap; gap: var(--dc-space-tight); align-items: center; margin-bottom: var(--dc-space-tight); }
.sch-debug { display: flex; flex-wrap: wrap; gap: var(--dc-space-tight); align-items: center; margin-bottom: var(--dc-space-2); }
.sch-debug .sch-debug-label { color: var(--dc-text-dim); font-size: var(--dc-fs-11); }
.sch-action { display: flex; gap: var(--dc-space-tight); align-items: center; margin-bottom: var(--dc-space-2); }
.sch-action .sch-action-label { color: var(--dc-text-dim); font-size: var(--dc-fs-11); flex: none; }
.sch-action .sch-select { flex: 1; max-width: none; }
.sch-btn {
    background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: var(--dc-space-1) var(--dc-space-compact); cursor: pointer; font: inherit;
}
.sch-btn:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-btn.active { background: var(--dc-bg-3); border-color: var(--dc-orange); color: var(--dc-gold-bright); }
.sch-select {
    background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: var(--dc-space-1) var(--dc-space-tight); font: inherit; max-width: 8.25rem;
}
.sch-list { max-height: 46vh; overflow-y: auto; scrollbar-gutter: stable; display: flex; flex-direction: column; gap: calc(var(--dc-space-1) * 0.75); }
.sch-row {
    display: flex; align-items: center; gap: var(--dc-space-2);
    padding: var(--dc-space-1) var(--dc-space-2); border-radius: var(--dc-radius); cursor: pointer;
    border: 1px solid transparent;
}
.sch-row:hover { background: var(--dc-bg-3); }
.sch-row.focused { border-color: var(--dc-gold); background: color-mix(in srgb, var(--dc-gold) 8%, transparent); }
.sch-dot { width: 0.625rem; height: 0.625rem; border-radius: 50%; flex: none; }
.sch-names { flex: 1; min-width: 0; }
.sch-skill { font-weight: 700; }
.sch-weapon { color: var(--dc-text-dim); font-size: var(--dc-fs-11); margin-left: var(--dc-space-tight); }
.sch-hold { color: var(--dc-gold); font-size: var(--dc-fs-10); margin-left: var(--dc-space-tight); }
.sch-mid { text-align: right; flex: none; font-size: var(--dc-fs-11); color: var(--dc-text-dim); min-width: 6.75rem; }
.sch-phase { color: var(--dc-gold); }
.sch-phase.done { color: var(--dc-text-mute); }
.sch-rowbar { height: 0.1875rem; border-radius: var(--dc-radius-sm); background: var(--dc-bg-3); overflow: hidden; margin-top: calc(var(--dc-space-1) * 0.75); }
.sch-rowfill { height: 100%; background: var(--dc-success); width: 0; }
.sch-detail {
    position: fixed; bottom: var(--dc-edge-bottom); right: var(--dc-edge-right); width: 16.75rem;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-13); line-height: 1.7;
    padding: var(--dc-space-3) var(--dc-space-4);
}
.sch-preview { width: 100%; margin-bottom: var(--dc-space-2); }
.sch-detail .sch-title { margin-bottom: var(--dc-space-1); }
.sch-totalbar { height: 0.375rem; border-radius: var(--dc-radius-sm); background: var(--dc-bg-3); overflow: hidden; margin: var(--dc-space-tight) 0; }
.sch-totalfill { height: 100%; background: var(--dc-gold); width: 0; }
.sch-skillhead { display: flex; gap: var(--dc-space-1); font-size: var(--dc-fs-9); color: var(--dc-text-dim); margin-top: var(--dc-space-tight); }
.sch-skillhead .sch-skillspacer { min-width: 3.5rem; flex: none; }
.sch-skillhead span { flex: 1; text-align: center; }
.sch-skillrow { display: flex; align-items: center; gap: var(--dc-space-1); margin-top: calc(var(--dc-space-1) * 0.75); }
.sch-skilllabel { opacity: .7; min-width: 3.5rem; font-size: var(--dc-fs-10); flex: none; }
.sch-cell { flex: 1; min-width: 0; }
.sch-cellbar { height: 0.25rem; background: var(--dc-bg-3); border-radius: var(--dc-radius-sm); overflow: hidden; }
.sch-cellfill { height: 100%; width: 0; border-radius: var(--dc-radius-sm); }
.sch-celltext { font-size: var(--dc-fs-9); text-align: center; opacity: .85; }
.sch-kv b { color: var(--dc-gold); }

.sch-detail { max-height: min(40dvh, var(--dc-usable-height) - var(--dc-toolbar-offset)); overflow-y: auto; scrollbar-gutter: stable; }
.sch-compact, .sch-form { display: none; }
.sch-readout span { display: block; }

@media (max-width: 68.75em), (max-height: 33.75em) {
    .sch-panel {
        display: grid;
        container-type: inline-size;
        grid-template-columns: minmax(0, max-content) minmax(8rem, 1fr);
        gap: var(--dc-space-tight);
        padding: var(--dc-space-2);
        width: min(24rem, var(--dc-usable-width));
    }
    .sch-panel > .sch-title, .sch-sub, .sch-speed, .sch-transport span,
    .sch-action-label, .sch-debug-label, .sch-debug:not(.is-open) { display: none; }
    .sch-compact { display: inline-flex; align-items: center; }
    .sch-tabs { min-width: 0; }
    .sch-tabs, .sch-controls, .sch-action, .sch-debug { margin: 0; gap: var(--dc-space-1); }
    .sch-tab, .sch-btn, .sch-select {
        min-height: var(--dc-control-height);
        padding: var(--dc-space-half) var(--dc-space-tight);
        white-space: nowrap;
    }
    .sch-tab, .sch-transport { min-width: var(--dc-control-height); justify-content: center; }
    .sch-action { grid-area: 1 / 2; min-width: 0; }
    .sch-action .sch-select, .sch-focus { min-width: 0; max-width: none; flex: 1; }
    .sch-controls .sch-focus { min-width: 5rem; }
    .sch-controls, .sch-debug, .sch-list { grid-column: 1 / -1; }
    .sch-controls { flex-wrap: wrap; }
    .sch-select { font-size: var(--dc-fs-12); }
    .sch-list { max-height: none; gap: var(--dc-space-half); }
    .sch-row {
        min-height: var(--dc-control-height);
        padding: var(--dc-space-half) var(--dc-space-1);
        gap: var(--dc-space-1);
        flex: none;
    }
    .sch-names { overflow-wrap: anywhere; }
    .sch-mid { display: flex; gap: var(--dc-space-tight); min-width: 0; }
    .sch-mid, .sch-hold { font-size: var(--dc-fs-12); }
    .sch-controls .sch-compact { white-space: nowrap; }
    .sch-focus, .sch-select { text-overflow: ellipsis; }
    .sch-detail {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        width: min(24rem, var(--dc-usable-width));
        padding: var(--dc-space-2);
        line-height: 1.4;
        align-items: center;
        column-gap: var(--dc-space-tight);
    }
    .sch-detail > * { grid-column: 1 / -1; }
    .sch-detail .sch-title { grid-column: 1; font-size: var(--dc-fs-14); overflow-wrap: anywhere; }
    .sch-detail .sch-preview { grid-column: 2; width: auto; margin: 0; }
    .sch-readout { display: flex; justify-content: space-between; gap: var(--dc-space-1); flex-wrap: wrap; }
    .sch-progress-label { grid-column: 1; font-size: var(--dc-fs-11); }
    .sch-totalbar { grid-column: 2; }
    .sch-link { grid-column: 1; }
    .sch-unfocus { grid-column: 2; }
    .sch-skillhead, .sch-skillrow { margin-top: var(--dc-space-half); }
}
@container (max-width: 20rem) {
    .sch-controls {
        display: grid;
        grid-template-columns: repeat(2, var(--dc-control-height)) 4.2rem minmax(0, 1fr) var(--dc-control-height);
    }
    .sch-controls .sch-select { min-width: 0; width: 100%; padding-inline: var(--dc-space-1); }
    .sch-controls .sch-btn.sch-compact { justify-content: center; }
    .sch-controls .sch-btn.sch-compact span { display: none; }
}
@container (max-width: 21rem) {
    .sch-tabs .sch-tab { display: none; }
    .sch-tabs .sch-form { display: block; width: 7.5rem; max-width: 100%; }
    .sch-controls .sch-btn.sch-compact { font-size: var(--dc-fs-12); }
}
@container (max-width: 26rem) {
    .sch-panel:lang(en) .sch-tab { display: none; }
    .sch-panel:lang(en) .sch-form { display: block; width: 7.5rem; max-width: 100%; }
}
@media (orientation: landscape) and (max-width: 68.75em), (orientation: landscape) and (max-height: 33.75em) {
    .sch-panel.has-focus, .sch-detail { width: min(23rem, 44vw); }
    .sch-panel.has-detail {
        max-height: calc((var(--dc-usable-height) - var(--dc-toolbar-offset) - var(--dc-space-2)) * 0.46);
    }
    .sch-detail {
        left: var(--dc-edge-left);
        right: auto;
        max-height: calc((var(--dc-usable-height) - var(--dc-toolbar-offset) - var(--dc-space-2)) * 0.54);
    }
}
@media (orientation: portrait) and (max-width: 68.75em) {
    .sch-panel { max-height: min(40dvh, var(--dc-usable-height) - var(--dc-toolbar-offset)); }
    .sch-panel.has-focus { max-height: 22dvh; }
    .sch-detail { max-height: 25dvh; max-width: var(--dc-usable-width); }
}
</style>
