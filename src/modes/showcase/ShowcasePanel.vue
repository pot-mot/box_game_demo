<script setup lang="ts">
import {useEscapeClose} from '../../ui/components/use_escape_close.ts'
import {stageFrame} from './actor_framing.ts'
import {computed, nextTick, onMounted, onBeforeUnmount, ref, watch, type Ref} from 'vue'
import type {ActorStatus, SkillTimerStatus} from './actor.ts'
import {SHOWCASE_DEBUG_KINDS, type ShowcaseDebugKind} from './actor_debug.ts'
import {SHOWCASE_ACTIONS, isShowcaseAction, type ShowcaseAction} from './actor_handle.ts'
import type {EquipmentState} from '../../character/equipment/types.ts'
import {FOCUS_FLOOR, SPEED_OPTIONS} from './constants.ts'
import type {StringLocaleKey} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'
import AttackPreview from './AttackPreview.vue'
import EquipmentConfigDialog from './EquipmentConfigDialog.vue'
import Icon from '../../ui/icons/Icon.vue'
import type {PanelCallbacks, PanelOptions, PanelRowInfo} from './panel.ts'

const DEBUG_LABEL_KEYS: Readonly<Record<ShowcaseDebugKind, StringLocaleKey>> = {
    character_model: 'showcase.debug.character_model',
    weapon_model: 'showcase.debug.weapon_model',
    vfx: 'showcase.debug.vfx',
    collision: 'showcase.debug.collision',
    hurt: 'showcase.debug.hurt',
    attack: 'showcase.debug.attack',
    skeleton_joints: 'showcase.debug.skeleton_joints',
    skeleton_bones: 'showcase.debug.skeleton_bones',
    ground_normals: 'showcase.debug.ground_normals',
}

export interface ShowcaseRefreshState {
    readonly focusedStatus?: ActorStatus
    readonly playing: boolean
    readonly speed: number
    readonly focusedId: number | null
    readonly debug: Readonly<Record<ShowcaseDebugKind, boolean>>
    readonly floorTiltDeg?: number
    readonly floorYawDeg?: number
    readonly detailAction?: ShowcaseAction | undefined
    readonly focusedEquipment?: EquipmentState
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
const equipOpen = ref(false)
const bones = ref(false)
const setBones = (open: boolean): void => {
    bones.value = open && props.state.value.focusedId !== null
    props.callbacks.onBones?.(bones.value)
}
useEscapeClose(() => bones.value, () => setBones(false))
const setPreview = (open: boolean): void => {
    if (open) setBones(false)
    preview.value = open
    props.callbacks.onPreview?.(open)
}
const onDetailActionChange = (e: Event): void => {
    const val = (e.target as HTMLSelectElement).value
    if (val === 'attack') {
        props.callbacks.onDetailAction?.(undefined)
    } else if (isShowcaseAction(val)) {
        props.callbacks.onDetailAction?.(val)
    }
    blurTarget(e)
}
const onFloorTiltChange = (e: Event): void => {
    const raw = Number((e.target as HTMLInputElement).value)
    if (!Number.isFinite(raw)) return
    props.callbacks.onFloorAngleChange?.(Math.max(-FOCUS_FLOOR.maxTiltDeg, Math.min(FOCUS_FLOOR.maxTiltDeg, raw)), props.state.value.floorYawDeg ?? 0)
}
const onFloorYawChange = (e: Event): void => {
    const raw = Number((e.target as HTMLInputElement).value)
    if (!Number.isFinite(raw)) return
    props.callbacks.onFloorAngleChange?.(props.state.value.floorTiltDeg ?? 0, Math.max(-FOCUS_FLOOR.maxYawDeg, Math.min(FOCUS_FLOOR.maxYawDeg, raw)))
}
const applyEquipment = (eq: EquipmentState): void => {
    props.callbacks.onEquipmentApply?.(eq)
    equipOpen.value = false
}
watch(() => props.state.value.focusedId, id => {
    equipOpen.value = false
    if (bones.value) setBones(false)
    if (id === null && preview.value) setPreview(false)
    if (props.callbacks.onLayout) void nextTick(measure)
})
const selectedAction = ref(props.options?.actionSelect?.initialValue ?? '')

const infoById = computed(() => new Map(props.infos.value.map(info => [info.id, info])))

const clampPct = (ratio: number): string => `${Math.round(Math.min(Math.max(ratio, 0), 1) * 100)}%`

const focusedStatus = computed(() => props.state.value.focusedStatus)

const previewSource = computed(() => {
    const base = infoById.value.get(props.state.value.focusedId ?? -1)?.preview?.()
    if (base === undefined) return undefined
    const eq = props.state.value.focusedEquipment ?? props.callbacks.getFocusedEquipment?.()
    return eq !== undefined ? {...base, equipment: eq} : base
})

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
            <select class="sch-select sch-form" :aria-label="t('showcase.tab.form')" :value="props.activeTabKey.value"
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
            <select
                v-if="focusedStatus !== undefined"
                v-show="!preview"
                class="sch-select sch-detail-select"
                :aria-label="t('showcase.action.title')"
                :value="props.state.value.detailAction ?? 'attack'"
                @change="onDetailActionChange"
            >
                <option value="attack">{{ t('showcase.detail.attack_loop') }}</option>
                <option v-for="action in SHOWCASE_ACTIONS" :key="action" :value="action">{{ t(`entity.state.${action}`) }}</option>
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
            <label
                v-for="kind in SHOWCASE_DEBUG_KINDS"
                :key="kind"
                class="sch-debug-check"
            >
                <input
                    type="checkbox"
                    class="dc-check"
                    :checked="props.state.value.debug[kind]"
                    @change="props.callbacks.onDebugToggle(kind, ($event.target as HTMLInputElement).checked)"
                >
                <span>{{ t(DEBUG_LABEL_KEYS[kind]) }}</span>
            </label>
        </div>

