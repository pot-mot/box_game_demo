<script setup lang="ts">
import {useI18n} from '../../../i18n/vue.ts'
import {SURFACE_MATERIAL_IDS} from '../../../render/materials/ids.ts'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'
import ActionRow from '../../../ui/components/ActionRow.vue'
import {SLOPE_BLOCK_MAX_SIZE} from '../constants.ts'
import type {SlopeBlockConfig} from '../validation.ts'

const props = defineProps<{
    readonly form: SlopeBlockConfig & Record<'x' | 'y' | 'z' | 'yaw', number>
    readonly onApply: () => void
    readonly onDelete: () => void
}>()
const {t} = useI18n()
const axes = ['x', 'y', 'z'] as const
</script>

<template>
    <EntityPanelShell id="slope-block-panel" title-key="entity.slope_block_title">
        <div class="dc-section">{{ t('entity.params') }}</div>
        <label class="dc-label">{{ t('panel.height') }}
            <input id="slope-block-size" v-model.number="props.form.size" class="dc-input" type="number" min="1" :max="SLOPE_BLOCK_MAX_SIZE" />
        </label>
        <label class="dc-label">{{ t('diorama.panel.width') }}
            <input id="slope-block-width" v-model.number="props.form.width" class="dc-input" type="number" min="1" :max="SLOPE_BLOCK_MAX_SIZE" />
        </label>
        <label class="dc-label">{{ t('entity.slope_axis') }}
            <select id="slope-block-axis" v-model="props.form.axis" class="dc-select">
                <option value="x">{{ t('panel.x') }}</option>
                <option value="z">{{ t('panel.z') }}</option>
            </select>
        </label>
        <label class="dc-label">{{ t('panel.material') }}
            <select id="slope-block-material" v-model="props.form.material" class="dc-select">
                <option v-for="id in SURFACE_MATERIAL_IDS" :key="id" :value="id">{{ t(`material.${id}`) }}</option>
            </select>
        </label>
        <div class="dc-section">{{ t('entity.pos_yaw') }}</div>
        <label v-for="axis in axes" :key="axis" class="dc-label">{{ t(`panel.${axis}`) }}
            <input v-model.number="props.form[axis]" class="dc-input" type="number" step="0.5" />
        </label>
        <label class="dc-label">{{ t('entity.yaw') }}
            <input v-model.number="props.form.yaw" class="dc-input" type="number" min="0" max="270" step="90" />
        </label>
        <ActionRow :on-apply="props.onApply" :on-delete="props.onDelete" />
    </EntityPanelShell>
</template>
