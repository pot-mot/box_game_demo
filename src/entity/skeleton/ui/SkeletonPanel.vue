<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref, watch, type Ref} from 'vue'
import {Euler} from 'three'
import {connectJoint, createSkeletonJoint, IK_SOLVERS} from '../../../skeleton/joint.ts'
import {setBoneLength, setBoneRoll} from '../../../skeleton/bone.ts'
import {setSelectedVisual} from '../render/joint_groups.ts'
import {CASCADE_DEPTH_MAX} from '../constants.ts'
import {DEFAULT_IK_CHAIN_DEPTH, DEFAULT_IK_SOLVER, IK_CHAIN_DEPTH_MAX} from '../../../skeleton/constants.ts'
import {useI18n} from '../../../i18n/vue.ts'
import Section from '../../../ui/components/Section.vue'
import NumberField from '../../../ui/components/NumberField.vue'
import type {SkeletonPanelContext} from './panel.ts'

const EULER_ORDER: 'XYZ' = 'XYZ'

const props = defineProps<{
    readonly ctx: SkeletonPanelContext
    readonly refreshTick: Ref<number>
}>()

const {t} = useI18n()

const rootRef = ref<HTMLDivElement | null>(null)
const timelineHeight = ref(0)

const entity = computed(() => props.ctx.getFocus())
const selection = computed(() => props.ctx.getSelection())
const disabled = computed(() => !props.ctx.isEditingEnabled())

const joint = computed(() => {
    const ent = entity.value
    const sel = selection.value
    if (ent === undefined || sel === undefined || sel.kind !== 'joint') return undefined
    return ent.skeleton.findJoint(sel.id)
})

const bone = computed(() => {
    const ent = entity.value
    const sel = selection.value
    if (ent === undefined || sel === undefined || sel.kind !== 'bone') return undefined
    return ent.skeleton.findBone(sel.id)
})

/* 关节表单状态 */
const posX = ref('0')
const posY = ref('0')
const posZ = ref('0')
const rotX = ref('0')
const rotY = ref('0')
const rotZ = ref('0')
const cascadeEnabled = ref(false)
const cascadeDepth = ref('1')
const ikSolver = ref('')
const ikDepth = ref(String(DEFAULT_IK_CHAIN_DEPTH))
const childName = ref('')

/* 骨骼段表单状态 */
const boneLength = ref('0')
const boneRoll = ref('0')

const parseNum = (v: string): number => {
    const n = parseFloat(v)
    return Number.isNaN(n) ? 0 : n
}

const syncTransformFromModel = (): void => {
    if (rootRef.value?.contains(document.activeElement) === true) return
    const j = joint.value
    if (j !== undefined) {
        posX.value = String(j.position.x)
        posY.value = String(j.position.y)
        posZ.value = String(j.position.z)
        const e = new Euler().setFromQuaternion(j.rotation, EULER_ORDER)
        rotX.value = String(e.x)
        rotY.value = String(e.y)
        rotZ.value = String(e.z)
    }
}

const initAllFields = (): void => {
    const ent = entity.value
    const sel = selection.value
    if (ent !== undefined && sel !== undefined) {
        setSelectedVisual(ent.visuals, sel, true)
    }
    const j = joint.value
    if (j !== undefined) {
        posX.value = String(j.position.x)
        posY.value = String(j.position.y)
        posZ.value = String(j.position.z)
        const e = new Euler().setFromQuaternion(j.rotation, EULER_ORDER)
        rotX.value = String(e.x)
        rotY.value = String(e.y)
        rotZ.value = String(e.z)
        const settings = props.ctx.getCascadeSettings()
        cascadeEnabled.value = settings.enabled
        cascadeDepth.value = String(settings.depth)
        ikSolver.value = j.ik?.solver ?? ''
        ikDepth.value = String(j.ik?.chainDepth ?? DEFAULT_IK_CHAIN_DEPTH)
    }
    const b = bone.value
    if (b !== undefined) {
        boneLength.value = String(b.length)
        boneRoll.value = String(b.roll)
    }
}

let resizeObserver: ResizeObserver | undefined

const syncMaxHeight = (): void => {
    timelineHeight.value = document.getElementById('bone-timeline')?.getBoundingClientRect().height ?? 0
}

