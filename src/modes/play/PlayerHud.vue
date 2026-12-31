<script setup lang="ts">
import {computed, type Ref} from 'vue'
import type {PlayerHUDData} from './player_hud.ts'
import {useI18n} from '../../i18n/vue.ts'
import type {PlayerTouchInput} from '../control/player_touch.ts'
import PlayerTouch from './PlayerTouch.vue'
import HudBar from './HudBar.vue'

/** HUD 计时条填充色令牌（与主题色一致） */
const FILL_DANGER = 'var(--dc-danger)'
const FILL_ORANGE = 'var(--dc-orange-bright)'

const props = defineProps<{
    readonly inventoryOpen: Ref<boolean>
    readonly touch?: PlayerTouchInput
    readonly bottomRight?: boolean
    readonly visible: Ref<boolean>
    readonly data: Ref<PlayerHUDData>
}>()

const {t} = useI18n()

const chargeRatio = computed(() => Math.max(0, Math.min(1, props.data.value.charge)))
</script>

<template>
    <div
        v-show="props.visible.value && !props.inventoryOpen.value"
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
        <div id="player-consumables" class="player-hud__consumables">
            <PlayerTouch v-if="props.touch && props.visible.value && !props.inventoryOpen.value"
                :touch="props.touch" :flying="props.data.value.flying" :swimming="props.data.value.swimming"
                :locked="props.data.value.locked" :heavy-charge="props.data.value.heavyHolding ? chargeRatio : 0" />
        </div>
    </div>
</template>

<style scoped>
.player-hud {
    position: fixed;
    top: var(--dc-edge-top);
    left: var(--dc-edge-left);
    padding: var(--dc-space-2) var(--dc-space-3);
    min-width: 15rem;
    pointer-events: none;
    z-index: 100;
}

.player-hud--bottom-right {
    inset: auto var(--dc-edge-right) var(--dc-edge-bottom) auto;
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
    height: 0.5rem;
    margin: var(--dc-space-1) 0;
}

.player-hud__hp-text {
    text-align: right;
    font-size: var(--dc-fs-12);
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__sub-bar {
    height: 0.375rem;
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__extra-row {
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__bar-compact {
    height: 0.375rem;
}

.player-hud__fill-instant {
    height: 100%;
    transition: none;
}

@media (max-width: 33.75em) {
    .player-hud { min-width: 0; width: min(15rem, var(--dc-usable-width) - var(--dc-toolbar-offset)); }
}

@media (max-width: 68.75em), (max-height: 40em), (any-pointer: coarse) {
    .player-hud {
        --play-key: min(clamp(3.3rem, 13vmin, 4.35rem), var(--dc-usable-width) / 6.75);
        display: grid;
        align-items: center;
        grid-template-columns: auto minmax(0, 1fr) auto;
        gap: var(--dc-space-half) var(--dc-space-2);
        padding: var(--dc-space-1) var(--dc-space-2);
        min-width: 0;
        width: min(17rem, var(--dc-usable-width) - var(--dc-toolbar-offset));
    }
    .player-hud__extra-row { display: contents; }
    .player-hud__label, .player-hud__hp-text, .player-hud__hp-bar, .player-hud__sub-bar { margin: 0; }
    .player-hud__label { font-size: var(--dc-fs-11); color: var(--dc-text); }
    .player-hud__hp-text { font-size: var(--dc-fs-11); }
    .player-hud__sub-bar, .player-hud__bar-compact { grid-column: 2 / -1; }
}
@media (any-pointer: coarse) {
    .player-hud:not(.player-hud--bottom-right) {
        left: calc(var(--dc-edge-left) + var(--dc-toolbar-offset));
        width: min(17rem, var(--dc-usable-width) - 2 * var(--dc-toolbar-offset));
    }
    .player-hud:not(.player-hud--bottom-right) .player-hud__consumables {
        position: fixed;
        inset: auto var(--dc-edge-right) var(--dc-edge-bottom) auto;
        width: calc(3.35 * var(--play-key));
        height: calc(3.1 * var(--play-key));
        pointer-events: none;
    }
    :where(.player-hud__consumables) :deep(:where(.play-key)) {
        pointer-events: auto;
        touch-action: none;
        display: grid;
        place-items: center;
        grid-template: 100% / 100%;
        width: var(--play-key);
        height: var(--play-key);
        border: 1px solid var(--dc-border-strong);
        background: color-mix(in srgb, var(--dc-bg-1) 86%, transparent);
        color: var(--dc-gold-bright);
        border-radius: 50%;
        padding: 0;
        box-shadow: var(--dc-inset);
    }
    .player-hud__consumables :deep(.play-key .dc-icon) { width: 58%; height: 58%; }
}
</style>
