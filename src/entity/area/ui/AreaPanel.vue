<script setup lang="ts">
import {onMounted, ref, watch, type Ref} from 'vue'
import type {AreaEntityContext, AreaShape} from '../types'
import type {AreaMaterialId, AreaShapeKind} from '../constants.ts'
import {AREA_MATERIAL_IDS} from '../constants.ts'
import {FLOAT_DEFAULTS, WIND_DEFAULTS, GRAVITY_DEFAULTS} from '../physics/constants.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'
import Section from '../../../ui/components/Section.vue'
import NumberField from '../../../ui/components/NumberField.vue'
import ActionRow from '../../../ui/components/ActionRow.vue'

const MATERIAL_LABELS: Record<AreaMaterialId, StringLocaleKey> = {
    water: 'material.area_water',
    air: 'material.area_air',
    force_field: 'material.area_force_field',
}

const SHAPE_KINDS: readonly AreaShapeKind[] = ['box', 'sphere', 'cylinder']
const SHAPE_KIND_LABELS: Record<AreaShapeKind, StringLocaleKey> = {
    box: 'panel.shape.box',
    sphere: 'panel.shape.sphere',
    cylinder: 'panel.shape.cylinder',
}

const props = defineProps<{
    readonly ctx: Omit<AreaEntityContext, 'panel'>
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

const shapeKind = ref<AreaShapeKind>('box')
const sizeX = ref('2')
const sizeY = ref('2')
const sizeZ = ref('2')
const sphereR = ref('1')
const cylinderR = ref('1')
const cylinderH = ref('2')

const material = ref<AreaMaterialId>('water')

const hasFloat = ref(false)
const density = ref(String(FLOAT_DEFAULTS.density))
const floatDrag = ref(String(FLOAT_DEFAULTS.drag))

const hasWind = ref(false)
const windSpeed = ref(String(WIND_DEFAULTS.speed))
const windDX = ref(String(WIND_DEFAULTS.dirX))
const windDY = ref(String(WIND_DEFAULTS.dirY))
const windDZ = ref(String(WIND_DEFAULTS.dirZ))
const windDrag = ref(String(WIND_DEFAULTS.drag))

const hasGravity = ref(false)
const gravityAX = ref(String(GRAVITY_DEFAULTS.accelX))
const gravityAY = ref(String(GRAVITY_DEFAULTS.accelY))
const gravityAZ = ref(String(GRAVITY_DEFAULTS.accelZ))

const readShape = (): AreaShape => {
    if (shapeKind.value === 'sphere') return {kind: 'sphere', radius: parseFloat(sphereR.value) || 1}
    if (shapeKind.value === 'cylinder') return {kind: 'cylinder', radius: parseFloat(cylinderR.value) || 1, height: parseFloat(cylinderH.value) || 2}
    return {
        kind: 'box',
        width: parseFloat(sizeX.value) || 2,
        height: parseFloat(sizeY.value) || 2,
        depth: parseFloat(sizeZ.value) || 2,
    }
}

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

    const shape = sel.config.shape
    shapeKind.value = shape.kind
    if (shape.kind === 'box') {
        sizeX.value = String(shape.width)
        sizeY.value = String(shape.height)
        sizeZ.value = String(shape.depth)
    } else if (shape.kind === 'sphere') {
        sphereR.value = String(shape.radius)
    } else {
        cylinderR.value = String(shape.radius)
        cylinderH.value = String(shape.height)
    }

    material.value = sel.config.material

    const f = sel.config.fields
    hasFloat.value = f.float !== undefined
    density.value = String(f.float?.density ?? FLOAT_DEFAULTS.density)
    floatDrag.value = String(f.float?.drag ?? FLOAT_DEFAULTS.drag)

    hasWind.value = f.wind !== undefined
    windSpeed.value = String(f.wind?.speed ?? WIND_DEFAULTS.speed)
    windDX.value = String(f.wind?.dirX ?? WIND_DEFAULTS.dirX)
    windDY.value = String(f.wind?.dirY ?? WIND_DEFAULTS.dirY)
    windDZ.value = String(f.wind?.dirZ ?? WIND_DEFAULTS.dirZ)
    windDrag.value = String(f.wind?.drag ?? WIND_DEFAULTS.drag)

    hasGravity.value = f.gravity !== undefined
    gravityAX.value = String(f.gravity?.accelX ?? GRAVITY_DEFAULTS.accelX)
    gravityAY.value = String(f.gravity?.accelY ?? GRAVITY_DEFAULTS.accelY)
    gravityAZ.value = String(f.gravity?.accelZ ?? GRAVITY_DEFAULTS.accelZ)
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
    const mat = AREA_MATERIAL_IDS.find(id => id === material.value) ?? cur.config.material
    props.ctx.updateConfig(cur.id, {
        shape: readShape(),
        material: mat,
        fields: {
            float: hasFloat.value
                ? {
                    density: parseFloat(density.value) || FLOAT_DEFAULTS.density,
                    drag: parseFloat(floatDrag.value) || FLOAT_DEFAULTS.drag,
                }
                : undefined,
            wind: hasWind.value
                ? {
                    speed: parseFloat(windSpeed.value) || WIND_DEFAULTS.speed,
                    dirX: parseFloat(windDX.value) || WIND_DEFAULTS.dirX,
                    dirY: parseFloat(windDY.value) || WIND_DEFAULTS.dirY,
                    dirZ: parseFloat(windDZ.value) || WIND_DEFAULTS.dirZ,
                    drag: parseFloat(windDrag.value) || WIND_DEFAULTS.drag,
                }
                : undefined,
            gravity: hasGravity.value
                ? {
                    accelX: parseFloat(gravityAX.value) || GRAVITY_DEFAULTS.accelX,
                    accelY: parseFloat(gravityAY.value) || GRAVITY_DEFAULTS.accelY,
                    accelZ: parseFloat(gravityAZ.value) || GRAVITY_DEFAULTS.accelZ,
                }
                : undefined,
        },
    })
}

