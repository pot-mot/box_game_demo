<script setup lang="ts">
import {onMounted, ref, watch, type Ref} from 'vue'
import type {BoxEntityContext} from '../types'
import {SURFACE_MATERIAL_IDS, type SurfaceMaterialId} from '../../../render/materials/ids.ts'
import {
    DESTRUCTIBLE_DEFAULTS,
    BURNING_DEFAULTS,
    MAGNET_DEFAULTS,
    ELASTIC_DEFAULTS,
    FRAGMENT_COUNT_MIN,
    FRAGMENT_COUNT_MAX,
} from '../physics/constants.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'
import Section from '../../../ui/components/Section.vue'
import NumberField from '../../../ui/components/NumberField.vue'
import ActionRow from '../../../ui/components/ActionRow.vue'

const MATERIAL_LABELS: Record<SurfaceMaterialId, StringLocaleKey> = {
    rock: 'material.rock',
    soil: 'material.soil',
    brick: 'material.brick',
    wood: 'material.wood',
    rusty_iron: 'material.rusty_iron',
    tile: 'material.tile',
    cloth: 'material.cloth',
    dark_stone: 'material.dark_stone',
    mossy_stone: 'material.mossy_stone',
    cracked_brick: 'material.cracked_brick',
    slate: 'material.slate',
    aged_wood: 'material.aged_wood',
    wrought_iron: 'material.wrought_iron',
    gilded_stone: 'material.gilded_stone',
    banner_cloth: 'material.banner_cloth',
}

const props = defineProps<{
    readonly ctx: Omit<BoxEntityContext, 'panel'>
    readonly refreshTick: Ref<number>
}>()

const {t} = useI18n()

const rootRef = ref<HTMLElement | null>(null)
const posX = ref('0')
const posY = ref('0')
const posZ = ref('0')
const rotX = ref('0')
const rotY = ref('0')
const rotZ = ref('0')
const sizeX = ref('1')
const sizeY = ref('1')
const sizeZ = ref('1')
const mass = ref('0')
const friction = ref('0.3')
const material = ref<SurfaceMaterialId>('rock')

const hasDestructible = ref(false)
const maxHpD = ref(String(DESTRUCTIBLE_DEFAULTS.maxHealth))
const hpD = ref(String(DESTRUCTIBLE_DEFAULTS.maxHealth))
const fragCountD = ref(String(DESTRUCTIBLE_DEFAULTS.fragmentCount))

const hasBurning = ref(false)
const maxHpB = ref(String(BURNING_DEFAULTS.maxHealth))
const hpB = ref(String(BURNING_DEFAULTS.maxHealth))

const hasMagnet = ref(false)
const radius = ref(String(MAGNET_DEFAULTS.attractionRadius))
const strength = ref(String(MAGNET_DEFAULTS.attractionStrength))

const hasElastic = ref(false)
const stiffness = ref(String(ELASTIC_DEFAULTS.stiffness))
const damping = ref(String(ELASTIC_DEFAULTS.dampingRatio))
const maxDeform = ref(String(ELASTIC_DEFAULTS.maxDeformFraction))

