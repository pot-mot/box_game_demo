<script setup lang="ts">
import type {Ref} from 'vue'
import type {CharacterBar} from './health_bar.ts'
import HudBar from './HudBar.vue'

defineProps<{
    bars: Ref<CharacterBar[]>
    count: Ref<number>
}>()
</script>

<template>
    <div class="character-bars">
        <div v-for="(bar, index) in bars.value" :key="index" v-show="index < count.value"
            class="character-bars__actor" :data-character-id="index < count.value ? bar.id : undefined"
            :style="{transform: `translate3d(${bar.x}px, ${bar.y}px, 0) translate(-50%, -100%)`}">
            <HudBar kind="health" class="character-bars__hp" :value="bar.health" :max="bar.maxHealth">
                <span class="character-bars__value dc-mono">{{ bar.health }} / {{ bar.maxHealth }}</span>
            </HudBar>
            <HudBar kind="poise" :value="bar.poise" :max="bar.poiseMax" />
            <HudBar kind="stamina" :value="bar.stamina" :max="bar.staminaMax" />
            <HudBar v-show="bar.guardMax > 0" kind="guard" :value="bar.guard" :max="bar.guardMax" />
        </div>
    </div>
</template>

<style scoped>
.character-bars {
    position: fixed;
    inset: 0;
    overflow: hidden;
    z-index: 30;
    pointer-events: none;
    user-select: none;
}

.character-bars__actor {
    position: absolute;
    top: calc(-1 * var(--dc-space-2));
    left: 0;
    width: 8rem;
    background: var(--dc-overlay);
    border-radius: var(--dc-radius-sm);
    box-shadow: var(--dc-shadow-soft);
}

.character-bars__hp {
    position: relative;
    height: var(--dc-space-4);
}

.character-bars__value {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--dc-text);
    font-size: var(--dc-fs-11);
    line-height: 1;
    text-shadow: 0 0.0625rem 0.125rem var(--dc-bg-0);
}
</style>