onMounted(() => {
    initAllFields()
    const timeline = document.getElementById('bone-timeline')
    if (timeline !== null && typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(syncMaxHeight)
        resizeObserver.observe(timeline)
    }
    window.addEventListener('resize', syncMaxHeight)
    syncMaxHeight()
})

onBeforeUnmount(() => {
    resizeObserver?.disconnect()
    resizeObserver = undefined
    window.removeEventListener('resize', syncMaxHeight)
})

watch(props.refreshTick, syncTransformFromModel)

const onCascadeEnabledChange = (): void => {
    props.ctx.getCascadeSettings().enabled = cascadeEnabled.value
}

const onCascadeDepthChange = (): void => {
    const raw = parseFloat(cascadeDepth.value)
    const clamped = Number.isNaN(raw) ? 1 : Math.max(1, Math.min(CASCADE_DEPTH_MAX, Math.round(raw)))
    props.ctx.getCascadeSettings().depth = clamped
    cascadeDepth.value = String(clamped)
}

const handleApplyJoint = (): void => {
    const j = joint.value
    if (j === undefined) return
    j.position.set(parseNum(posX.value), parseNum(posY.value), parseNum(posZ.value))
    j.rotation.setFromEuler(new Euler(parseNum(rotX.value), parseNum(rotY.value), parseNum(rotZ.value), EULER_ORDER))
    if (ikSolver.value !== '') {
        const rawDepth = parseFloat(ikDepth.value)
        const depth = Number.isNaN(rawDepth)
            ? DEFAULT_IK_CHAIN_DEPTH
            : Math.max(1, Math.min(IK_CHAIN_DEPTH_MAX, Math.round(rawDepth)))
        ikDepth.value = String(depth)
        j.ik = {solver: IK_SOLVERS.find(item => item === ikSolver.value) ?? DEFAULT_IK_SOLVER, chainDepth: depth}
    } else {
        j.ik = undefined
    }
    props.ctx.refresh()
    props.ctx.reopen()
}

const handleAddChild = (): void => {
    const ent = entity.value
    const j = joint.value
    const name = childName.value.trim()
    if (ent === undefined || j === undefined || name === '') return
    const child = createSkeletonJoint(name)
    ent.skeleton.addJoint(child)
    connectJoint(j, child)
    props.ctx.refresh()
    props.ctx.reopen()
}

const handleApplyBone = (): void => {
    const ent = entity.value
    const b = bone.value
    if (ent === undefined || b === undefined) return
    const len = parseNum(boneLength.value)
    if (len > 0) setBoneLength(ent.skeleton, b, len)
    setBoneRoll(b, parseNum(boneRoll.value))
    props.ctx.refresh()
    props.ctx.reopen()
}
</script>