const refreshValues = (): void => {
    if (rootRef.value?.contains(document.activeElement) === true) return
    const sel = props.ctx.getSelected()
    if (sel === undefined) return
    posX.value = sel.mesh.position.x.toFixed(2)
    posY.value = sel.mesh.position.y.toFixed(2)
    posZ.value = sel.mesh.position.z.toFixed(2)
    rotX.value = (sel.mesh.rotation.x * 180 / Math.PI).toFixed(1)
    rotY.value = (sel.mesh.rotation.y * 180 / Math.PI).toFixed(1)
    rotZ.value = (sel.mesh.rotation.z * 180 / Math.PI).toFixed(1)
    sizeX.value = String(sel.config.width)
    sizeY.value = String(sel.config.height)
    sizeZ.value = String(sel.config.depth)
    mass.value = String(sel.config.mass)
    friction.value = String(sel.config.friction)
    material.value = sel.config.material

    const dest = sel.config.destructible
    hasDestructible.value = dest !== undefined
    maxHpD.value = String(dest?.maxHealth ?? DESTRUCTIBLE_DEFAULTS.maxHealth)
    hpD.value = String(sel.runtime.destructible?.health ?? dest?.maxHealth ?? DESTRUCTIBLE_DEFAULTS.maxHealth)
    fragCountD.value = String(dest?.fragmentCount ?? DESTRUCTIBLE_DEFAULTS.fragmentCount)

    const burn = sel.config.burning
    hasBurning.value = burn !== undefined
    maxHpB.value = String(burn?.maxHealth ?? BURNING_DEFAULTS.maxHealth)
    hpB.value = String(sel.runtime.burning?.health ?? burn?.maxHealth ?? BURNING_DEFAULTS.maxHealth)

    const magnet = sel.config.magnet
    hasMagnet.value = magnet !== undefined
    radius.value = String(magnet?.attractionRadius ?? MAGNET_DEFAULTS.attractionRadius)
    strength.value = String(magnet?.attractionStrength ?? MAGNET_DEFAULTS.attractionStrength)

    const elastic = sel.config.elastic
    hasElastic.value = elastic !== undefined
    stiffness.value = String(elastic?.stiffness ?? ELASTIC_DEFAULTS.stiffness)
    damping.value = String(elastic?.dampingRatio ?? ELASTIC_DEFAULTS.dampingRatio)
    maxDeform.value = String(elastic?.maxDeformFraction ?? ELASTIC_DEFAULTS.maxDeformFraction)
}

onMounted(refreshValues)
watch(props.refreshTick, refreshValues)

const handleApply = (): void => {
    const cur = props.ctx.getSelected()
    if (cur === undefined) return
    props.ctx.setTransform(cur.id, {
        x: parseFloat(posX.value), y: parseFloat(posY.value), z: parseFloat(posZ.value),
    }, {
        x: parseFloat(rotX.value), y: parseFloat(rotY.value), z: parseFloat(rotZ.value),
    })
    const mat = SURFACE_MATERIAL_IDS.find(id => id === material.value) ?? cur.config.material
    props.ctx.updateConfig(cur.id, {
        width: parseFloat(sizeX.value), height: parseFloat(sizeY.value), depth: parseFloat(sizeZ.value),
        mass: parseFloat(mass.value), friction: parseFloat(friction.value),
        material: mat,
        destructible: hasDestructible.value
            ? {
                maxHealth: parseFloat(maxHpD.value) || DESTRUCTIBLE_DEFAULTS.maxHealth,
                fragmentCount: Math.round(parseFloat(fragCountD.value)) || DESTRUCTIBLE_DEFAULTS.fragmentCount,
            }
            : undefined,
        burning: hasBurning.value
            ? {maxHealth: parseFloat(maxHpB.value) || BURNING_DEFAULTS.maxHealth}
            : undefined,
        magnet: hasMagnet.value
            ? {
                attractionRadius: parseFloat(radius.value) || MAGNET_DEFAULTS.attractionRadius,
                attractionStrength: parseFloat(strength.value) || MAGNET_DEFAULTS.attractionStrength,
            }
            : undefined,
        elastic: hasElastic.value
            ? {
                stiffness: parseFloat(stiffness.value) || ELASTIC_DEFAULTS.stiffness,
                dampingRatio: parseFloat(damping.value) || ELASTIC_DEFAULTS.dampingRatio,
                maxDeformFraction: parseFloat(maxDeform.value) || ELASTIC_DEFAULTS.maxDeformFraction,
            }
            : undefined,
    })
    if (hasDestructible.value) props.ctx.setTraitHealth(cur.id, 'destructible', parseFloat(hpD.value) || 0)
    if (hasBurning.value) props.ctx.setTraitHealth(cur.id, 'burning', parseFloat(hpB.value) || 0)
}

const handleDelete = (): void => {
    const cur = props.ctx.getSelected()
    if (cur !== undefined) props.ctx.remove(cur.id)
}
</script>

