<script setup lang="ts">
import {onBeforeUnmount, ref, watch} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../../ui/icons/Icon.vue'
import type {PlayerTouchInput} from '../control/player_touch.ts'

const {touch, heavyCharge, flying, swimming, locked} = defineProps<{
    touch: PlayerTouchInput
    heavyCharge: number
    flying: boolean
    swimming: boolean
    locked: boolean
}>()
const {t} = useI18n()
const knob = ref('')
type Hold = 'boost' | 'up' | 'down'
const held = ref<Partial<Record<Hold, number>>>({})
const syncHeld = () => {
    touch.sprint = held.value.boost !== undefined
    touch.lift = Number(held.value.up !== undefined) - Number(held.value.down !== undefined)
}
// 离水或退出飞行时按钮会卸载，不能依赖随后派发的 pointerup 清理升降。
watch([() => flying, () => swimming], () => {
    delete held.value.up
    delete held.value.down
    syncHeld()
})
let stick: number | undefined
const steer = (e: PointerEvent) => {
    if (stick !== e.pointerId) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const radius = rect.width / 2
    const x = (e.clientX - rect.left - radius) / radius
    const y = (e.clientY - rect.top - radius) / radius
    touch.move(x, y)
    const scale = radius * 0.62 / Math.max(1, Math.hypot(x, y))
    knob.value = `translate(${x * scale}px, ${y * scale}px)`
}
const press = (e: PointerEvent, action: 'stick' | Hold | 'light' | 'heavy') => {
    if (e.button !== 0 || (action === 'stick' && stick !== undefined)) return
    const host = e.currentTarget as HTMLElement
    host.setPointerCapture(e.pointerId)
    if (action === 'stick') {
        stick = e.pointerId
        steer(e)
    } else if (action === 'light' || action === 'heavy') {
        touch.start(action, e.pointerId)
    } else {
        held.value[action] ??= e.pointerId
        syncHeld()
    }
}
const release = (e: PointerEvent) => {
    if (stick === e.pointerId) {
        stick = undefined
        knob.value = ''
        touch.move(0, 0)
        return
    }
    for (const key of ['boost', 'up', 'down'] as const) {
        if (held.value[key] !== e.pointerId) continue
        delete held.value[key]
        syncHeld()
        return
    }
    touch.finish(e.pointerId, e.type !== 'pointerup')
}
const reset = () => {
    stick = undefined
    knob.value = ''
    held.value = {}
    touch.reset()
}
const events = new AbortController()
const {signal} = events
let lastWidth = window.innerWidth
let lastPortrait = window.matchMedia('(orientation: portrait)').matches
const onResize = () => {
    const width = window.innerWidth
    const portrait = window.matchMedia('(orientation: portrait)').matches
    // 手机浏览器地址栏显隐仅改变可视高度，不应中断正在进行的移动或蓄力。
    if (portrait !== lastPortrait || Math.abs(width - lastWidth) > 80) reset()
    lastWidth = width
    lastPortrait = portrait
}
window.addEventListener('blur', reset, {signal})
window.addEventListener('resize', onResize, {signal})
window.addEventListener('orientationchange', reset, {signal})
document.addEventListener('visibilitychange', reset, {signal})
onBeforeUnmount(() => {
    events.abort()
    reset()
})
</script>