<template>
    <div
        id="skeleton-panel"
        ref="rootRef"
        class="dc-panel dc-scroll skeleton-panel"
        :style="{'--timeline-height': `${timelineHeight}px`}"
    >
        <span v-if="entity === undefined">{{ t('skeleton.no_entity') }}</span>
        <span v-else-if="selection === undefined">{{ t('skeleton.no_selection') }}</span>
        <template v-else-if="joint !== undefined">
            <div class="dc-panel__title">
                {{ t({key: 'skeleton.joint_title', args: [joint.name, joint.id]}) }}
            </div>

            <Section title-key="skeleton.pos" />
            <div class="dc-row skeleton-panel__row-tight">
                <NumberField v-model="posX" label-key="panel.x" :disabled="disabled" />
                <NumberField v-model="posY" label-key="panel.y" :disabled="disabled" />
                <NumberField v-model="posZ" label-key="panel.z" :disabled="disabled" />
            </div>

            <Section title-key="skeleton.rot_euler" />
            <div class="dc-row skeleton-panel__row-tight">
                <NumberField v-model="rotX" label-key="panel.x" :disabled="disabled" />
                <NumberField v-model="rotY" label-key="panel.y" :disabled="disabled" />
                <NumberField v-model="rotZ" label-key="panel.z" :disabled="disabled" />
            </div>

            <Section title-key="skeleton.cascade" />
            <div class="dc-row skeleton-panel__cascade-row">
                <label class="skeleton-panel__check-label">
                    <span>{{ t('skeleton.cascade_children') }}</span>
                    <input
                        v-model="cascadeEnabled"
                        type="checkbox"
                        class="dc-check"
                        :disabled="disabled"
                        @change="onCascadeEnabledChange"
                    >
                </label>
                <label class="skeleton-panel__depth-label">
                    <span>{{ t('skeleton.depth') }}</span>
                    <input
                        v-model="cascadeDepth"
                        type="number"
                        min="1"
                        :max="String(CASCADE_DEPTH_MAX)"
                        step="1"
                        class="dc-input skeleton-panel__depth-input"
                        :disabled="disabled"
                        @change="onCascadeDepthChange"
                    >
                </label>
            </div>
            <div class="dc-hint skeleton-panel__hint">
                {{ t('skeleton.cascade_hint') }}
            </div>

            <Section title-key="skeleton.ik" />
            <select v-model="ikSolver" class="dc-select" :disabled="disabled">
                <option value="">{{ t('skeleton.ik_none') }}</option>
                <option v-for="solver in IK_SOLVERS" :key="solver" :value="solver">
                    {{ t(solver === 'ccd' ? 'skeleton.ik_ccd' : 'skeleton.ik_fabrik') }}
                </option>
            </select>
            <label class="dc-label skeleton-panel__ik-depth-row">
                <span>{{ t('skeleton.ik_depth') }}</span>
                <input
                    v-model="ikDepth"
                    type="number"
                    min="1"
                    :max="String(IK_CHAIN_DEPTH_MAX)"
                    step="1"
                    class="dc-input skeleton-panel__depth-input"
                    :disabled="disabled || ikSolver === ''"
                >
            </label>
            <div class="dc-hint skeleton-panel__hint">
                {{ t('skeleton.ik_hint') }}
            </div>

            <Section title-key="skeleton.add_child" />
            <div class="dc-row skeleton-panel__row-tight">
                <input
                    v-model="childName"
                    type="text"
                    class="dc-input"
                    :placeholder="t('skeleton.new_joint_name')"
                    :disabled="disabled"
                >
                <button type="button" class="dc-btn" :disabled="disabled" @click="handleAddChild">
                    {{ t('common.add') }}
                </button>
            </div>

            <button
                type="button"
                class="dc-btn dc-btn--primary skeleton-panel__apply"
                :disabled="disabled"
                @click="handleApplyJoint"
            >
                {{ t('common.apply') }}
            </button>
        </template>
        <template v-else-if="bone !== undefined">
            <div class="dc-panel__title">
                {{ t({key: 'skeleton.bone_title', args: [bone.name, bone.id]}) }}
            </div>

            <Section title-key="skeleton.length" />
            <NumberField v-model="boneLength" label-key="skeleton.l" :disabled="disabled" />

            <Section title-key="skeleton.roll" />
            <NumberField v-model="boneRoll" label-key="skeleton.r" :disabled="disabled" />

            <button
                type="button"
                class="dc-btn dc-btn--primary skeleton-panel__apply"
                :disabled="disabled"
                @click="handleApplyBone"
            >
                {{ t('common.apply') }}
            </button>
        </template>
    </div>
</template>

<style scoped>
.skeleton-panel {
    position: fixed;
    top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset));
    right: var(--dc-edge-right);
    max-height: calc(var(--dc-usable-height) - var(--dc-toolbar-offset) - var(--timeline-height));
    z-index: 130;
    padding: var(--dc-space-3) var(--dc-space-4);
    min-width: 14.375rem;
    max-width: min(21.25rem, var(--dc-usable-width));
    user-select: none;
}

.skeleton-panel__row-tight {
    gap: var(--dc-space-1);
}

.skeleton-panel__cascade-row {
    gap: var(--dc-space-2);
}

.skeleton-panel__check-label {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
    cursor: pointer;
}

.skeleton-panel__depth-label {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
}

.skeleton-panel__depth-input {
    width: 3rem;
}

.skeleton-panel__ik-depth-row {
    display: flex;
    align-items: center;
    gap: var(--dc-space-1);
    margin-top: var(--dc-space-1);
}

.skeleton-panel__hint {
    margin-top: var(--dc-space-half);
}

.skeleton-panel__apply {
    margin-top: var(--dc-space-2);
}
</style>
