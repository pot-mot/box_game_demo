<script setup lang="ts">
import {computed, ref, type Ref} from 'vue'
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
    if (st.phaseName === 'idle') return ''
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
    return info === undefined ? `${st.weaponName} · ${st.attackModuleLabel}` : `${info.nameOf()} · ${info.subOf()}`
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
    return sub.length > 0 ? `${name} · ${sub}` : name
}
</script>

<template>
    <div class="dc-panel sch-panel">
        <div class="sch-title">
            {{ t(props.options?.titleKey ?? 'showcase.title') }}
        </div>
        <div class="sch-sub">
            {{ t(props.options?.subtitleKey ?? 'showcase.subtitle') }}
        </div>

        <div v-if="props.options?.tabs !== undefined && props.options.tabs.length > 1" class="sch-tabs">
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
            <button type="button" class="sch-btn" @click="props.callbacks.onTogglePause(); blurTarget($event)">
                <Icon v-show="props.state.value.playing" name="pause" size="sm" />
                <Icon v-show="!props.state.value.playing" name="play" size="sm" />
                <span>{{ t(props.state.value.playing ? 'showcase.pause' : 'showcase.resume') }}</span>
            </button>
            <button type="button" class="sch-btn" @click="props.callbacks.onStep(); blurTarget($event)">
                {{ t('showcase.step') }}
            </button>
            <button
                v-for="opt in SPEED_OPTIONS"
                :key="opt"
                type="button"
                class="sch-btn"
                :class="{active: props.state.value.speed === opt}"
                @click="props.callbacks.onSpeed(opt); blurTarget($event)"
            >
                {{ `${opt}×` }}
            </button>
            <select
                class="sch-select"
                :value="props.state.value.focusedId === null ? '' : String(props.state.value.focusedId)"
                @change="onFocusSelectChange"
            >
                <option value="">{{ t('showcase.focus_none') }}</option>
                <option v-for="info in props.infos.value" :key="info.id" :value="String(info.id)">
                    {{ optionLabel(info) }}
                </option>
            </select>
        </div>

        <div v-if="props.options?.actionSelect !== undefined" class="sch-action">
            <span class="sch-action-label">{{ t(props.options.actionSelect.labelKey) }}</span>
            <select class="sch-select" :value="selectedAction" @change="onActionChange">
                <option v-for="choice in props.options.actionSelect.choices" :key="choice.value" :value="choice.value">
                    {{ t(choice.labelKey) }}
                </option>
            </select>
        </div>

        <div class="sch-debug">
            <span class="sch-debug-label">{{ t('showcase.debug.title') }}</span>
            <button
                v-for="kind in SHOWCASE_DEBUG_KINDS"
                :key="kind"
                type="button"
                class="sch-btn"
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
                    <span class="sch-hold">{{ info.subOf() }}</span>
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

    <div v-show="focusedStatus !== undefined" class="dc-panel sch-detail">
        <template v-if="focusedStatus !== undefined">
            <div class="sch-title">{{ detailTitle }}</div>
            <button v-if="previewSource" class="sch-btn sch-preview" type="button" @click="setPreview(true)">{{ t('showcase.preview.open') }}</button>
            <div>{{ detailHit }}</div>
            <div>{{ detailPhase }}</div>
            <div>{{ t('showcase.total_progress') }}</div>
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
            <div>{{ detailLink }}</div>
            <button type="button" class="sch-btn" @click="props.callbacks.onFocus(null)">
                {{ t('showcase.unfocus') }}
            </button>
        </template>
    </div>
    <AttackPreview v-if="preview && previewSource" :source="previewSource" :initial-swimming="focusedStatus?.swimming" :title="detailTitle" @close="setPreview(false)" />
</template>