<template>
    <div class="touch-pad" @pointerup="release" @pointercancel="release" @lostpointercapture="release" @contextmenu.prevent>
        <div class="touch-stick" role="group" :aria-label="t('play.touch.move')"
            @pointerdown.prevent="press($event, 'stick')" @pointermove="steer">
            <div class="play-key" :style="{transform: knob}"><Icon name="joystick" /></div>
        </div>
        <div class="touch-tools">
            <button class="play-key touch-module" type="button" :aria-label="t('input.action.cycle_attack_module')"
                @pointerdown.prevent="touch.tap('cycle_attack_module')">
                <Icon name="switch-weapon" />
            </button>
            <button class="play-key touch-lock" type="button" :aria-label="t('input.action.lock_target')"
                :aria-pressed="locked" @pointerdown.prevent="touch.tap('lock_target')">
                <Icon name="crosshair" />
            </button>
            <template v-if="flying || swimming">
                <button class="play-key touch-up" type="button" :aria-label="t('input.action.move_up')"
                    :aria-pressed="held.up !== undefined" @pointerdown.prevent="press($event, 'up')">
                    <Icon name="lift" />
                </button>
                <button class="play-key touch-down" type="button" :aria-label="t('input.action.move_down')"
                    :aria-pressed="held.down !== undefined" @pointerdown.prevent="press($event, 'down')">
                    <Icon name="lift" />
                </button>
            </template>
        </div>
        <div class="touch-actions">
            <button class="play-key touch-roll" type="button" :aria-label="t('input.action.roll')"
                @pointerdown.prevent="touch.tap('roll')">
                <Icon name="roll" />
            </button>
            <button class="play-key touch-run" type="button" :aria-label="t('input.action.boost')"
                :aria-pressed="held.boost !== undefined" @pointerdown.prevent="press($event, 'boost')">
                <Icon name="sprint" />
            </button>
            <button class="play-key touch-heavy" :class="{'is-full': heavyCharge >= 1}" :aria-label="t('input.action.attack_heavy')" type="button" @pointerdown.prevent="press($event, 'heavy')">
                <Icon name="bolt" />
                <Icon v-if="heavyCharge > 0" name="bolt" class-name="charge-fill"
                    :style="{clipPath: `inset(${(1 - heavyCharge) * 100}% 0 0) fill-box`}" />
            </button>
            <button class="play-key touch-jump" :aria-pressed="flying" :aria-label="t('input.action.jump')" type="button" @pointerdown.prevent="touch.jump()">
                <Icon :name="flying ? 'wing' : 'arrow-up'" />
            </button>
            <button type="button" class="play-key touch-light" :aria-label="t('input.action.attack_light')" @pointerdown.prevent="press($event, 'light')">
                <Icon name="attack-sword" size="lg" />
            </button>
        </div>
    </div>
</template>

<style scoped>
.touch-pad { display: none; }
@media (any-pointer: coarse) {
    .touch-pad {
        display: block;
        touch-action: none;
        user-select: none;
        -webkit-touch-callout: none;
    }
    .touch-stick {
        position: fixed;
        pointer-events: auto;
        bottom: var(--dc-edge-bottom);
        touch-action: none;
        display: grid;
        left: var(--dc-edge-left);
        width: calc(2 * var(--play-key) + var(--dc-space-2));
        aspect-ratio: 1;
        place-items: center;
        border-radius: 50%;
        background: color-mix(in srgb, var(--dc-bg-0) 42%, transparent);
        border: 1px solid var(--dc-border-strong);
    }
    .touch-stick > div, button { position: absolute; }
    .touch-stick > div { pointer-events: none; }
    .touch-tools {
        position: fixed;
        left: var(--dc-edge-left);
        bottom: var(--dc-edge-bottom);
    }
    .touch-module, .touch-lock { bottom: calc(2.32 * var(--play-key)); }
    .touch-module { left: 0; }
    .touch-lock { left: calc(1.16 * var(--play-key)); }
    .touch-up, .touch-down { left: calc(2.32 * var(--play-key)); }
    .touch-up { bottom: calc(1.16 * var(--play-key)); }
    .touch-down { bottom: 0; }
    .touch-down :deep(svg) { transform: rotate(180deg); }
    .touch-roll { right: 0; bottom: calc(1.84 * var(--play-key)); }
    .touch-actions { position: absolute; inset: 0; }
    .touch-jump { right: calc(2.04 * var(--play-key)); bottom: 0; }
    .touch-run { right: calc(2.17 * var(--play-key)); bottom: calc(1.24 * var(--play-key)); }
    .touch-heavy :deep(svg) { grid-area: 1 / 1; }
    .touch-heavy :deep(.charge-fill) { fill: var(--dc-orange-bright); stroke: none; }
    .touch-heavy.is-full :deep(.charge-fill) { fill: var(--dc-gold-bright); }
    .touch-heavy { right: calc(1.14 * var(--play-key)); bottom: calc(2.03 * var(--play-key)); }
    button.touch-light {
        width: calc(1.45 * var(--play-key));
        height: calc(1.45 * var(--play-key));
        right: calc(0.42 * var(--play-key));
        bottom: calc(0.27 * var(--play-key));
        background: color-mix(in srgb, var(--dc-red) 90%, transparent);
        border-color: var(--dc-gold);
        color: var(--dc-text);
    }
    button.touch-heavy:active { border-color: var(--dc-gold-bright); }
    button.touch-heavy.is-full { box-shadow: 0 0 var(--dc-space-3) var(--dc-orange-bright); }
    button:not(.touch-heavy):active, button[aria-pressed=true] { background: var(--dc-gold); color: var(--dc-bg-0); }
}
</style>