<template>
    <div ref="rootRef">
        <EntityPanelShell id="box-panel" title-key="entity.box_control">
            <Section title-key="panel.pos" />
            <NumberField v-model="posX" label-key="panel.x" step="0.01" />
            <NumberField v-model="posY" label-key="panel.y" step="0.01" />
            <NumberField v-model="posZ" label-key="panel.z" step="0.01" />

            <Section title-key="panel.rot" />
            <NumberField v-model="rotX" label-key="panel.x" min="-360" max="360" step="0.1" />
            <NumberField v-model="rotY" label-key="panel.y" min="-360" max="360" step="0.1" />
            <NumberField v-model="rotZ" label-key="panel.z" min="-360" max="360" step="0.1" />

            <Section title-key="panel.size" />
            <NumberField v-model="sizeX" label-key="panel.x" min="0.1" max="100" step="0.1" />
            <NumberField v-model="sizeY" label-key="panel.y" min="0.1" max="100" step="0.1" />
            <NumberField v-model="sizeZ" label-key="panel.z" min="0.1" max="100" step="0.1" />

            <div class="dc-section">
                <label class="dc-label">
                    <span>{{ t('entity.mass') }}</span>
                    {{ ' ' }}
                    <input v-model="mass" type="number" min="0" step="0.1" class="dc-input box-panel__mass">
                </label>
            </div>
            <NumberField v-model="friction" label-key="panel.friction" min="0" max="1" step="0.01" size="md" />
            <div class="dc-section">
                <label class="dc-label">
                    <span>{{ t('panel.material') }}</span>
                    {{ ' ' }}
                    <select id="box-material-select" v-model="material" class="dc-select">
                        <option v-for="id in SURFACE_MATERIAL_IDS" :key="id" :value="id">
                            {{ t(MATERIAL_LABELS[id]) }}
                        </option>
                    </select>
                </label>
            </div>

            <Section title-key="panel.traits" />
            <div class="dc-section">
                <label class="dc-label">
                    <input v-model="hasDestructible" type="checkbox" class="dc-check">
                    <span>{{ t('entity.destructible_box') }}</span>
                </label>
                <div class="box-panel__trait-params">
                    <NumberField v-model="maxHpD" label-key="panel.max" min="1" step="1" />
                    <NumberField v-model="hpD" label-key="panel.hp" min="0" step="1" />
                    <NumberField v-model="fragCountD" label-key="panel.fragment_count" :min="String(FRAGMENT_COUNT_MIN)" :max="String(FRAGMENT_COUNT_MAX)" step="1" />
                </div>
            </div>
            <div class="dc-section">
                <label class="dc-label">
                    <input v-model="hasBurning" type="checkbox" class="dc-check">
                    <span>{{ t('entity.burning_box') }}</span>
                </label>
                <div class="box-panel__trait-params">
                    <NumberField v-model="maxHpB" label-key="panel.max" min="1" step="1" />
                    <NumberField v-model="hpB" label-key="panel.hp" min="0" step="1" />
                </div>
            </div>
            <div class="dc-section">
                <label class="dc-label">
                    <input v-model="hasMagnet" type="checkbox" class="dc-check">
                    <span>{{ t('entity.magnet') }}</span>
                </label>
                <div class="box-panel__trait-params">
                    <NumberField v-model="radius" label-key="panel.radius" min="0.1" max="50" step="0.5" size="sm" />
                    <NumberField v-model="strength" label-key="panel.strength" min="0" max="100" step="0.5" size="sm" />
                </div>
            </div>
            <div class="dc-section">
                <label class="dc-label">
                    <input v-model="hasElastic" type="checkbox" class="dc-check">
                    <span>{{ t('panel.elastic') }}</span>
                </label>
                <div class="box-panel__trait-params">
                    <NumberField v-model="stiffness" label-key="panel.stiffness" min="1" max="500" step="1" size="sm" />
                    <NumberField v-model="damping" label-key="panel.damping" min="0.01" max="2" step="0.01" size="sm" />
                    <NumberField v-model="maxDeform" label-key="panel.max_deform" min="0.01" max="0.8" step="0.01" size="sm" />
                </div>
            </div>

            <ActionRow :on-apply="handleApply" :on-delete="handleDelete" />
        </EntityPanelShell>
    </div>
</template>

<style scoped>
.box-panel__mass {
    width: 5rem;
}

.box-panel__trait-params {
    margin-left: calc(var(--dc-space-1) * 4.5);
}
</style>