const handleDelete = (): void => {
    const cur = props.ctx.getSelected()
    if (cur !== undefined) props.ctx.remove(cur.id)
}
</script>

<template>
    <div ref="rootRef">
        <EntityPanelShell id="area-panel" title-key="entity.area_control">
            <Section title-key="panel.pos" />
            <NumberField v-model="posX" label-key="panel.x" step="0.01" />
            <NumberField v-model="posY" label-key="panel.y" step="0.01" />
            <NumberField v-model="posZ" label-key="panel.z" step="0.01" />

            <Section title-key="panel.rot" />
            <NumberField v-model="rotX" label-key="panel.x" min="-360" max="360" step="0.1" />
            <NumberField v-model="rotY" label-key="panel.y" min="-360" max="360" step="0.1" />
            <NumberField v-model="rotZ" label-key="panel.z" min="-360" max="360" step="0.1" />

            <Section title-key="panel.shape" />
            <label class="dc-label">
                <span>{{ t('panel.shape_kind') }}</span>
                <select id="area-shape-kind" v-model="shapeKind" class="dc-select">
                    <option v-for="k in SHAPE_KINDS" :key="k" :value="k">
                        {{ t(SHAPE_KIND_LABELS[k]) }}
                    </option>
                </select>
            </label>
            <div v-show="shapeKind === 'box'">
                <NumberField v-model="sizeX" label-key="panel.x" min="0.1" max="100" step="0.1" />
                <NumberField v-model="sizeY" label-key="panel.y" min="0.1" max="100" step="0.1" />
                <NumberField v-model="sizeZ" label-key="panel.z" min="0.1" max="100" step="0.1" />
            </div>
            <div v-show="shapeKind === 'sphere'">
                <NumberField v-model="sphereR" label-key="panel.radius" min="0.1" max="100" step="0.1" />
            </div>
            <div v-show="shapeKind === 'cylinder'">
                <NumberField v-model="cylinderR" label-key="panel.radius" min="0.1" max="100" step="0.1" />
                <NumberField v-model="cylinderH" label-key="panel.height" min="0.1" max="100" step="0.1" />
            </div>

            <Section title-key="panel.material" />
            <label class="dc-label">
                <span>{{ t('panel.material') }}</span>
                <select id="area-material-select" v-model="material" class="dc-select">
                    <option v-for="m in AREA_MATERIAL_IDS" :key="m" :value="m">
                        {{ t(MATERIAL_LABELS[m]) }}
                    </option>
                </select>
            </label>

            <Section title-key="panel.fields" />
            <div class="dc-section">
                <label class="dc-label">
                    <input v-model="hasFloat" type="checkbox" class="dc-check">
                    <span>{{ t('entity.field_float') }}</span>
                </label>
                <div class="area-panel__field-params">
                    <NumberField v-model="density" label-key="panel.density" min="0" max="100" step="0.1" />
                    <NumberField v-model="floatDrag" label-key="panel.drag" min="0" max="100" step="0.1" />
                </div>
            </div>
            <div class="dc-section">
                <label class="dc-label">
                    <input v-model="hasWind" type="checkbox" class="dc-check">
                    <span>{{ t('entity.field_wind') }}</span>
                </label>
                <div class="area-panel__field-params">
                    <NumberField v-model="windSpeed" label-key="panel.flow_speed" min="0" max="100" step="0.1" />
                    <NumberField v-model="windDX" label-key="panel.direction" step="0.1" />
                    <NumberField v-model="windDY" label-key="panel.direction" step="0.1" />
                    <NumberField v-model="windDZ" label-key="panel.direction" step="0.1" />
                    <NumberField v-model="windDrag" label-key="panel.drag" min="0" max="100" step="0.1" />
                </div>
            </div>
            <div class="dc-section">
                <label class="dc-label">
                    <input v-model="hasGravity" type="checkbox" class="dc-check">
                    <span>{{ t('entity.field_gravity') }}</span>
                </label>
                <div class="area-panel__field-params">
                    <NumberField v-model="gravityAX" label-key="panel.accel" step="0.1" />
                    <NumberField v-model="gravityAY" label-key="panel.accel" step="0.1" />
                    <NumberField v-model="gravityAZ" label-key="panel.accel" step="0.1" />
                </div>
            </div>

            <ActionRow :on-apply="handleApply" :on-delete="handleDelete" />
        </EntityPanelShell>
    </div>
</template>

<style scoped>
.area-panel__field-params {
    margin-left: calc(var(--dc-space-1) * 4.5);
}
</style>
