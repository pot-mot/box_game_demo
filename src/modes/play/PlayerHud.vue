<script setup lang="ts">
import {computed, type Ref} from 'vue'
import type {PlayerHUDData} from './player_hud.ts'
import {useI18n} from '../../i18n/vue.ts'
import type {PlayerTouchInput} from '../control/player_touch.ts'
import PlayerTouch from './PlayerTouch.vue'
import HudBar from './HudBar.vue'

const props = defineProps<{
    readonly consumableHost: HTMLElement
    readonly inventoryOpen: Ref<boolean>
    readonly touch?: PlayerTouchInput
    readonly bottomRight?: boolean
    readonly visible: Ref<boolean>
    readonly data: Ref<PlayerHUDData>
}>()

const {t} = useI18n()
const bindConsumables = (node: unknown): void => {
    if (node instanceof HTMLElement && props.consumableHost.parentNode !== node) node.appendChild(props.consumableHost)
}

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
            :value="props.data.value.health" :max="props.data.value.maxHealth">
            <span class="player-hud__bar-value">{{ `${Math.round(props.data.value.health)} / ${Math.round(props.data.value.maxHealth)}` }}</span>
        </HudBar>

        <div class="dc-hint player-hud__label">
            {{ t('play.hud.poise') }}
        </div>
        <HudBar kind="poise" class="player-hud__sub-bar" fill-class="player-hud__fill-smooth"
            :value="props.data.value.poise" :max="props.data.value.poiseMax">
            <span class="player-hud__bar-value">{{ `${Math.round(props.data.value.poise)} / ${Math.round(props.data.value.poiseMax)}` }}</span>
        </HudBar>

        <div class="dc-hint player-hud__label">
            {{ t('play.hud.stamina') }}
        </div>
        <HudBar kind="stamina" class="player-hud__sub-bar" fill-class="player-hud__fill-smooth"
            :value="props.data.value.stamina" :max="props.data.value.staminaMax">
            <span class="player-hud__bar-value">{{ `${Math.round(props.data.value.stamina)} / ${Math.round(props.data.value.staminaMax)}` }}</span>
        </HudBar>

        <div v-show="props.data.value.guardMax > 0" class="player-hud__extra-row">
            <div class="dc-hint player-hud__label">
                {{ t('play.hud.guard') }}
            </div>
            <HudBar kind="guard" class="player-hud__bar-compact" fill-class="player-hud__fill-smooth"
                :value="props.data.value.guard" :max="props.data.value.guardMax">
                <span class="player-hud__bar-value">{{ `${Math.round(props.data.value.guard)} / ${Math.round(props.data.value.guardMax)}` }}</span>
            </HudBar>
        </div>
        <div id="player-consumables" :ref="bindConsumables" class="player-hud__consumables">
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
    position: relative;
    height: 1rem;
    margin: var(--dc-space-1) 0 calc(var(--dc-space-3) / 2);
}

.player-hud__sub-bar {
    position: relative;
    height: 0.875rem;
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__extra-row {
    margin-bottom: calc(var(--dc-space-3) / 2);
}

.player-hud__bar-compact {
    position: relative;
    height: 0.875rem;
}

.player-hud__bar-value {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--dc-text);
    font-size: var(--dc-fs-11);
    line-height: 1;
    text-shadow: 0 0.0625rem 0.125rem var(--dc-bg-0);
}

@media (max-width: 33.75em) {
    .player-hud { min-width: 0; width: min(15rem, var(--dc-usable-width) - var(--dc-toolbar-offset)); }
}

@media (max-width: 68.75em), (max-height: 40em), (pointer: coarse) {
    .player-hud {
        --play-key: min(clamp(3.3rem, 13vmin, 4.35rem), var(--dc-usable-width) / 6.75);
        display: grid;
        align-items: center;
        grid-template-columns: auto minmax(0, 1fr);
        gap: var(--dc-space-half) var(--dc-space-2);
        padding: var(--dc-space-1) var(--dc-space-2);
        min-width: 0;
        width: min(17rem, var(--dc-usable-width) - var(--dc-toolbar-offset));
    }
    .player-hud__extra-row { display: contents; }
    .player-hud__label, .player-hud__hp-bar, .player-hud__sub-bar { margin: 0; }
    .player-hud__label { font-size: var(--dc-fs-11); color: var(--dc-text); }
}
@media (pointer: coarse) {
    .player-hud:not(.player-hud--bottom-right) {
        --player-hud-width: min(17rem, var(--dc-usable-width) - 2 * max(var(--dc-toolbar-offset), var(--dc-icon-button)) - var(--dc-space-2));
        width: var(--player-hud-width);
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
