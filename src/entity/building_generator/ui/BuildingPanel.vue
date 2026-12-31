<script setup lang="ts">
import {computed, onMounted, ref, watch, type Ref} from 'vue'
import type {BuildingGeneratorContext} from '../types'
import {SURFACE_MATERIAL_IDS, type SurfaceMaterialId} from '../../../render/materials/index.ts'
import {BUILDING_RECIPE_IDS} from '../generators/structures.ts'
import {DEFAULT_BUILDING_CONFIG} from '../validation.ts'
import {MATERIAL_LABELS, PROP_LABELS, findIn, recipeLabel} from './labels.ts'
import {useI18n} from '../../../i18n/vue.ts'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'
import Section from '../../../ui/components/Section.vue'
import NumberField from '../../../ui/components/NumberField.vue'
import ActionRow from '../../../ui/components/ActionRow.vue'
import Icon from '../../../ui/icons/Icon.vue'

const YAW_QUARTERS = [0, 1, 2, 3] as const

const props = defineProps<{
    readonly ctx: Omit<BuildingGeneratorContext, 'panel'>
    readonly refreshTick: Ref<number>
}>()

const {locale, t} = useI18n()

const rootRef = ref<HTMLElement | null>(null)
const recipe = ref<string>(DEFAULT_BUILDING_CONFIG.recipe)
const seed = ref(String(DEFAULT_BUILDING_CONFIG.seed))
const sizeX = ref(String(DEFAULT_BUILDING_CONFIG.sizeX))
const sizeY = ref(String(DEFAULT_BUILDING_CONFIG.sizeY))
const sizeZ = ref(String(DEFAULT_BUILDING_CONFIG.sizeZ))
const posX = ref('0')
const posY = ref('0')
const posZ = ref('0')
const replaceFrom = ref<SurfaceMaterialId>('brick')
const replaceTo = ref<SurfaceMaterialId>('wood')

const propsList = computed(() => {
    void props.refreshTick.value
    void locale.value
    const sel = props.ctx.getSelected()
    if (sel === undefined) return []
    return sel.props.map((prop, index) => ({
        worldId: sel.id,
        index,
        label: `#${index} ${t(PROP_LABELS[prop.kind])} (${prop.position[0].toFixed(1)},${prop.position[1].toFixed(1)},${prop.position[2].toFixed(1)})`,
        material: prop.material,
        yawQuarter: String(prop.yawQuarter),
    }))
})

const refreshValues = (): void => {
    if (rootRef.value?.contains(document.activeElement) === true) return
    const sel = props.ctx.getSelected()
    if (sel === undefined) return
    recipe.value = sel.config.recipe
    seed.value = String(sel.config.seed)
    sizeX.value = String(sel.config.sizeX)
    sizeY.value = String(sel.config.sizeY)
    sizeZ.value = String(sel.config.sizeZ)
    posX.value = sel.group.position.x.toFixed(2)
    posY.value = sel.group.position.y.toFixed(2)
    posZ.value = sel.group.position.z.toFixed(2)
}

onMounted(refreshValues)
watch(props.refreshTick, refreshValues)

const handleApply = (): void => {
    const sel = props.ctx.getSelected()
    if (sel === undefined) return
    props.ctx.setTransform(
        sel.id,
        {x: parseFloat(posX.value) || 0, y: parseFloat(posY.value) || 0, z: parseFloat(posZ.value) || 0},
        {x: 0, y: sel.yawQuarter * 90, z: 0},
    )
    const config = {
        recipe: recipe.value,
        seed: Math.trunc(parseFloat(seed.value) || 0),
        sizeX: Math.trunc(parseFloat(sizeX.value) || 1),
        sizeY: Math.trunc(parseFloat(sizeY.value) || 1),
        sizeZ: Math.trunc(parseFloat(sizeZ.value) || 1),
    }
    const previous = sel.config
    const changed = config.recipe !== previous.recipe
        || config.seed !== previous.seed
        || config.sizeX !== previous.sizeX
        || config.sizeY !== previous.sizeY
        || config.sizeZ !== previous.sizeZ
    if (changed) props.ctx.updateConfig(sel.id, config)
}

const handleDelete = (): void => {
    const sel = props.ctx.getSelected()
    if (sel !== undefined) props.ctx.remove(sel.id)
}

const handleReplace = (): void => {
    const sel = props.ctx.getSelected()
    const from = findIn(SURFACE_MATERIAL_IDS, replaceFrom.value)
    const to = findIn(SURFACE_MATERIAL_IDS, replaceTo.value)
    if (sel !== undefined && from !== undefined && to !== undefined) {
        props.ctx.replaceMaterial(sel.id, from, to)
    }
}

