<script setup lang="ts">
import {onMounted, ref, watch, type Ref} from 'vue'
import type {BaseTerrainEntity, TerrainContext} from '../types'
import type {StringLocaleKey} from '../../../../i18n/index.ts'
import {useI18n} from '../../../../i18n/vue.ts'
import EntityPanelShell from '../../../../ui/components/EntityPanelShell.vue'
import Section from '../../../../ui/components/Section.vue'
import NumberField from '../../../../ui/components/NumberField.vue'
import ActionRow from '../../../../ui/components/ActionRow.vue'

const props = defineProps<{
    readonly ctx: Omit<TerrainContext, 'panel'>
    readonly generatorOptions: ReadonlyArray<{readonly id: string; readonly labelKey: StringLocaleKey}>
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
const generatorId = ref('')
const minH = ref('0')
const maxH = ref('0')
const gridSize = ref('16')
const cellSize = ref('1')
const friction = ref('')

const refreshValues = (): void => {
    if (rootRef.value?.contains(document.activeElement) === true) return
    const sel = props.ctx.getSelected() as BaseTerrainEntity | undefined
    if (sel === undefined) return
    posX.value = sel.mesh.position.x.toFixed(2)
    posY.value = sel.mesh.position.y.toFixed(2)
    posZ.value = sel.mesh.position.z.toFixed(2)
    rotX.value = (sel.mesh.rotation.x * 180 / Math.PI).toFixed(1)
    rotY.value = (sel.mesh.rotation.y * 180 / Math.PI).toFixed(1)
    rotZ.value = (sel.mesh.rotation.z * 180 / Math.PI).toFixed(1)
    generatorId.value = sel.config.generatorId
    minH.value = String(sel.config.minHeight)
    maxH.value = String(sel.config.maxHeight)
    gridSize.value = String(sel.config.gridSize)
    cellSize.value = String(sel.config.cellSize)
    friction.value = String(sel.config.friction)
}

onMounted(refreshValues)
watch(props.refreshTick, refreshValues)

const handleApply = (): void => {
    const sel = props.ctx.getSelected()
    if (sel === undefined) return
    let newMin = Number(minH.value)
    let newMax = Number(maxH.value)
    if (newMin > newMax) [newMin, newMax] = [newMax, newMin]
    props.ctx.setTransform(sel.id, {
        x: Number(posX.value),
        y: Number(posY.value),
        z: Number(posZ.value),
    }, {
        x: parseFloat(rotX.value),
        y: parseFloat(rotY.value),
        z: parseFloat(rotZ.value),
    })
    props.ctx.updateConfig(sel.id, {
        generatorId: generatorId.value,
        minHeight: newMin,
        maxHeight: newMax,
        gridSize: Number(gridSize.value),
        cellSize: Number(cellSize.value),
        friction: Number(friction.value),
    })
}

const handleDelete = (): void => {
    const sel = props.ctx.getSelected()
    if (sel !== undefined) props.ctx.remove(sel.id)
}
</script>

<template>
    <div ref="rootRef">
        <EntityPanelShell id="terrain-panel" title-key="entity.terrain_control">
            <Section title-key="panel.pos" />
            <NumberField v-model="posX" label-key="panel.x" step="0.01" />
            <NumberField v-model="posY" label-key="panel.y" step="0.01" />
            <NumberField v-model="posZ" label-key="panel.z" step="0.01" />

            <Section title-key="panel.rot" />
            <NumberField v-model="rotX" label-key="panel.x" min="-360" max="360" step="0.1" />
            <NumberField v-model="rotY" label-key="panel.y" min="-360" max="360" step="0.1" />
            <NumberField v-model="rotZ" label-key="panel.z" min="-360" max="360" step="0.1" />

            <Section title-key="panel.generator" />
            <select v-model="generatorId" class="dc-select terrain-panel__select">
                <option v-for="g in props.generatorOptions" :key="g.id" :value="g.id">
                    {{ t(g.labelKey) }}
                </option>
            </select>

            <Section title-key="panel.height" />
            <NumberField v-model="minH" label-key="panel.min" step="0.1" />
            <NumberField v-model="maxH" label-key="panel.max" step="0.1" />

            <Section title-key="panel.size" />
            <NumberField v-model="gridSize" label-key="panel.grid" min="4" max="64" step="1" />
            <NumberField v-model="cellSize" label-key="panel.cell" min="0.1" step="0.1" />

            <NumberField v-model="friction" label-key="panel.friction" min="0" step="0.05" />

            <ActionRow :on-apply="handleApply" :on-delete="handleDelete" />
        </EntityPanelShell>
    </div>
</template>

<style scoped>
.terrain-panel__select {
    width: 100%;
    margin: var(--dc-space-1) 0;
}
</style>
