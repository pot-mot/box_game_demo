<script setup lang="ts">
import {onMounted, ref} from 'vue'
import type {FragmentEntityContext} from '../types'
import {useI18n} from '../../../../i18n/vue.ts'
import EntityPanelShell from '../../../../ui/components/EntityPanelShell.vue'
import Section from '../../../../ui/components/Section.vue'
import NumberField from '../../../../ui/components/NumberField.vue'
import ActionRow from '../../../../ui/components/ActionRow.vue'

const props = defineProps<{
    readonly ctx: Omit<FragmentEntityContext, 'panel'>
}>()

const {t} = useI18n()

const lifetime = ref('5')
const maxLifetime = ref('5')
const rotX = ref('0')
const rotY = ref('0')
const rotZ = ref('0')
const mass = ref('0')
const friction = ref('0.3')

onMounted(() => {
    const sel = props.ctx.getSelected()
    if (sel === undefined) return
    lifetime.value = sel.config.lifetime.toFixed(1)
    maxLifetime.value = sel.config.maxLifetime.toFixed(1)
    rotX.value = (sel.mesh.rotation.x * 180 / Math.PI).toFixed(1)
    rotY.value = (sel.mesh.rotation.y * 180 / Math.PI).toFixed(1)
    rotZ.value = (sel.mesh.rotation.z * 180 / Math.PI).toFixed(1)
    mass.value = String(sel.config.mass)
    friction.value = String(sel.config.friction)
})

const handleApply = (): void => {
    const cur = props.ctx.getSelected()
    if (cur === undefined) return
    props.ctx.setTransform(cur.id, {
        x: cur.mesh.position.x, y: cur.mesh.position.y, z: cur.mesh.position.z,
    }, {
        x: parseFloat(rotX.value), y: parseFloat(rotY.value), z: parseFloat(rotZ.value),
    })
    props.ctx.updateConfig(cur.id, {
        mass: parseFloat(mass.value) || cur.config.mass,
        friction: parseFloat(friction.value) ?? cur.config.friction,
        maxLifetime: parseFloat(maxLifetime.value) || cur.config.maxLifetime,
    })
}

const handleDelete = (): void => {
    const cur = props.ctx.getSelected()
    if (cur !== undefined) props.ctx.remove(cur.id)
}
</script>

<template>
    <EntityPanelShell id="fragment-panel" title-key="entity.fragment">
        <Section title-key="panel.lifetime" />
        <NumberField v-model="lifetime" label-key="entity.remaining" min="0" step="0.1" size="sm" />
        <NumberField v-model="maxLifetime" label-key="panel.max" min="0.1" step="0.1" size="sm" />

        <Section title-key="panel.rot" />
        <NumberField v-model="rotX" label-key="panel.x" min="-360" max="360" step="0.1" />
        <NumberField v-model="rotY" label-key="panel.y" min="-360" max="360" step="0.1" />
        <NumberField v-model="rotZ" label-key="panel.z" min="-360" max="360" step="0.1" />

        <div class="dc-section">
            <label class="dc-label">
                <span>{{ t('entity.mass') }}</span>
                {{ ' ' }}
                <input v-model="mass" type="number" min="0" step="0.1" class="dc-input fragment-panel__mass">
            </label>
        </div>
        <NumberField v-model="friction" label-key="panel.friction" min="0" max="1" step="0.01" size="md" />

        <ActionRow :on-apply="handleApply" :on-delete="handleDelete" />
    </EntityPanelShell>
</template>

<style scoped>
.fragment-panel__mass {
    width: 80px;
}
</style>
