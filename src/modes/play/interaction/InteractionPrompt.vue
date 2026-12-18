<script setup lang="ts">
import type {Ref} from 'vue'

const props = defineProps<{
    readonly text: Ref<string | undefined>
}>()
</script>

<template>
    <div
        v-show="props.text.value !== undefined"
        class="dc-panel interaction-prompt"
    >
        {{ props.text.value ?? '' }}
    </div>
</template>

<style scoped>
.interaction-prompt {
    position: fixed;
    left: 50%;
    bottom: 18%;
    transform: translateX(-50%);
    padding: 6px 14px;
    font-size: var(--dc-fs-14);
    pointer-events: none;
    user-select: none;
    white-space: nowrap;
    z-index: 40;
}
</style>
