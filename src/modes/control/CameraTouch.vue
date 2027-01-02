<script setup lang="ts">
import {onBeforeUnmount, ref, watch, type Ref} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../../ui/icons/Icon.vue'
import type {FreeFlightTouchInput} from './free_flight.ts'

const props = defineProps<{
    readonly touch: FreeFlightTouchInput
    readonly visible: Ref<boolean>
}>()

const {t} = useI18n()
const knob = ref('')
type Hold = 'boost' | 'up' | 'down'
const held = ref<Partial<Record<Hold, number>>>({})
const syncHeld = () => {
    props.touch.boost = held.value.boost !== undefined
    props.touch.lift = Number(held.value.up !== undefined) - Number(held.value.down !== undefined)
}

let stick: number | undefined
const steer = (e: PointerEvent) => {
    if (stick !== e.pointerId) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const radius = rect.width / 2
    if (radius <= 0) return
    const x = (e.clientX - rect.left - radius) / radius
    const y = (e.clientY - rect.top - radius) / radius
    props.touch.move(x, y)
    const scale = radius * 0.62 / Math.max(1, Math.hypot(x, y))
    knob.value = `translate(${x * scale}px, ${y * scale}px)`
}
const press = (e: PointerEvent, action: 'stick' | Hold) => {
    if (e.button !== 0 || (action === 'stick' && stick !== undefined)) return
    const host = e.currentTarget as HTMLElement
    host.setPointerCapture(e.pointerId)
    if (action === 'stick') {
        stick = e.pointerId
        steer(e)
    } else {
        held.value[action] ??= e.pointerId
        syncHeld()
    }
}
const release = (e: PointerEvent) => {
    if (stick === e.pointerId) {
        stick = undefined
        knob.value = ''
        props.touch.move(0, 0)
        return
    }
    for (const key of ['boost', 'up', 'down'] as const) {
        if (held.value[key] !== e.pointerId) continue
        delete held.value[key]
        syncHeld()
        return
    }
}
const reset = () => {
    stick = undefined
    knob.value = ''
    held.value = {}
    props.touch.reset()
}

// 聚焦、跟随、禁用或切回玩家控制时立即清空触控状态，避免残留飞行。
watch(() => props.visible.value, (visible) => {
    if (!visible) reset()
})

