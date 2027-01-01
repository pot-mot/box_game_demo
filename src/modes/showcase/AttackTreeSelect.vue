<script setup lang="ts">
import {useEscapeClose} from '../../ui/components/use_escape_close.ts'
import {ref, watch} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import {segmentDisplayName} from '../../character/weapon/attack_chain.ts'
import type {previewChains} from './preview_track.ts'

const props = defineProps<{
    chains: ReturnType<typeof previewChains>
    index: number
    segment: string
}>()
const emit = defineEmits<{choose: [index: number, segment: string]}>()
const {t} = useI18n()
const open = ref(false)
const branch = ref(props.index)
const trigger = ref<HTMLButtonElement>()
const root = ref<HTMLElement>()
watch(open, value => { if (value) branch.value = props.index })
const label = (i: number, id: string) => {
    const c = props.chains[i]
    const s = c.all.find(entry => entry.id === id)
    if (s) return segmentDisplayName(s)
    return t(c.key === 'heavy' ? 'showcase.preview.heavyCombo' : c.key === 'light' ? 'showcase.preview.lightCombo' : 'showcase.preview.combo')
}
const close = () => {
    open.value = false
    trigger.value?.focus()
}
const choose = (i: number, id: string) => {
    close()
    if (props.index !== i || props.segment !== id) emit('choose', i, id)
}
const handleNavigationKey = (event: KeyboardEvent) => {
    if (event.code === 'Space' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.stopPropagation()
        return
    }
}
useEscapeClose(() => open.value, close)
const blur = (event: FocusEvent) => {
    if (!root.value?.contains(event.relatedTarget as Node | null)) open.value = false
}
</script>

<template>
    <div ref="root" class="attack-tree" @focusout="blur" @keydown="handleNavigationKey">
        <button ref="trigger" class="trigger" :aria-expanded="open" :aria-label="t('showcase.preview.segment')"
            @click="open = !open" @keydown.down.prevent="open = true">
            {{ t(`showcase.preview.${chains[index].key}`) }} <span>›</span> {{ label(index, segment) }}　▾
        </button>
        <div v-if="open" class="tree-menu">
            <div v-for="(chain,i) in chains" :key="chain.key">
                <button class="branch" :aria-expanded="branch === i" @click="branch = branch === i ? -1 : i">
                    {{ branch === i ? '▾' : '▸' }}　{{ t(`showcase.preview.${chain.key}`) }}
                </button>
                <div v-if="branch === i" class="leaves">
                    <button v-if="chain.combo.length > 1" :aria-pressed="index === i && !segment" @click="choose(i, '')">{{ label(i, '') }}</button>
                    <button v-for="s in chain.all" :key="s.id" :aria-pressed="index === i && segment === s.id"
                        @click="choose(i, s.id)">{{ segmentDisplayName(s) }}</button>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.attack-tree { position: relative; }
button { text-align: left; font: inherit; color: inherit; border: 0; padding: calc(var(--dc-space-1) * 1.75) var(--dc-space-compact); background: transparent; cursor: pointer; width: 100%; }
.trigger, .tree-menu { background: var(--dc-bg-2); border: 1px solid var(--dc-border-strong); border-radius: var(--dc-radius); }
.trigger span { color: var(--dc-text-dim); padding: 0 calc(var(--dc-space-1) * 1.25); }
.tree-menu { position: absolute; inset: calc(100% + 0.25rem) auto auto 0; z-index: 3; width: max-content; min-width: max(100%, 12.5rem); max-height: 45vh; overflow: auto; padding: calc(var(--dc-space-1) * 1.25); box-shadow: 0 0.5rem 1.375rem #0009; }
.branch { font-weight: 600; }
.leaves { margin-left: var(--dc-space-4); border-left: 1px solid var(--dc-border-strong); padding-left: calc(var(--dc-space-1) * 1.25); display: grid; }
button:hover, button[aria-pressed=true], .trigger[aria-expanded=true] { color: var(--dc-gold); background: var(--dc-bg-3); }
</style>
