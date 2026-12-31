<script setup lang="ts">
import {onMounted, ref, watch, type Ref} from 'vue'
import type {InteractableConfig, InteractableContext} from '../types.ts'
import {
    INTERACTABLE_KINDS,
    INTERACTABLE_LABELS,
    BREAKABLE_SOURCES,
    BREAKABLE_SOURCE_LABELS,
    type InteractableKind,
    type BreakableSource,
} from '../kinds.ts'
import {defaultInteractableConfig} from '../constants.ts'
import {useI18n} from '../../../i18n/vue.ts'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'
import Section from '../../../ui/components/Section.vue'
import NumberField from '../../../ui/components/NumberField.vue'
import ActionRow from '../../../ui/components/ActionRow.vue'

const props = defineProps<{
    readonly ctx: Omit<InteractableContext, 'panel'>
    readonly refreshTick: Ref<number>
}>()

const {t} = useI18n()

const rootRef = ref<HTMLElement | null>(null)
const kind = ref<InteractableKind>('save_point')
const name = ref('')
const channel = ref('')
const posX = ref('0')
const posY = ref('0')
const posZ = ref('0')
const yaw = ref('0')
const sizeX = ref('1')
const sizeY = ref('1')
const sizeZ = ref('1')
const travel = ref('0')
const speed = ref('0')
const health = ref('10')
const switchMode = ref<'toggle' | 'momentary'>('toggle')
const breakableMap = ref<Record<BreakableSource, boolean>>({
    melee: false,
    ranged: false,
    roll: false,
    explosion: false,
})

const refreshValues = (): void => {
    if (rootRef.value?.contains(document.activeElement) === true) return
    const sel = props.ctx.getById(props.ctx.getSelectedId() ?? -1)
    if (sel === undefined) return
    const c = sel.config
    kind.value = c.kind
    if (c.kind === 'save_point' || c.kind === 'teleport') name.value = c.name
    channel.value = c.channel
    posX.value = sel.base.x.toFixed(2)
    posY.value = sel.base.y.toFixed(2)
    posZ.value = sel.base.z.toFixed(2)
    yaw.value = (sel.group.rotation.y * 180 / Math.PI).toFixed(0)
    sizeX.value = String(c.size[0])
    sizeY.value = String(c.size[1])
    sizeZ.value = String(c.size[2])
    if (c.kind === 'gate' || c.kind === 'elevator') {
        travel.value = String(c.travel)
        speed.value = String(c.speed)
    }
    if (c.kind === 'switch') switchMode.value = c.mode
    if (c.kind === 'breakable') {
        health.value = String(c.health)
        for (const source of BREAKABLE_SOURCES) {
            breakableMap.value[source] = c.breakableBy.includes(source)
        }
    }
}

onMounted(refreshValues)
watch(props.refreshTick, refreshValues)

const readConfigFromPanel = (): InteractableConfig => {
    const existing = props.ctx.getById(props.ctx.getSelectedId() ?? -1)?.config
    const cfg = defaultInteractableConfig(kind.value)
    cfg.size = [
        parseFloat(sizeX.value) || cfg.size[0],
        parseFloat(sizeY.value) || cfg.size[1],
        parseFloat(sizeZ.value) || cfg.size[2],
    ]
    cfg.channel = channel.value
    if (cfg.kind === 'save_point' || cfg.kind === 'teleport') cfg.name = name.value || cfg.name
    if (cfg.kind === 'switch') cfg.mode = switchMode.value
    if (cfg.kind === 'gate' || cfg.kind === 'elevator') {
        cfg.travel = parseFloat(travel.value) || cfg.travel
        cfg.speed = parseFloat(speed.value) || cfg.speed
    }
    if (cfg.kind === 'ladder' && existing?.kind === 'ladder') {
        cfg.climbHeight = existing.climbHeight
        cfg.initiallyDeployed = existing.initiallyDeployed
    }
    if (cfg.kind === 'breakable') {
        cfg.health = parseFloat(health.value) || cfg.health
        const chosen = BREAKABLE_SOURCES.filter(source => breakableMap.value[source])
        if (chosen.length > 0) cfg.breakableBy = [...chosen]
    }
    return cfg
}

