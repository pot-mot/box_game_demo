<script setup lang="ts">
import {computed, type Ref} from 'vue'
import {weaponDisplayName, weaponsOfForm} from '../../character/weapon/catalog.ts'
import {useI18n} from '../../i18n/vue.ts'
import {ANIM_OPTION_WEAPON_AUTO, ANIM_OPTION_WEAPON_NONE, WEAPON_SELECT_ID} from './constants.ts'

const props = defineProps<{
    readonly formId: Ref<string>
    readonly mode: Ref<string>
    readonly enabled: Ref<boolean>
    readonly onModeChange: (value: string) => void
}>()

const {locale, t} = useI18n()

const meleeWeapons = computed(() => {
    void locale.value
    return weaponsOfForm(props.formId.value).filter(w => w.type === 'melee')
})

const rangedWeapons = computed(() => {
    void locale.value
    return weaponsOfForm(props.formId.value).filter(w => w.type === 'ranged')
})

const handleChange = (e: Event): void => {
    props.onModeChange((e.target as HTMLSelectElement).value)
}
</script>

<template>
    <select
        :id="WEAPON_SELECT_ID"
        class="dc-select weapon-select"
        :title="t('bone_edit.weapon.select_title')"
        :disabled="!props.enabled.value"
        :value="props.mode.value"
        @change="handleChange"
    >
        <option :value="ANIM_OPTION_WEAPON_AUTO">
            {{ t('bone_edit.weapon.auto') }}
        </option>
        <option :value="ANIM_OPTION_WEAPON_NONE">
            {{ t('bone_edit.weapon.none') }}
        </option>
        <optgroup :label="t('bone_edit.weapon.group_melee')">
            <option
                v-for="preset in meleeWeapons"
                :key="preset.id"
                :value="preset.id"
                :data-weapon-type="preset.type"
            >
                {{ weaponDisplayName(preset) }}
            </option>
        </optgroup>
        <optgroup :label="t('bone_edit.weapon.group_ranged')">
            <option
                v-for="preset in rangedWeapons"
                :key="preset.id"
                :value="preset.id"
                :data-weapon-type="preset.type"
            >
                {{ weaponDisplayName(preset) }}
            </option>
        </optgroup>
    </select>
</template>

<style scoped>
.weapon-select {
    max-width: 9.375rem;
}
</style>
