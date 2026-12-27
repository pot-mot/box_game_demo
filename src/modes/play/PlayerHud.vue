<script setup lang="ts">
import {computed, type Ref} from 'vue'
import type {PlayerHUDData} from './player_hud.ts'
import {useI18n} from '../../i18n/vue.ts'
import HudBar from './HudBar.vue'

/** HUD 计时条填充色令牌（与主题色一致） */
const FILL_DANGER = 'var(--dc-danger)'
const FILL_ORANGE = 'var(--dc-orange-bright)'

const props = defineProps<{
    readonly bottomRight?: boolean
    readonly visible: Ref<boolean>
    readonly data: Ref<PlayerHUDData>
}>()

const {t} = useI18n()

const chargeRatio = computed(() => Math.max(0, Math.min(1, props.data.value.charge)))
</script>

<template>
    <div
        v-show="props.visible.value"
        id="player-hud"
        :class="{'player-hud--bottom-right': props.bottomRight}"
        class="dc-panel dc-mono player-hud"
    >
        <div class="dc-hint player-hud__label">
            {{ t('play.hud.hp') }}
        </div>
        <HudBar kind="health" class="player-hud__hp-bar" fill-class="player-hud__fill-smooth"
            :value="props.data.value.health" :max="props.data.value.maxHealth" />
        <div class="player-hud__hp-text">
            {{ `${props.data.value.health} / ${props.data.value.maxHealth}` }}
        </div>

        <div class="dc-hint player-hud__label">
            {{ t('play.hud.poise') }}
        </div>
        <HudBar kind="poise" class="player-hud__sub-bar" fill-class="player-hud__fill-smooth"
            :value="props.data.value.poise" :max="props.data.value.poiseMax" />

        <div class="dc-hint player-hud__label">
            {{ t('play.hud.stamina') }}
        </div>
        <HudBar kind="stamina" class="player-hud__sub-bar" fill-class="player-hud__fill-smooth"
            :value="props.data.value.stamina" :max="props.data.value.staminaMax" />

        <div v-show="props.data.value.guardMax > 0" class="player-hud__extra-row">
            <div class="dc-hint player-hud__label">
                {{ t('play.hud.guard') }}
            </div>
            <HudBar kind="guard" class="player-hud__bar-compact" fill-class="player-hud__fill-smooth"
                :value="props.data.value.guard" :max="props.data.value.guardMax" />
        </div>

        <div v-show="props.data.value.charging" class="player-hud__extra-row">
            <div class="dc-hint player-hud__label">
                {{ props.data.value.charging ? t({key: 'play.hud.charge_pct', args: [String(Math.round(chargeRatio * 100))]}) : t('play.hud.charge') }}
            </div>
            <div class="dc-bar player-hud__bar-compact">
                <div
                    class="dc-bar__fill player-hud__fill-instant"
                    :style="{width: `${chargeRatio * 100}%`, background: chargeRatio >= 1 ? FILL_DANGER : FILL_ORANGE}"
                />
            </div>
        </div>
        <div id="player-consumables" class="player-hud__consumables" />
    </div>
</template>

<style scoped>
.player-hud {
    position: fixed;
    top: var(--dc-space-4);
    left: var(--dc-space-4);
    padding: var(--dc-space-2) var(--dc-space-3);
    min-width: 240px;
    pointer-events: none;
    z-index: 100;
}

.player-hud--bottom-right {
    inset: auto var(--dc-space-4) var(--dc-space-4) auto;
    z-index: 40;
}

.player-hud__consumables {
    position: absolute;
    inset: calc(100% + var(--dc-space-2)) 0 auto;
    pointer-events: auto;
}

.player-hud--bottom-right .player-hud__consumables {
    inset: auto 0 calc(100% + var(--dc-space-2));
}

.player-hud__label {
    margin-bottom: calc(var(--dc-space-1) / 2);
}

.player-hud__hp-bar {
    height: 8px;
    margin: var(--dc-space-1) 0;
}

.player-hud__hp-text {
    text-align: right;
    font-size: var(--dc-fs-12);
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__sub-bar {
    height: 6px;
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__extra-row {
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__bar-compact {
    height: 6px;
}

.player-hud__fill-instant {
    height: 100%;
    transition: none;
}
</style>
