<script setup lang="ts">
import type {LocalKeyParam} from '../../i18n/index.ts'
import {useI18n} from '../../i18n/vue.ts'

const props = defineProps<{
    readonly titleKey: LocalKeyParam
}>()

const {t} = useI18n()
</script>

<template>
    <div class="dc-section">
        {{ t(props.titleKey) }}
    </div>
</template>