const onPropMaterialChange = (worldId: number, index: number, e: Event): void => {
    const matched = findIn(SURFACE_MATERIAL_IDS, (e.target as HTMLSelectElement).value)
    if (matched !== undefined) props.ctx.updateProp(worldId, index, {material: matched})
}

const onPropYawChange = (worldId: number, index: number, e: Event): void => {
    const q = Math.trunc(parseFloat((e.target as HTMLSelectElement).value)) || 0
    props.ctx.updateProp(worldId, index, {yawQuarter: ((q % 4) + 4) % 4})
}
</script>

<template>
    <div ref="rootRef">
        <EntityPanelShell id="building-generator-panel" title-key="entity.building_generator">
            <Section title-key="panel.recipe" />
            <label class="dc-label">
                <span>{{ t('panel.recipe') }}</span>
                {{ ' ' }}
                <select id="building-recipe" v-model="recipe" class="dc-select">
                    <option v-for="id in BUILDING_RECIPE_IDS" :key="id" :value="id">
                        {{ recipeLabel(id) }}
                    </option>
                </select>
            </label>
            <NumberField v-model="seed" label-key="panel.seed" step="1" />

            <Section title-key="panel.size_voxel" />
            <NumberField v-model="sizeX" label-key="panel.x" min="1" max="64" step="1" />
            <NumberField v-model="sizeY" label-key="panel.y" min="1" max="64" step="1" />
            <NumberField v-model="sizeZ" label-key="panel.z" min="1" max="64" step="1" />

            <Section title-key="panel.position" />
            <NumberField v-model="posX" label-key="panel.x" step="0.5" />
            <NumberField v-model="posY" label-key="panel.y" step="0.5" />
            <NumberField v-model="posZ" label-key="panel.z" step="0.5" />

            <ActionRow :on-apply="handleApply" :on-delete="handleDelete" />

            <Section title-key="panel.props" />
            <div class="dc-list">
                <div v-if="propsList.length === 0" class="dc-list-empty">
                    {{ t('entity.no_props') }}
                </div>
                <div v-for="item in propsList" :key="`${item.worldId}-${item.index}`" class="dc-row">
                    <span class="dc-list-info">{{ item.label }}</span>
                    <select
                        class="dc-select building-panel__prop-material"
                        :value="item.material"
                        @change="onPropMaterialChange(item.worldId, item.index, $event)"
                    >
                        <option v-for="id in SURFACE_MATERIAL_IDS" :key="id" :value="id">
                            {{ t(MATERIAL_LABELS[id]) }}
                        </option>
                    </select>
                    <select
                        class="dc-select building-panel__prop-yaw"
                        :value="item.yawQuarter"
                        @change="onPropYawChange(item.worldId, item.index, $event)"
                    >
                        <option v-for="q in YAW_QUARTERS" :key="q" :value="String(q)">
                            {{ `${q * 90}°` }}
                        </option>
                    </select>
                    <button type="button" class="dc-list-del" @click="props.ctx.removeProp(item.worldId, item.index)">
                        <Icon name="close" size="sm" />
                    </button>
                </div>
            </div>

            <Section title-key="panel.material_replace" />
            <div class="dc-row building-panel__replace-row">
                <select id="building-replace-from" v-model="replaceFrom" class="dc-select building-panel__replace-select">
                    <option v-for="id in SURFACE_MATERIAL_IDS" :key="id" :value="id">
                        {{ t(MATERIAL_LABELS[id]) }}
                    </option>
                </select>
                <span>→</span>
                <select id="building-replace-to" v-model="replaceTo" class="dc-select building-panel__replace-select">
                    <option v-for="id in SURFACE_MATERIAL_IDS" :key="id" :value="id">
                        {{ t(MATERIAL_LABELS[id]) }}
                    </option>
                </select>
                <button type="button" class="dc-btn" @click="handleReplace">
                    {{ t('entity.replace') }}
                </button>
            </div>
        </EntityPanelShell>
    </div>
</template>

<style scoped>
#building-generator-panel {
    min-width: 15.625rem;
}

.building-panel__prop-material {
    max-width: 4.375rem;
}

.building-panel__prop-yaw {
    max-width: 3.75rem;
}

.building-panel__replace-row {
    gap: var(--dc-space-tight);
    margin-top: var(--dc-space-half);
}

.building-panel__replace-select {
    flex: 1;
}
</style>