const handleApply = (): void => {
    const cur = props.ctx.getById(props.ctx.getSelectedId() ?? -1)
    if (cur === undefined) return
    const next = readConfigFromPanel()
    const x = parseFloat(posX.value)
    const y = parseFloat(posY.value)
    const z = parseFloat(posZ.value)
    const yawQuarter = Math.round((parseFloat(yaw.value) || 0) / 90) & 3
    props.ctx.remove(cur.id)
    const created = props.ctx.add(next, x, y, z, yawQuarter)
    props.ctx.select(created.id)
}

const handleTrigger = (): void => {
    const id = props.ctx.getSelectedId()
    if (id !== undefined) props.ctx.activate(id)
}

const handleDelete = (): void => {
    const id = props.ctx.getSelectedId()
    if (id !== undefined) props.ctx.remove(id)
}
</script>

<template>
    <div ref="rootRef">
        <EntityPanelShell id="interactable-panel" title-key="entity.interactable_title" :z-index="30">
            <label class="dc-row interactable-panel__row">
                <span>{{ t('entity.kind') }}</span>
                <select v-model="kind" class="dc-select">
                    <option v-for="k in INTERACTABLE_KINDS" :key="k" :value="k">
                        {{ t(INTERACTABLE_LABELS[k]) }}
                    </option>
                </select>
            </label>
            <label v-show="kind === 'save_point' || kind === 'teleport'" class="dc-row interactable-panel__row">
                <span>{{ t('entity.name') }}</span>
                <input v-model="name" type="text" class="dc-input interactable-panel__text-input">
            </label>
            <label class="dc-row interactable-panel__row">
                <span>{{ t('entity.channel') }}</span>
                <input v-model="channel" type="text" class="dc-input interactable-panel__text-input">
            </label>

            <Section title-key="entity.pos_yaw" />
            <NumberField v-model="posX" label-key="panel.x" step="0.1" />
            <NumberField v-model="posY" label-key="panel.y" step="0.1" />
            <NumberField v-model="posZ" label-key="panel.z" step="0.1" />
            <NumberField v-model="yaw" label-key="entity.yaw" min="-360" max="360" step="90" />

            <Section title-key="panel.size" />
            <NumberField v-model="sizeX" label-key="panel.x" min="0.1" step="0.1" />
            <NumberField v-model="sizeY" label-key="panel.y" min="0.1" step="0.1" />
            <NumberField v-model="sizeZ" label-key="panel.z" min="0.1" step="0.1" />

            <Section title-key="entity.params" />
            <NumberField v-show="kind === 'gate' || kind === 'elevator'" v-model="travel" label-key="entity.travel" min="0" step="0.1" />
            <NumberField v-show="kind === 'gate' || kind === 'elevator'" v-model="speed" label-key="entity.speed" min="0" step="0.1" />
            <NumberField v-show="kind === 'breakable'" v-model="health" label-key="panel.health" min="1" step="1" />
            <label v-show="kind === 'switch'" class="dc-row interactable-panel__row">
                <span>{{ t('entity.switch_mode') }}</span>
                <select v-model="switchMode" class="dc-select">
                    <option value="toggle">{{ t('entity.mode.toggle') }}</option>
                    <option value="momentary">{{ t('entity.mode.momentary') }}</option>
                </select>
            </label>
            <label v-show="kind === 'breakable'" class="dc-row interactable-panel__row">
                <span>{{ t('entity.breakable_by') }}</span>
                <div>
                    <label
                        v-for="source in BREAKABLE_SOURCES"
                        :key="source"
                        class="dc-label interactable-panel__breakable-item"
                    >
                        <input v-model="breakableMap[source]" type="checkbox" class="dc-check">
                        <span>{{ t(BREAKABLE_SOURCE_LABELS[source]) }}</span>
                    </label>
                </div>
            </label>

            <ActionRow :on-apply="handleApply" :on-delete="handleDelete" />
            <button type="button" class="dc-btn interactable-panel__trigger" @click="handleTrigger">
                {{ t('entity.trigger') }}
            </button>
        </EntityPanelShell>
    </div>
</template>

<style scoped>
#interactable-panel {
    min-width: 15.625rem;
    max-height: 80vh;
}

.interactable-panel__row {
    justify-content: space-between;
    margin: var(--dc-space-half) 0;
}

.interactable-panel__text-input {
    width: 7.5rem;
}

.interactable-panel__breakable-item {
    display: inline-flex;
    align-items: center;
    gap: var(--dc-space-1);
    margin-right: var(--dc-space-compact);
}

.interactable-panel__trigger {
    margin-top: var(--dc-space-tight);
    width: 100%;
}
</style>
