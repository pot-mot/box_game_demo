<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref, type Ref} from 'vue'
import {SPAWN_MODES, type SpawnMode} from '../types/spawnMode.ts'
import type {StringLocaleKey} from '../i18n/index.ts'
import {useI18n} from '../i18n/vue.ts'
import Icon from './icons/Icon.vue'
import type {IconName} from './icons/sprite.ts'

const MODE_LABELS: Record<SpawnMode, StringLocaleKey> = {
    'box': 'spawn.box',
    'area': 'spawn.area',
    'character': 'spawn.character',
    'terrain': 'spawn.terrain',
    'building_generator': 'spawn.building',
    'interactable': 'spawn.interactable',
    'slope_block': 'spawn.slope_block',
    'diorama_generator': 'spawn.diorama_generator',
    'brawl_generator': 'spawn.brawl_generator',
}

const MODE_ICONS: Record<SpawnMode, IconName> = {
    'box': 'entity-box',
    'area': 'entity-area',
    'character': 'entity-character',
    'terrain': 'entity-terrain',
    'building_generator': 'entity-building',
    'interactable': 'entity-interactable',
    'slope_block': 'entity-slope',
    'diorama_generator': 'entity-diorama',
    'brawl_generator': 'attack-sword',
}

const props = defineProps<{
    readonly currentMode: Ref<SpawnMode>
    readonly onSelectMode: (mode: SpawnMode) => void
}>()

const {t} = useI18n()

const open = ref(false)
const containerRef = ref<HTMLDivElement | null>(null)

const close = (): void => {
    open.value = false
}

const toggle = (): void => {
    open.value = !open.value
}

const selectMode = (mode: SpawnMode): void => {
    props.onSelectMode(mode)
    close()
}

const handleDocumentClick = (e: MouseEvent): void => {
    const target = e.target as Node
    if (open.value && !(containerRef.value?.contains(target) ?? false)) {
        close()
    }
}

onMounted(() => {
    document.addEventListener('click', handleDocumentClick)
})

onBeforeUnmount(() => {
    document.removeEventListener('click', handleDocumentClick)
})
</script>

<template>
    <div
        id="spawn-mode-panel"
        ref="containerRef"
        class="dc-dropdown spawn-mode-panel"
    >
        <div
            class="dc-dropdown__header"
            :class="{'is-open': open}"
            @click.stop="toggle"
        >
            <Icon :name="MODE_ICONS[props.currentMode.value]" size="sm" class-name="dc-dropdown__icon" />
            <span>{{ t(MODE_LABELS[props.currentMode.value]) }}</span>
            <Icon name="chevron-down" size="sm" class-name="dc-dropdown__chevron" />
        </div>
        <div
            v-show="open"
            class="dc-dropdown__menu"
        >
            <div
                v-for="mode in SPAWN_MODES"
                :key="mode"
                class="dc-dropdown__item"
                :class="{'is-active': props.currentMode.value === mode}"
                @click.stop="selectMode(mode)"
            >
                <Icon :name="MODE_ICONS[mode]" size="sm" class-name="dc-dropdown__icon" />
                <span>{{ t(MODE_LABELS[mode]) }}</span>
            </div>
        </div>
    </div>
</template>

<style scoped>
.spawn-mode-panel {
    position: fixed;
    bottom: var(--dc-edge-bottom);
    left: var(--dc-edge-left);
    min-width: 12.5rem;
    max-width: calc(var(--dc-usable-width) - var(--dc-toolbar-offset));
    user-select: none;
    z-index: 110;
}

.dc-dropdown {
    font-family: var(--dc-font-body);
    font-size: var(--dc-fs-13);
}

.dc-dropdown__header {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    padding: var(--dc-space-2) var(--dc-space-4);
    background: var(--dc-bg-2);
    color: var(--dc-text);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    cursor: pointer;
    transition: border-color var(--dc-transition), background var(--dc-transition);
}

.dc-dropdown__header:hover {
    border-color: var(--dc-border-strong);
}

.dc-dropdown__header.is-open {
    border-radius: 0 0 var(--dc-radius) var(--dc-radius);
}

.dc-dropdown__icon {
    flex: none;
    color: var(--dc-text-dim);
}

.dc-dropdown__chevron {
    margin-left: auto;
    flex: none;
    transform: rotate(180deg);
    transition: transform var(--dc-transition);
}

.dc-dropdown__header.is-open .dc-dropdown__chevron {
    transform: rotate(0deg);
}

.dc-dropdown__menu {
    position: absolute;
    bottom: 100%;
    left: 0;
    right: 0;
    background: var(--dc-bg-1);
    border: 1px solid var(--dc-border);
    border-bottom: none;
    border-radius: var(--dc-radius) var(--dc-radius) 0 0;
    max-height: calc(var(--dc-usable-height) - 2 * var(--dc-toolbar-offset));
    overflow-y: auto;
    scrollbar-gutter: stable;
}

.dc-dropdown__item {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
    padding: var(--dc-space-tight) var(--dc-space-4);
    color: var(--dc-text-dim);
    cursor: pointer;
    transition: background var(--dc-transition), color var(--dc-transition);
}

.dc-dropdown__item:hover {
    background: var(--dc-bg-3);
    color: var(--dc-text);
}

.dc-dropdown__item.is-active {
    color: var(--dc-gold);
    background: var(--dc-bg-3);
    font-weight: 700;
}

.dc-dropdown__item.is-active .dc-dropdown__icon {
    color: var(--dc-gold);
}

@media (max-width: 51.25em), (pointer: coarse) {
    .spawn-mode-panel {
        bottom: calc(var(--dc-edge-bottom) + var(--dc-toolbar-offset));
    }
}

@media (max-width: 68.75em), (max-height: 33.75em) {
    .dc-dropdown__header, .dc-dropdown__item {
        display: flex;
        align-items: center;
        min-height: var(--dc-control-height);
        white-space: nowrap;
    }
    .dc-dropdown__header span { overflow: hidden; text-overflow: ellipsis; }
    .dc-dropdown__menu { overflow: auto; }
}
@media (pointer: coarse) {
    .spawn-mode-panel {
        min-width: 0;
        width: min(15rem, var(--dc-usable-width) - 4 * var(--dc-toolbar-offset));
    }
    .dc-dropdown__header { min-height: var(--dc-control-height); padding-inline: var(--dc-space-2); }
    .dc-dropdown__header span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .dc-dropdown__menu { min-width: min(15rem, var(--dc-usable-width)); }
}
</style>
