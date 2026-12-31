<script setup lang="ts">
import {ref, watchPostEffect, type Ref} from 'vue'
import {useI18n} from '../../../i18n/vue.ts'

const props = defineProps<{
    readonly onTap: (key: string) => void
    readonly rows: Ref<readonly {key: string; text: string}[]>
    readonly active: Ref<string | undefined>
    readonly hint: Ref<string>
    readonly actionKey: Ref<string>
}>()
const {t} = useI18n()
const list = ref<HTMLElement>()
watchPostEffect(() => {
    if (props.rows.value.length) list.value?.querySelector('.is-active')?.scrollIntoView?.({block: 'nearest'})
})
</script>

<template>
    <div v-show="props.rows.value.length" class="dc-panel interaction-prompt">
        <div ref="list" class="dc-scroll interaction-prompt__list" role="listbox">
            <div v-for="row in props.rows.value" :key="row.key" role="option" @click="props.onTap(row.key)"
                :aria-selected="row.key === props.active.value" :class="{'is-active': row.key === props.active.value}">
                <span class="prompt-touch">{{ row.text }}</span>
                <span class="prompt-key">{{ row.key === props.active.value ? t({key: 'play.prompt.interact', args: [row.text, props.actionKey.value]}) : row.text }}</span>
            </div>
        </div>
        <div v-if="props.hint.value" class="dc-dim">{{ props.hint.value }}</div>
    </div>
</template>

<style scoped>
.interaction-prompt__list {
    max-height: 35vh;
}

.interaction-prompt__list > div {
    padding: var(--dc-space-1) var(--dc-space-2);
}

.is-active {
    background: var(--dc-bg-3);
    color: var(--dc-gold-bright);
    font-weight: 700;
}

.interaction-prompt {
    position: fixed;
    left: 50%;
    bottom: 18%;
    transform: translateX(-50%);
    padding: var(--dc-space-2) var(--dc-space-3);
    font-size: var(--dc-fs-14);
    pointer-events: none;
    user-select: none;
    max-width: 90vw;
    overflow-wrap: anywhere;
    z-index: 40;
}

.prompt-touch { display: none; }
@media (any-pointer: coarse) {
    .prompt-touch { display: block; }
    .interaction-prompt .dc-dim, .prompt-key { display: none; }
    .interaction-prompt {
        bottom: calc(var(--dc-edge-bottom) + clamp(7.5rem, 28vmin, 10rem));
        max-width: min(17rem, 46vw);
        padding: var(--dc-space-1);
        pointer-events: auto;
        font-size: var(--dc-fs-12);
    }
    .interaction-prompt__list { max-height: min(22dvh, 9rem); }
    .interaction-prompt__list > div {
        display: grid;
        align-items: center;
        min-height: var(--dc-control-height);
    }
}
</style>
