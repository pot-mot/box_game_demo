<script setup lang="ts">
import {computed, type Ref, type ShallowRef} from 'vue'
import type {PlayerHUDData} from './player_hud.ts'
import {useI18n} from '../../i18n/vue.ts'

/** HUD 计时条填充色令牌（与主题色一致） */
const FILL_SUCCESS = 'var(--dc-success)'
const FILL_WARNING = 'var(--dc-warning)'
const FILL_DANGER = 'var(--dc-danger)'
const FILL_ORANGE = 'var(--dc-orange-bright)'
const FILL_INFO = 'var(--dc-info)'

const props = defineProps<{
    readonly bottomRight?: boolean
    readonly visible: Ref<boolean>
    readonly data: ShallowRef<PlayerHUDData>
}>()

const {t} = useI18n()

const hpPct = computed(() => {
    const d = props.data.value
    return d.maxHealth > 0 ? Math.max(0, Math.min(1, d.health / d.maxHealth)) : 0
})

const hpColor = computed(() => {
    if (hpPct.value > 0.5) return FILL_SUCCESS
    if (hpPct.value > 0.25) return FILL_WARNING
    return FILL_DANGER
})

const poisePct = computed(() => {
    const d = props.data.value
    return d.poiseMax > 0 ? Math.max(0, Math.min(1, d.poise / d.poiseMax)) : 0
})

const staminaPct = computed(() => {
    const d = props.data.value
    return d.staminaMax > 0 ? Math.max(0, Math.min(1, d.stamina / d.staminaMax)) : 0
})

const guardPct = computed(() => {
    const d = props.data.value
    return d.guardMax > 0 ? Math.max(0, Math.min(1, d.guard / d.guardMax)) : 0
})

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
        <div class="dc-bar player-hud__hp-bar">
            <div
                class="dc-bar__fill player-hud__fill-smooth"
                :style="{width: `${hpPct * 100}%`, background: hpColor}"
            />
        </div>
        <div class="player-hud__hp-text">
            {{ `${props.data.value.health} / ${props.data.value.maxHealth}` }}
        </div>

        <div class="dc-hint player-hud__label">
            {{ t('play.hud.poise') }}
        </div>
        <div class="dc-bar player-hud__sub-bar">
            <div
                class="dc-bar__fill player-hud__fill-smooth"
                :style="{width: `${poisePct * 100}%`, background: poisePct > 0.25 ? FILL_INFO : FILL_DANGER}"
            />
        </div>

        <div class="dc-hint player-hud__label">
            {{ t('play.hud.stamina') }}
        </div>
        <div class="dc-bar player-hud__sub-bar">
            <div
                class="dc-bar__fill player-hud__fill-smooth"
                :style="{width: `${staminaPct * 100}%`, background: staminaPct > 0.25 ? FILL_WARNING : FILL_DANGER}"
            />
        </div>

        <div v-show="props.data.value.guardMax > 0" class="player-hud__extra-row">
            <div class="dc-hint player-hud__label">
                {{ t('play.hud.guard') }}
            </div>
            <div class="dc-bar player-hud__bar-compact">
                <div
                    class="dc-bar__fill player-hud__fill-smooth"
                    :style="{width: `${guardPct * 100}%`, background: guardPct > 0.25 ? FILL_INFO : FILL_DANGER}"
                />
            </div>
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
    </div>
</template>

<style scoped>
.player-hud {
    position: fixed;
    top: var(--dc-space-4);
    left: var(--dc-space-4);
    padding: 10px 14px;
    min-width: 240px;
    pointer-events: none;
    z-index: 100;
}

.player-hud--bottom-right {
    inset: auto var(--dc-space-4) var(--dc-space-4) auto;
    z-index: 40;
}

.player-hud__label {
    margin-bottom: 2px;
}

.player-hud__hp-bar {
    height: 8px;
    margin: var(--dc-space-1) 0;
}

.player-hud__hp-text {
    text-align: right;
    font-size: var(--dc-fs-12);
    margin-bottom: 6px;
}

.player-hud__sub-bar {
    height: 6px;
    margin-bottom: 6px;
}

.player-hud__extra-row {
    margin-bottom: 6px;
}

.player-hud__bar-compact {
    height: 6px;
}

.player-hud__fill-smooth {
    height: 100%;
    transition: background var(--dc-transition);
}

.player-hud__fill-instant {
    height: 100%;
    transition: none;
}
</style>