<style scoped>
.sch-panel {
    position: fixed; top: var(--dc-space-4); left: var(--dc-space-4); width: 336px;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-13); line-height: 1.5;
    padding: 14px var(--dc-space-4) var(--dc-space-3); user-select: none;
}
.sch-title { font-family: var(--dc-font-display); font-size: 16px; font-weight: 700; color: var(--dc-gold); letter-spacing: 1px; }
.sch-sub { color: var(--dc-text-dim); font-size: 11px; margin: 2px 0 10px; }
.sch-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
.sch-tab {
    background: var(--dc-bg-3); color: var(--dc-text-dim); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 3px 10px; cursor: pointer; font: inherit; font-size: 12px;
}
.sch-tab:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-tab.active { background: var(--dc-bg-3); border-color: var(--dc-orange); color: var(--dc-gold-bright); }
.sch-controls { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 6px; }
.sch-debug { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 8px; }
.sch-debug .sch-debug-label { color: var(--dc-text-dim); font-size: 11px; }
.sch-action { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
.sch-action .sch-action-label { color: var(--dc-text-dim); font-size: 11px; flex: none; }
.sch-action .sch-select { flex: 1; max-width: none; }
.sch-btn {
    background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 4px 10px; cursor: pointer; font: inherit;
}
.sch-btn:hover { background: var(--dc-bg-2); border-color: var(--dc-border-strong); }
.sch-btn.active { background: var(--dc-bg-3); border-color: var(--dc-orange); color: var(--dc-gold-bright); }
.sch-select {
    background: var(--dc-bg-3); color: var(--dc-text); border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius); padding: 4px 6px; font: inherit; max-width: 132px;
}
.sch-list { max-height: 46vh; overflow-y: auto; scrollbar-gutter: stable; display: flex; flex-direction: column; gap: 3px; }
.sch-row {
    display: flex; align-items: center; gap: 8px;
    padding: 4px 8px; border-radius: var(--dc-radius); cursor: pointer;
    border: 1px solid transparent;
}
.sch-row:hover { background: var(--dc-bg-3); }
.sch-row.focused { border-color: var(--dc-gold); background: color-mix(in srgb, var(--dc-gold) 8%, transparent); }
.sch-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.sch-names { flex: 1; min-width: 0; }
.sch-skill { font-weight: 700; }
.sch-weapon { color: var(--dc-text-dim); font-size: 11px; margin-left: 6px; }
.sch-hold { color: var(--dc-gold); font-size: 10px; margin-left: 6px; }
.sch-mid { text-align: right; flex: none; font-size: 11px; color: var(--dc-text-dim); min-width: 108px; }
.sch-phase { color: var(--dc-gold); }
.sch-phase.done { color: var(--dc-text-mute); }
.sch-rowbar { height: 3px; border-radius: var(--dc-radius-sm); background: var(--dc-bg-3); overflow: hidden; margin-top: 3px; }
.sch-rowfill { height: 100%; background: var(--dc-success); width: 0; }
.sch-detail {
    position: fixed; bottom: var(--dc-space-4); right: var(--dc-space-4); width: 268px;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-13); line-height: 1.7;
    padding: var(--dc-space-3) var(--dc-space-4);
}
.sch-preview { width: 100%; margin-bottom: var(--dc-space-2); }
.sch-detail .sch-title { margin-bottom: 4px; }
.sch-totalbar { height: 6px; border-radius: var(--dc-radius-sm); background: var(--dc-bg-3); overflow: hidden; margin: 6px 0; }
.sch-totalfill { height: 100%; background: var(--dc-gold); width: 0; }
.sch-skillhead { display: flex; gap: 4px; font-size: 9px; color: var(--dc-text-dim); margin-top: 6px; }
.sch-skillhead .sch-skillspacer { min-width: 56px; flex: none; }
.sch-skillhead span { flex: 1; text-align: center; }
.sch-skillrow { display: flex; align-items: center; gap: 4px; margin-top: 3px; }
.sch-skilllabel { opacity: .7; min-width: 56px; font-size: 10px; flex: none; }
.sch-cell { flex: 1; min-width: 0; }
.sch-cellbar { height: 4px; background: var(--dc-bg-3); border-radius: var(--dc-radius-sm); overflow: hidden; }
.sch-cellfill { height: 100%; width: 0; border-radius: var(--dc-radius-sm); }
.sch-celltext { font-size: 9px; text-align: center; opacity: .85; }
.sch-kv b { color: var(--dc-gold); }
</style>
