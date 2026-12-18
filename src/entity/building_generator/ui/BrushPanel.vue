<script setup lang="ts">
import {computed, ref, watch, type Ref} from 'vue'
import {SURFACE_MATERIAL_IDS} from '../../../render/materials/index.ts'
import {BUILDING_PROP_KINDS} from '../props/kinds.ts'
import {BUILDING_RECIPE_IDS} from '../generators/structures.ts'
import {DEFAULT_BUILDING_CONFIG} from '../validation.ts'
import {MATERIAL_LABELS, PROP_LABELS, findIn, recipeLabel} from './labels.ts'
import type {BuildingBrush, BuildingBrushTool} from '../edit/brush.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'

const BRUSH_TOOLS = ['place', 'erase', 'prop', 'fill', 'replace', 'stamp'] as const

const TOOL_LABELS: Record<BuildingBrushTool, StringLocaleKey> = {
    place: 'entity.brush.place',
    erase: 'entity.brush.erase',
    prop: 'entity.brush.prop',
    fill: 'entity.brush.fill',
    replace: 'entity.brush.replace',
    stamp: 'entity.brush.stamp',
}

const props = defineProps<{
    readonly brush: BuildingBrush
    readonly visible: Ref<boolean>
    readonly enabled: Ref<boolean>
    readonly onEnableChange: (checked: boolean) => void
}>()

const {t} = useI18n()

const tool = ref<BuildingBrushTool>(props.brush.getTool())
const material = ref(props.brush.getMaterial())
const propKind = ref(props.brush.getPropKind())
const stampRecipe = ref(props.brush.getStampConfig().recipe)
const stampSeed = ref(String(DEFAULT_BUILDING_CONFIG.seed))
const stampSizeX = ref(String(DEFAULT_BUILDING_CONFIG.sizeX))
const stampSizeY = ref(String(DEFAULT_BUILDING_CONFIG.sizeY))
const stampSizeZ = ref(String(DEFAULT_BUILDING_CONFIG.sizeZ))

const showMaterial = computed(() => tool.value !== 'erase' && tool.value !== 'stamp')
const showProp = computed(() => tool.value === 'prop')
const showStamp = computed(() => tool.value === 'stamp')

const syncStampConfig = (): void => {
    props.brush.setStampConfig({
        recipe: stampRecipe.value,
        seed: Math.trunc(parseFloat(stampSeed.value) || 0),
        sizeX: Math.trunc(parseFloat(stampSizeX.value) || 1),
        sizeY: Math.trunc(parseFloat(stampSizeY.value) || 1),
        sizeZ: Math.trunc(parseFloat(stampSizeZ.value) || 1),
    })
}

const onToolChange = (e: Event): void => {
    const matched = findIn(BRUSH_TOOLS, (e.target as HTMLSelectElement).value)
    if (matched !== undefined) {
        tool.value = matched
        props.brush.setTool(matched)
    }
}

const onMaterialChange = (e: Event): void => {
    const matched = findIn(SURFACE_MATERIAL_IDS, (e.target as HTMLSelectElement).value)
    if (matched !== undefined) {
        material.value = matched
        props.brush.setMaterial(matched)
    }
}

const onPropChange = (e: Event): void => {
    const matched = findIn(BUILDING_PROP_KINDS, (e.target as HTMLSelectElement).value)
    if (matched !== undefined) {
        propKind.value = matched
        props.brush.setPropKind(matched)
    }
}

const onRecipeChange = (e: Event): void => {
    stampRecipe.value = (e.target as HTMLSelectElement).value
    syncStampConfig()
}

const enableCheckboxRef = ref<HTMLInputElement | null>(null)

watch(props.enabled, (val) => {
    if (enableCheckboxRef.value !== null) enableCheckboxRef.value.checked = val
}, {flush: 'sync'})

const onEnableInput = (e: Event): void => {
    props.onEnableChange((e.target as HTMLInputElement).checked)
}
</script>