const events = new AbortController()
const {signal} = events
let lastWidth = window.innerWidth
let lastPortrait = window.matchMedia('(orientation: portrait)').matches
const onResize = () => {
    const width = window.innerWidth
    const portrait = window.matchMedia('(orientation: portrait)').matches
    // 手机浏览器地址栏显隐仅改变可视高度，不应中断正在进行的飞行操作。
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
    <div
        v-show="props.visible.value"
        class="camera-touch"
        @pointerup="release"
        @pointercancel="release"
        @lostpointercapture="release"
        @contextmenu.prevent
    >
        <div
            class="camera-touch__stick"
            role="group"
            :aria-label="t('play.touch.move')"
            @pointerdown.prevent="press($event, 'stick')"
            @pointermove="steer"
        >
            <div class="camera-touch__key" :style="{transform: knob}">
                <Icon name="joystick" />
            </div>
        </div>
        <div class="camera-touch__actions">
            <button
                class="camera-touch__key camera-touch__up"
                type="button"
                :aria-label="t('input.action.move_up')"
                :aria-pressed="held.up !== undefined"
                @pointerdown.prevent="press($event, 'up')"
            >
                <Icon name="lift" />
            </button>
            <button
                class="camera-touch__key camera-touch__down"
                type="button"
                :aria-label="t('input.action.move_down')"
                :aria-pressed="held.down !== undefined"
                @pointerdown.prevent="press($event, 'down')"
            >
                <Icon name="lift" />
            </button>
            <button
                class="camera-touch__key camera-touch__boost"
                type="button"
                :aria-label="t('input.action.boost')"
                :aria-pressed="held.boost !== undefined"
                @pointerdown.prevent="press($event, 'boost')"
            >
                <Icon name="sprint" />
            </button>
        </div>
    </div>
</template>

<style scoped>
.camera-touch { display: none; }
@media (pointer: coarse) {
    .camera-touch {
        --cam-key: max(44px, min(clamp(2.85rem, 11vmin, 3.75rem), var(--dc-usable-width) / 7.5));
        --cam-left: var(--dc-edge-left);
        --cam-right: var(--dc-edge-right);
        --cam-bottom: var(--dc-edge-bottom);
        display: block;
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 90;
        touch-action: none;
        user-select: none;
        -webkit-touch-callout: none;
    }
    .camera-touch__key {
        pointer-events: auto;
        touch-action: none;
        display: grid;
        place-items: center;
        width: var(--cam-key);
        height: var(--cam-key);
        border: 1px solid var(--dc-border-strong);
        background: color-mix(in srgb, var(--dc-bg-1) 86%, transparent);
        color: var(--dc-gold-bright);
        border-radius: 50%;
        padding: 0;
        box-shadow: var(--dc-inset);
    }
    .camera-touch__key :deep(.dc-icon) {
        width: 56%;
        height: 56%;
    }
    .camera-touch__stick {
        position: fixed;
        left: var(--cam-left);
        bottom: var(--cam-bottom);
        pointer-events: auto;
        touch-action: none;
        display: grid;
        place-items: center;
        width: calc(2 * var(--cam-key) + var(--dc-space-2));
        aspect-ratio: 1;
        border-radius: 50%;
        background: color-mix(in srgb, var(--dc-bg-0) 42%, transparent);
        border: 1px solid var(--dc-border-strong);
    }
    .camera-touch__stick > .camera-touch__key {
        pointer-events: none;
    }
    .camera-touch__actions {
        position: fixed;
        right: var(--cam-right);
        bottom: var(--cam-bottom);
        display: grid;
        grid-template-columns: repeat(2, var(--cam-key));
        grid-template-rows: repeat(2, var(--cam-key));
        gap: var(--dc-space-2);
        align-items: center;
        justify-items: center;
    }
    .camera-touch__up { grid-area: 1 / 2; }
    .camera-touch__down { grid-area: 2 / 2; }
    .camera-touch__boost { grid-area: 2 / 1; }
    .camera-touch__down :deep(svg) { transform: rotate(180deg); }
    button.camera-touch__key:active,
    button.camera-touch__key[aria-pressed="true"] {
        background: var(--dc-gold);
        color: var(--dc-bg-0);
    }
}
</style>

<style>
@media (pointer: coarse) {
    /* 编辑模式：抬高到两行底栏之上，打开列表或属性抽屉时让位隐藏。 */
    body:has(.edit-touch) .camera-touch {
        --cam-bottom: calc(var(--dc-edge-bottom) + var(--dc-toolbar-offset) + var(--dc-control-height) + var(--dc-space-4));
    }
    body:has(.edit-touch:not([data-panel="none"])) .camera-touch {
        display: none;
    }

    /* 展示模式-目录：竖屏避开底部面板，横屏避开右侧面板。 */
    @media (max-width: 47.5em) {
        body:has(.sch-cat) .camera-touch {
            --cam-bottom: calc(var(--dc-edge-bottom) + 44dvh + var(--dc-space-2));
        }
    }
    @media (min-width: 47.501em) {
        body:has(.sch-cat) .camera-touch {
            --cam-right: calc(var(--dc-edge-right) + min(30rem, 43vw) + var(--dc-space-2));
        }
    }

    /* 展示模式-地形/建筑：横屏避开左侧控制面板。 */
    @media (orientation: landscape) {
        body:has(.sch-ter) .camera-touch {
            --cam-left: calc(var(--dc-edge-left) + min(19.375rem, 44vw, var(--dc-usable-width)) + var(--dc-space-2));
        }
    }
}
</style>
