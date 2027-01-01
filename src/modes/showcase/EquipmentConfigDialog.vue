<script setup lang="ts">
import {useEscapeClose} from '../../ui/components/use_escape_close.ts'
import {computed, ref} from 'vue'
import {bodyFormOf} from '../../entity/character/body_form/index.ts'
import {equipBodyPartLabelKey, type EquipmentState} from '../../character/equipment/types.ts'
import {armorPieceDisplayName} from '../../character/armor/catalog.ts'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly bodyFormId: string
    readonly equipment: EquipmentState
    readonly onApply: (equipment: EquipmentState) => void
    readonly onClose: () => void
}>()

const {t} = useI18n()

const form = computed(() => bodyFormOf(props.bodyFormId))
const armorSlots = computed(() => form.value.equipSlots.filter(slot => slot.kind === 'armor'))
const limbSlots = computed(() => form.value.equipSlots.filter(slot => slot.kind === 'limb'))

const armorDraft = ref<Record<string, string>>({...props.equipment.armor})
const limbDraft = ref<Record<string, string>>({...props.equipment.limb})

const armorOptionsFor = (bodyPart: string) =>
    (form.value.armorPieces ?? []).filter(piece => piece.slot === bodyPart)

const limbOptionsFor = (bodyPart: string) =>
    (form.value.limbPieces ?? []).filter(piece => piece.slot === bodyPart)

const apply = (): void => {
    const armor: Record<string, string> = {}
    for (const [k, v] of Object.entries(armorDraft.value)) {
        if (v !== '') armor[k] = v
    }
    const limb: Record<string, string> = {}
    for (const [k, v] of Object.entries(limbDraft.value)) {
        if (v !== '') limb[k] = v
    }
    props.onApply({
        weapon: {...props.equipment.weapon},
        armor,
        limb,
    })
}

useEscapeClose(() => true, props.onClose)
</script>

<template>
    <div id="showcase-equip-dialog" class="dc-overlay" @click.self="props.onClose()">
        <div class="dc-panel dc-scroll sch-equip-dialog" role="dialog" aria-modal="true">
            <h2 class="dc-title">{{ t('showcase.detail.equip_config') }}</h2>

            <div class="sch-equip-scroll dc-scroll">
                <section v-if="armorSlots.length > 0" class="sch-equip-section">
                    <div class="dc-label">{{ t('showcase.detail.equip_armor') }}</div>
                    <label v-for="slot in armorSlots" :key="slot.bodyPart" class="dc-label sch-equip-row">
                        <span>{{ t(slot.nameKey ?? equipBodyPartLabelKey(slot.bodyPart) ?? 'common.none') }}</span>
                        <select v-model="armorDraft[slot.bodyPart]" class="dc-select">
                            <option value="">{{ t('common.none') }}</option>
                            <option v-for="piece in armorOptionsFor(slot.bodyPart)" :key="piece.id" :value="piece.id">
                                {{ armorPieceDisplayName(piece) }}
                            </option>
                        </select>
                    </label>
                </section>

                <section v-if="limbSlots.length > 0" class="sch-equip-section">
                    <div class="dc-label">{{ t('showcase.detail.equip_limb') }}</div>
                    <label v-for="slot in limbSlots" :key="slot.bodyPart" class="dc-label sch-equip-row">
                        <span>{{ t(slot.nameKey ?? equipBodyPartLabelKey(slot.bodyPart) ?? 'common.none') }}</span>
                        <select v-model="limbDraft[slot.bodyPart]" class="dc-select">
                            <option value="">{{ t('common.none') }}</option>
                            <option v-for="piece in limbOptionsFor(slot.bodyPart)" :key="piece.id" :value="piece.id">
                                {{ armorPieceDisplayName(piece) }}
                            </option>
                        </select>
                    </label>
                </section>
            </div>

            <div class="sch-equip-actions">
                <button type="button" class="dc-btn" @click="props.onClose()">{{ t('common.close') }}</button>
                <button type="button" class="dc-btn dc-btn--primary" @click="apply">{{ t('common.apply') }}</button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.dc-overlay {
    z-index: 310;
    pointer-events: auto;
}

.sch-equip-dialog {
    width: min(var(--dc-config-dialog-width), var(--dc-usable-width));
    overflow-y: auto;
    max-height: min(72dvh, 36rem, var(--dc-usable-height));
    padding: var(--dc-space-4);
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-3);
}

.sch-equip-scroll {
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-3);
}

.sch-equip-section {
    display: flex;
    flex-direction: column;
    gap: var(--dc-space-2);
}

.sch-equip-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-2);
}

.sch-equip-row .dc-select {
    min-width: 10rem;
}

.sch-equip-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--dc-space-2);
}
</style>