        <div v-show="!preview" class="sch-controls sch-transport-row">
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
        </div>

        <div v-if="focusedStatus !== undefined" v-show="!preview" class="sch-progress-section">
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
        </div>
    </div>

    <div ref="detail" v-show="focusedStatus !== undefined" class="dc-panel sch-detail">
        <template v-if="focusedStatus !== undefined">
            <div class="sch-title">{{ detailTitle }}</div>
            <div class="sch-detail-actions">
                <button v-if="previewSource" class="sch-btn" type="button" @click="equipOpen = true">{{ t('showcase.detail.equip_config') }}</button>
                <button v-if="previewSource" class="sch-btn" type="button" @click="setPreview(true)">{{ t('showcase.preview.open') }}</button>
                <button v-if="previewSource" class="sch-btn" type="button" :disabled="preview" :aria-pressed="bones" @click="setBones(!bones)">{{ t('showcase.detail.bone_edit') }}</button>
            </div>
            <div class="sch-floor-grid">
                <label class="sch-detail-field">
                    <span>{{ t('showcase.detail.floor_tilt') }}</span>
                    <input class="dc-input sch-floor-input" type="number" step="1" :min="-FOCUS_FLOOR.maxTiltDeg" :max="FOCUS_FLOOR.maxTiltDeg" :value="props.state.value.floorTiltDeg ?? 0" @input="onFloorTiltChange">
                </label>
                <label class="sch-detail-field">
                    <span>{{ t('showcase.detail.floor_yaw') }}</span>
                    <input class="dc-input sch-floor-input" type="number" step="1" :min="-FOCUS_FLOOR.maxYawDeg" :max="FOCUS_FLOOR.maxYawDeg" :value="props.state.value.floorYawDeg ?? 0" @input="onFloorYawChange">
                </label>
            </div>
            <button type="button" class="sch-btn sch-unfocus" @click="props.callbacks.onFocus(null)">
                {{ t('showcase.unfocus') }}
            </button>
        </template>
    </div>
    <div v-if="bones && focusedStatus?.timeline" id="bone-timeline" class="dc-panel sch-bone-time"
        :data-playhead-time="focusedStatus.timeline.time" @pointerdown.stop @wheel.stop>
        <span>{{ props.state.value.detailAction ? t(`entity.state.${props.state.value.detailAction}`) : detailTitle }}</span>
        <input type="range" min="0" :max="focusedStatus.timeline.duration" step="any"
            :aria-label="t('showcase.detail.bone_edit')" :value="focusedStatus.timeline.time"
            @input="props.callbacks.onBoneSeek?.(($event.target as HTMLInputElement).valueAsNumber)">
        <output>{{ focusedStatus.timeline.time.toFixed(2) }} / {{ focusedStatus.timeline.duration.toFixed(2) }}</output>
        <button class="sch-btn" type="button" @click="setBones(false)">{{ t('common.close') }}</button>
    </div>
    <AttackPreview
        v-if="preview && previewSource"
        :key="`${previewSource.bodyFormId ?? 'humanoid'}:${previewSource.id}:${previewSource.weapon.id}:${previewSource.attackModule}:${JSON.stringify(previewSource.equipment?.armor ?? {})}:${JSON.stringify(previewSource.equipment?.limb ?? {})}`"
        :source="previewSource"
        :bind-preview-tick="props.callbacks.bindPreviewTick"
        :initial-swimming="focusedStatus?.swimming"
        :debug-state="props.state.value.debug"
        :floor-tilt-deg="props.state.value.floorTiltDeg ?? 0"
        :floor-yaw-deg="props.state.value.floorYawDeg ?? 0"
        :title="detailTitle"
        @close="setPreview(false)"
    />
    <EquipmentConfigDialog
        v-if="equipOpen && previewSource"
        :body-form-id="previewSource.bodyFormId ?? 'humanoid'"
        :equipment="props.callbacks.getFocusedEquipment?.() ?? {weapon: {}, armor: {}, limb: {}}"
        :on-apply="applyEquipment"
        :on-close="() => { equipOpen = false }"
    />
</template>

<style scoped>
.sch-bone-time {
    position: fixed;
    bottom: var(--dc-edge-bottom);
    left: 50%;
    transform: translateX(-50%);
    z-index: 150;
    width: min(var(--dc-showcase-timeline-width), var(--dc-usable-width));
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    padding: var(--dc-space-2);
    pointer-events: auto;
}
.sch-bone-time input { flex: 1; min-width: 0; accent-color: var(--dc-gold); }
.sch-bone-time output { font-variant-numeric: tabular-nums; white-space: nowrap; }
.sch-bone-time span { max-width: 30%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.sch-panel {
    position: fixed; width: var(--dc-showcase-controls-width); z-index: 260;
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
.sch-debug-check { display: inline-flex; align-items: center; gap: var(--dc-space-1); font-size: var(--dc-fs-11); cursor: pointer; }
.sch-detail-actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--dc-space-1); margin-bottom: var(--dc-space-2); }
.sch-detail-actions .sch-btn { padding-inline: var(--dc-space-1); font-size: var(--dc-fs-11); text-align: center; }
.sch-detail-field { display: flex; align-items: center; justify-content: space-between; gap: var(--dc-space-2); font-size: var(--dc-fs-11); margin-bottom: var(--dc-space-1); }
.sch-detail-select { flex: 1; max-width: none; }
.sch-floor-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dc-space-2); margin-bottom: var(--dc-space-1); }
.sch-floor-input { width: var(--dc-showcase-angle-width); text-align: right; }
.sch-progress-section {
    grid-column: 1 / -1;
    margin-top: var(--dc-space-2);
    padding-top: var(--dc-space-2);
    border-top: 1px solid var(--dc-border);
    max-height: 44vh;
    overflow-y: auto;
    scrollbar-gutter: stable;
}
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
    border-radius: var(--dc-radius); padding: var(--dc-space-1) var(--dc-space-tight); font: inherit; max-width: var(--dc-showcase-select-width);
}
.sch-detail {
    position: fixed; bottom: var(--dc-edge-bottom); right: var(--dc-edge-right); width: var(--dc-showcase-details-width); z-index: 260;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-13); line-height: 1.7;
    padding: var(--dc-space-3) var(--dc-space-4);
}
.sch-detail .sch-title { margin-bottom: var(--dc-space-1); }
.sch-totalbar { height: var(--dc-space-tight); border-radius: var(--dc-radius-sm); background: var(--dc-bg-3); overflow: hidden; margin: var(--dc-space-tight) 0; }
.sch-totalfill { height: 100%; background: var(--dc-gold); width: 0; }
.sch-skillhead { display: flex; gap: var(--dc-space-1); font-size: var(--dc-fs-9); color: var(--dc-text-dim); margin-top: var(--dc-space-tight); }
.sch-skillhead .sch-skillspacer { min-width: var(--dc-showcase-timer-label-width); flex: none; }
.sch-skillhead span { flex: 1; text-align: center; }
.sch-skillrow { display: flex; align-items: center; gap: var(--dc-space-1); margin-top: calc(var(--dc-space-1) * 0.75); }
.sch-skilllabel { opacity: .7; min-width: var(--dc-showcase-timer-label-width); font-size: var(--dc-fs-10); flex: none; }
.sch-cell { flex: 1; min-width: 0; }
.sch-cellbar { height: var(--dc-space-1); background: var(--dc-bg-3); border-radius: var(--dc-radius-sm); overflow: hidden; }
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
        grid-template-columns: minmax(0, max-content) minmax(var(--dc-showcase-action-width), 1fr);
        gap: var(--dc-space-tight);
        padding: var(--dc-space-2);
        width: min(var(--dc-showcase-compact-panel-width), var(--dc-usable-width));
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
    .sch-controls .sch-focus { min-width: var(--dc-showcase-focus-width); }
    .sch-controls, .sch-debug { grid-column: 1 / -1; }
    .sch-controls { flex-wrap: wrap; }
    .sch-select { font-size: var(--dc-fs-12); }
    .sch-controls .sch-compact { white-space: nowrap; }
    .sch-focus, .sch-select { text-overflow: ellipsis; }
    .sch-detail {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        width: min(var(--dc-showcase-compact-panel-width), var(--dc-usable-width));
        padding: var(--dc-space-2);
        line-height: 1.4;
        align-items: center;
        column-gap: var(--dc-space-tight);
    }
    .sch-detail > * { grid-column: 1 / -1; }
    .sch-detail .sch-title { grid-column: 1; font-size: var(--dc-fs-14); overflow-wrap: anywhere; }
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
        grid-template-columns: repeat(2, var(--dc-control-height)) var(--dc-showcase-rate-width) minmax(0, 1fr) var(--dc-control-height);
    }
    .sch-controls .sch-select { min-width: 0; width: 100%; padding-inline: var(--dc-space-1); }
    .sch-controls .sch-btn.sch-compact { justify-content: center; }
    .sch-controls .sch-btn.sch-compact span { display: none; }
}
@container (max-width: 21rem) {
    .sch-tabs .sch-tab { display: none; }
    .sch-tabs .sch-form { display: block; width: var(--dc-showcase-form-width); max-width: 100%; }
    .sch-controls .sch-btn.sch-compact { font-size: var(--dc-fs-12); }
}
@container (max-width: 26rem) {
    .sch-panel:lang(en) .sch-tab { display: none; }
    .sch-panel:lang(en) .sch-form { display: block; width: var(--dc-showcase-form-width); max-width: 100%; }
}
@media (orientation: landscape) and (max-width: 68.75em), (orientation: landscape) and (max-height: 33.75em) {
    .sch-panel.has-focus, .sch-detail { width: min(var(--dc-showcase-landscape-panel-width), 44vw); }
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
@media (pointer: coarse) and (orientation: landscape) {
    .sch-panel:not(.has-focus) {
        max-height: calc(var(--dc-usable-height) - var(--dc-toolbar-offset) - 8.5rem);
    }
}
</style>