<template>
    <div
        v-show="props.visible.value"
        id="building-brush-panel"
        class="dc-panel brush-panel"
    >
        <div class="dc-panel__title">
            {{ t('entity.brush_title') }}
        </div>
        <label class="dc-label">
            <span>{{ t('entity.brush_tool') }}</span>
            {{ ' ' }}
            <select id="brush-tool" class="dc-select" :value="tool" @change="onToolChange">
                <option v-for="item in BRUSH_TOOLS" :key="item" :value="item">
                    {{ t(TOOL_LABELS[item]) }}
                </option>
            </select>
        </label>
        <label v-show="showMaterial" class="dc-label">
            <span>{{ t('entity.brush_material') }}</span>
            {{ ' ' }}
            <select id="brush-material" class="dc-select" :value="material" @change="onMaterialChange">
                <option v-for="id in SURFACE_MATERIAL_IDS" :key="id" :value="id">
                    {{ t(MATERIAL_LABELS[id]) }}
                </option>
            </select>
        </label>
        <label v-show="showProp" class="dc-label">
            <span>{{ t('entity.brush_prop') }}</span>
            {{ ' ' }}
            <select id="brush-prop" class="dc-select" :value="propKind" @change="onPropChange">
                <option v-for="kind in BUILDING_PROP_KINDS" :key="kind" :value="kind">
                    {{ t(PROP_LABELS[kind]) }}
                </option>
            </select>
        </label>
        <div v-show="showStamp" class="brush-panel__stamp">
            <label class="dc-label">
                <span>{{ t('panel.recipe') }}</span>
                {{ ' ' }}
                <select id="brush-stamp-recipe" class="dc-select" :value="stampRecipe" @change="onRecipeChange">
                    <option v-for="id in BUILDING_RECIPE_IDS" :key="id" :value="id">
                        {{ recipeLabel(id) }}
                    </option>
                </select>
            </label>
            <div class="dc-field">
                <label class="dc-field__label">{{ t('panel.seed') }}</label>
                <input
                    v-model="stampSeed"
                    type="number"
                    step="1"
                    class="dc-input dc-field__control"
                    @change="syncStampConfig"
                >
            </div>
            <div class="dc-field">
                <label class="dc-field__label">{{ t('panel.x') }}</label>
                <input
                    v-model="stampSizeX"
                    type="number"
                    min="1"
                    max="64"
                    step="1"
                    class="dc-input dc-field__control"
                    @change="syncStampConfig"
                >
            </div>
            <div class="dc-field">
                <label class="dc-field__label">{{ t('panel.y') }}</label>
                <input
                    v-model="stampSizeY"
                    type="number"
                    min="1"
                    max="64"
                    step="1"
                    class="dc-input dc-field__control"
                    @change="syncStampConfig"
                >
            </div>
            <div class="dc-field">
                <label class="dc-field__label">{{ t('panel.z') }}</label>
                <input
                    v-model="stampSizeZ"
                    type="number"
                    min="1"
                    max="64"
                    step="1"
                    class="dc-input dc-field__control"
                    @change="syncStampConfig"
                >
            </div>
        </div>
        <label class="dc-label brush-panel__enable">
            <input
                id="brush-enable"
                ref="enableCheckboxRef"
                type="checkbox"
                class="dc-check"
                :checked="props.enabled.value"
                @change="onEnableInput"
            >
            <span>{{ t('entity.brush_enable') }}</span>
        </label>
    </div>
</template>

<style scoped>
.brush-panel {
    position: fixed;
    bottom: var(--dc-space-6);
    left: var(--dc-space-4);
    padding: 10px 14px;
    min-width: 200px;
    user-select: none;
}

.brush-panel__stamp {
    margin-top: var(--dc-space-1);
}

.brush-panel__enable {
    display: block;
    margin-top: 6px;
}
</style>
