<script setup lang="ts">
import {computed} from 'vue'
import type {WeaponConfig} from '../../../character/weapon/catalog.ts'
import NumberField from '../../../ui/components/NumberField.vue'
import {chargeTuningOfWeapon, type AttackFieldsModel} from './helpers.ts'

const props = defineProps<{
    readonly fields: AttackFieldsModel
    readonly weapon: WeaponConfig | undefined
}>()

const isRanged = computed(() => props.weapon !== undefined && props.weapon.type === 'ranged')
const isChargeable = computed(() => props.weapon !== undefined && chargeTuningOfWeapon(props.weapon) !== undefined)
</script>

<template>
    <NumberField v-show="isRanged" v-model="props.fields.atkRange" label-key="character.range" min="0.1" step="0.1" />
    <NumberField v-model="props.fields.atkDmg" label-key="character.damage" min="0.1" step="0.1" />
    <NumberField v-model="props.fields.atkCD" label-key="character.cooldown" min="0.1" step="0.1" />
    <NumberField v-show="isChargeable" v-model="props.fields.atkChargeMult" label-key="character.charge_power" min="100" step="10" />
    <NumberField v-show="isChargeable" v-model="props.fields.atkChargeTime" label-key="character.charge_time" min="0.1" step="0.1" />
    <NumberField v-show="isRanged" v-model="props.fields.bulletSpeed" label-key="character.bullet_speed" min="1" step="1" />
    <NumberField v-show="isRanged" v-model="props.fields.bulletKB" label-key="character.bullet_knockback" min="0" step="0.5" />
    <NumberField v-show="isRanged" v-model="props.fields.bulletLife" label-key="character.bullet_life" min="0.5" step="0.5" />
</template>
