<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    kind: 'health' | 'poise' | 'stamina' | 'guard'
    value: number
    max: number
    fillClass?: string
}>()

const {t} = useI18n()
const labels = {
    health: 'character.cur_hp', poise: 'play.hud.poise', stamina: 'play.hud.stamina', guard: 'play.hud.guard',
} as const
const ratio = computed(() => props.max > 0 ? Math.max(0, Math.min(1, props.value / props.max)) : 0)
const color = computed(() => {
    if (ratio.value <= 0.25) return 'var(--dc-danger)'
    if (props.kind === 'health') return ratio.value > 0.5 ? 'var(--dc-success)' : 'var(--dc-warning)'
    return props.kind === 'stamina' ? 'var(--dc-warning)' : 'var(--dc-info)'
})
</script>

<template>
    <div class="dc-bar" role="meter" :aria-label="t(labels[kind])"
        :aria-valuemin="0" :aria-valuemax="max" :aria-valuenow="value">
        <div class="dc-bar__fill hud-bar__fill" :class="fillClass"
            :style="{width: `${ratio * 100}%`, background: color}" />
        <slot />
    </div>
</template>

<style scoped>
.hud-bar__fill {
    transition: background var(--dc-transition);
}
</style>
