<script setup lang="ts">
import type {Ref, ShallowRef} from 'vue'
import type {PlayerDebugHUDData, TimerCellData} from './player_debug_hud.ts'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly visible: Ref<boolean>
    readonly data: ShallowRef<PlayerDebugHUDData | undefined>
}>()

const {t} = useI18n()

const clampPct = (ratio: number): string => `${Math.max(0, Math.min(1, ratio)) * 100}%`

const cellEntries = (row: {readonly action: TimerCellData; readonly recovery: TimerCellData; readonly cooldown: TimerCellData}): readonly TimerCellData[] =>
    [row.action, row.recovery, row.cooldown]
</script>

<template>
    <div
        v-show="props.visible.value"
        id="player-debug-hud"
        class="dc-panel dc-mono player-debug-hud"
    >
        <div class="dc-hint player-debug-hud__title">
            {{ t('play.debug.title') }}
        </div>
        <template v-if="props.data.value !== undefined">
            <div class="player-debug-hud__line">
                {{ t({key: 'play.hud.state', args: [props.data.value.stateName, props.data.value.stateTime.toFixed(2)]}) }}
            </div>
            <div class="dc-dim player-debug-hud__line">
                {{ t({key: 'play.hud.loadout', args: [props.data.value.weaponLabel, props.data.value.attackModuleLabel]}) }}
            </div>
            <div class="dc-dim player-debug-hud__line">
                {{ t({key: 'play.debug.position', args: [props.data.value.positionX.toFixed(2), props.data.value.positionY.toFixed(2), props.data.value.positionZ.toFixed(2)]}) }}
            </div>
            <div class="dc-dim player-debug-hud__line">
                {{ t({key: 'play.debug.facing', args: [props.data.value.facingDeg.toFixed(1)]}) }}
            </div>
            <div class="dc-dim player-debug-hud__line">
                {{ t({key: 'play.debug.camera', args: [props.data.value.cameraYawDeg.toFixed(1), props.data.value.cameraPitchDeg.toFixed(1)]}) }}
            </div>

            <div class="dc-hint player-debug-hud__timers-title">
                {{ t('play.hud.timers') }}
            </div>
            <div class="player-debug-hud__list">
                <div
                    v-for="(timer, idx) in props.data.value.timers"
                    v-show="timer.visible"
                    :key="idx"
                    class="dc-row player-debug-hud__timer-row"
                >
                    <span class="dc-dim player-debug-hud__timer-label">{{ timer.label }}</span>
                    <div class="dc-bar player-debug-hud__timer-bar">
                        <div
                            class="dc-bar__fill player-debug-hud__bar-fill"
                            :style="{width: clampPct(timer.fillRatio), background: timer.fillColor}"
                        />
                    </div>
                    <span class="player-debug-hud__timer-text">{{ timer.text }}</span>
                </div>
            </div>

            <div class="dc-hint player-debug-hud__skills-title">
                {{ t('play.hud.skills') }}
            </div>
            <div class="dc-mute player-debug-hud__skills-header">
                <span class="player-debug-hud__skill-spacer" />
                <span class="player-debug-hud__skill-col">{{ t('play.hud.col.action') }}</span>
                <span class="player-debug-hud__skill-col">{{ t('play.hud.col.recovery') }}</span>
                <span class="player-debug-hud__skill-col">{{ t('play.hud.col.cooldown') }}</span>
            </div>
            <div class="player-debug-hud__list">
                <div
                    v-for="(skill, idx) in props.data.value.skillTimers"
                    :key="idx"
                    class="dc-row player-debug-hud__skill-row"
                >
                    <span class="dc-dim player-debug-hud__skill-label">{{ skill.label }}</span>
                    <div
                        v-for="(cell, cIdx) in cellEntries(skill)"
                        :key="cIdx"
                        class="player-debug-hud__cell"
                    >
                        <div class="dc-bar player-debug-hud__cell-bar">
                            <div
                                class="dc-bar__fill player-debug-hud__bar-fill"
                                :style="{width: clampPct(cell.fillRatio), background: cell.fillColor}"
                            />
                        </div>
                        <div class="player-debug-hud__cell-text">
                            {{ cell.text }}
                        </div>
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>

<style scoped>
.player-debug-hud {
    position: fixed;
    top: var(--dc-space-4);
    left: 280px;
    padding: 10px 14px;
    min-width: 240px;
    pointer-events: none;
    z-index: 100;
}

.player-debug-hud__title {
    margin-bottom: var(--dc-space-1);
}

.player-debug-hud__line {
    font-size: var(--dc-fs-12);
}

.player-debug-hud__timers-title {
    margin-top: var(--dc-space-1);
}

.player-debug-hud__skills-title {
    margin-top: 6px;
}

.player-debug-hud__list {
    font-size: var(--dc-fs-11);
}

.player-debug-hud__timer-row {
    gap: var(--dc-space-1);
    margin-top: 1px;
}

.player-debug-hud__timer-label {
    min-width: 36px;
}

.player-debug-hud__timer-bar,
.player-debug-hud__cell-bar {
    height: 4px;
}

.player-debug-hud__timer-bar {
    flex: 1;
}

.player-debug-hud__bar-fill {
    height: 100%;
    transition: none;
}

.player-debug-hud__timer-text {
    min-width: 64px;
    text-align: right;
}

.player-debug-hud__skills-header {
    display: flex;
    gap: var(--dc-space-1);
    font-size: 9px;
    margin-top: 2px;
}

.player-debug-hud__skill-spacer,
.player-debug-hud__skill-label {
    min-width: 56px;
}

.player-debug-hud__skill-col {
    flex: 1;
    text-align: center;
}

.player-debug-hud__skill-row {
    gap: var(--dc-space-1);
    margin-top: 3px;
}

.player-debug-hud__skill-label {
    font-size: var(--dc-fs-10);
}

.player-debug-hud__cell {
    flex: 1;
    min-width: 0;
}

.player-debug-hud__cell-text {
    font-size: 9px;
    text-align: center;
    opacity: .85;
}
</style>
