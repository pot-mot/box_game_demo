<script setup lang="ts">
import type {Ref} from 'vue'
import {useI18n} from '../../i18n/vue.ts'
import Icon from '../../ui/icons/Icon.vue'

const props = defineProps<{
    readonly visible: Ref<boolean>
    readonly onBack: () => void
}>()

const {t} = useI18n()
</script>

<template>
    <button
        v-show="props.visible.value"
        type="button"
        class="dc-btn sch-back-btn"
        @click="props.onBack"
    >
        <Icon name="chevron-left" size="sm" />
        <span>{{ t('showcase.back_menu') }}</span>
    </button>
</template>

<style scoped>
.sch-back-btn {
    position: fixed;
    left: 50%;
    top: var(--dc-edge-top);
    transform: translateX(-50%);
    z-index: 150;
}
</style>
