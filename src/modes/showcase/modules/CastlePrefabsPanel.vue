<script setup lang="ts">
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import type {CastlePrefabId} from '../../../entity/building_generator/types/index.ts'

export interface PrefabGalleryItem {
    readonly id: CastlePrefabId
    readonly labelKey: StringLocaleKey
    readonly category: string
    readonly minLabel: string
    readonly socketCount: number
    readonly anchorCount: number
    readonly propCount: number
}

const props = defineProps<{
    readonly items: readonly PrefabGalleryItem[]
    readonly state: {
        mode: 'gallery' | 'single'
        selectedId: CastlePrefabId
        seed: string
        sizeX: string
        sizeY: string
        sizeZ: string
        showSockets: boolean
        showAnchors: boolean
    }
    readonly onSwitchMode: (mode: 'gallery' | 'single') => void
    readonly onSelectPrefab: (id: CastlePrefabId) => void
    readonly onApplySingle: () => void
    readonly onToggleOverlays: () => void
}>()

const {t} = useI18n()
const state = props.state
</script>

<template>
    <div class="dc-panel dc-scroll sch-cp">
        <div class="sch-cp-title">{{ t('showcase.castle_prefabs.title') }}</div>
        <div class="sch-cp-sub">{{ t('showcase.castle_prefabs.subtitle') }}</div>

        <div class="sch-cp-tabs">
            <button
                type="button"
                class="sch-cp-tab"
                :class="{active: state.mode === 'gallery'}"
                @click="props.onSwitchMode('gallery')"
            >
                {{ t('showcase.castle_prefabs.gallery') }}
            </button>
            <button
                type="button"
                class="sch-cp-tab"
                :class="{active: state.mode === 'single'}"
                @click="props.onSwitchMode('single')"
            >
                {{ t('showcase.castle_prefabs.single') }}
            </button>
        </div>

        <div class="sch-cp-checks">
            <label class="dc-label">
                <input v-model="state.showSockets" type="checkbox" class="dc-check" @change="props.onToggleOverlays">
                <span>{{ t('showcase.castle_prefabs.show_sockets') }}</span>
            </label>
            <label class="dc-label">
                <input v-model="state.showAnchors" type="checkbox" class="dc-check" @change="props.onToggleOverlays">
                <span>{{ t('showcase.castle_prefabs.show_anchors') }}</span>
            </label>
        </div>

        <div v-if="state.mode === 'single'" class="sch-cp-form">
            <label class="dc-label">
                <span>{{ t('showcase.terrain.seed') }}</span>
                <input v-model="state.seed" type="number" class="dc-input sch-cp-input">
            </label>
            <label class="dc-label">
                <span>{{ t('panel.x') }}</span>
                <input v-model="state.sizeX" type="number" class="dc-input sch-cp-input">
            </label>
            <label class="dc-label">
                <span>{{ t('panel.y') }}</span>
                <input v-model="state.sizeY" type="number" class="dc-input sch-cp-input">
            </label>
            <label class="dc-label">
                <span>{{ t('panel.z') }}</span>
                <input v-model="state.sizeZ" type="number" class="dc-input sch-cp-input">
            </label>
            <button type="button" class="dc-btn dc-btn--primary sch-cp-apply" @click="props.onApplySingle">
                {{ t('showcase.terrain.regenerate') }}
            </button>
        </div>

        <div class="sch-cp-section">{{ t('showcase.castle_prefabs.list') }}</div>
        <div class="dc-list sch-cp-list">
            <button
                v-for="item in props.items"
                :key="item.id"
                type="button"
                class="dc-list-row sch-cp-row"
                :class="{'is-selected': state.selectedId === item.id}"
                @click="props.onSelectPrefab(item.id)"
            >
                <span class="sch-cp-name">{{ t(item.labelKey) }}</span>
                <span class="sch-cp-meta">{{ item.minLabel }} · S{{ item.socketCount }}/A{{ item.anchorCount }}</span>
            </button>
        </div>
    </div>
</template>

<style scoped>
.sch-cp {
    position: fixed;
    top: var(--dc-space-4);
    left: var(--dc-space-4);
    width: 310px;
    max-height: 82vh;
    overflow-y: auto;
    font-family: var(--dc-font-body);
    font-size: var(--dc-fs-13);
    padding: var(--dc-space-3);
    user-select: none;
}
.sch-cp-title {
    font-family: var(--dc-font-display);
    font-size: 15px;
    font-weight: 700;
    color: var(--dc-gold);
}
.sch-cp-sub {
    color: var(--dc-text-dim);
    font-size: 11px;
    margin: 2px 0 var(--dc-space-2);
}
.sch-cp-tabs {
    display: flex;
    gap: var(--dc-space-1);
    margin-bottom: var(--dc-space-2);
}
.sch-cp-tab {
    flex: 1;
    background: var(--dc-bg-3);
    color: var(--dc-text-dim);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    padding: var(--dc-space-1) var(--dc-space-2);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
}
.sch-cp-tab.active {
    border-color: var(--dc-orange);
    color: var(--dc-gold-bright);
}
.sch-cp-checks {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-1);
    margin-bottom: var(--dc-space-2);
}
.sch-cp-form {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-1);
    margin-bottom: var(--dc-space-2);
}
.sch-cp-input {
    width: 96px;
}
.sch-cp-apply {
    margin-top: var(--dc-space-1);
}
.sch-cp-section {
    color: var(--dc-text-mute);
    font-size: 11px;
    letter-spacing: 1px;
    margin: var(--dc-space-2) 0 var(--dc-space-1);
}
.sch-cp-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
}
.sch-cp-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    text-align: left;
    background: transparent;
    border: 1px solid transparent;
    cursor: pointer;
    font: inherit;
    color: var(--dc-text);
}
.sch-cp-name {
    font-weight: 600;
}
.sch-cp-meta {
    font-size: 11px;
    color: var(--dc-text-dim);
}
</style>
